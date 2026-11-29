import 'server-only';
import { randomUUID } from 'node:crypto';
import { withCalendarLock } from '@/lib/calendar-lock';
import { parseBusinessHours, validClinicName, type WeeklyHours } from '@/lib/clinic-configuration';
import { faqInput } from '@/lib/faq-admin';
import { parseScheduleBlock, scheduleBlocks } from '@/lib/schedule-blocks';
import { supabaseAdmin as db } from '@/lib/supabase';
import { parseTreatmentDuration } from '@/lib/treatment-duration';
import { parseTreatmentPrice } from '@/lib/treatment-values';

export type SettingsIdentity = { clinic_name: string | null; bot_name: string | null };
export type SettingsTreatment = { id: number; name: string; description: string | null; price: number; duration_minutes: number; is_active: boolean };
export type SettingsFaq = { id: number; question: string; answer: string; is_active: boolean };
export type SettingsBlock = { id: string; starts_at: string; ends_at: string };
type SettingsList<T> = { items: T[]; total: number };

export const settingsPageSize = 8;

function range(page: number) {
  const first = (page - 1) * settingsPageSize;
  return [first, first + settingsPageSize - 1] as const;
}

function rows<T>(data: T[] | null, count: number | null): SettingsList<T> {
  if (count === null) throw new Error('Settings count unavailable');
  return { items: data ?? [], total: count };
}

export async function panelSettingsIdentity(): Promise<SettingsIdentity> {
  const { data } = await db.from('bot_settings').select('clinic_name,bot_name').eq('id', 1).single().throwOnError();
  return data;
}

export async function panelSettingsBlocks(page: number): Promise<SettingsList<SettingsBlock>> {
  const { data, count } = await scheduleBlocks().select('id,starts_at,ends_at', { count: 'exact' })
    .gt('ends_at', new Date().toISOString()).order('starts_at').order('id').range(...range(page)).throwOnError();
  return rows(data, count);
}

export async function panelSettingsTreatments(page: number): Promise<SettingsList<SettingsTreatment>> {
  const { data, count } = await db.from('treatments').select('id,name,description,price,duration_minutes,is_active', { count: 'exact' })
    .order('id').range(...range(page)).throwOnError();
  return rows(data, count);
}

export async function panelSettingsFaqs(page: number): Promise<SettingsList<SettingsFaq>> {
  const { data, count } = await db.from('faqs').select('id,question,answer,is_active', { count: 'exact' })
    .order('id').range(...range(page)).throwOnError();
  return rows(data, count);
}

export async function savePanelIdentity(previous: SettingsIdentity, clinic: string, bot: string) {
  if (![clinic, bot].every(validClinicName)) return 'identity-invalid';
  let query = db.from('bot_settings').update({ clinic_name: clinic, bot_name: bot }).eq('id', 1);
  query = previous.clinic_name === null ? query.is('clinic_name', null) : query.eq('clinic_name', previous.clinic_name);
  query = previous.bot_name === null ? query.is('bot_name', null) : query.eq('bot_name', previous.bot_name);
  const { data } = await query.select('id').maybeSingle().throwOnError();
  return data ? 'identity-saved' : 'changed';
}

export async function savePanelHours(previous: WeeklyHours[number], mode: string, opens: string, closes: string) {
  if (mode !== 'open' && mode !== 'closed') return 'hours-invalid';
  const schedule = parseBusinessHours(mode === 'open' ? `${opens}-${closes}` : 'cerrado');
  if (!schedule) return 'hours-invalid';
  return withCalendarLock(randomUUID(), async () => {
    let query = db.from('clinic_weekly_hours').update(schedule).eq('weekday', previous.weekday);
    query = previous.opens_at === null ? query.is('opens_at', null) : query.eq('opens_at', previous.opens_at);
    query = previous.closes_at === null ? query.is('closes_at', null) : query.eq('closes_at', previous.closes_at);
    const { data } = await query.select('weekday').maybeSingle().throwOnError();
    return data ? 'hours-saved' : 'changed';
  }).then(result => typeof result === 'string' ? result : result.state);
}

export async function addPanelBlock(id: string, mode: string, date: string, endDate: string, opens: string, closes: string) {
  if (mode !== 'days' && mode !== 'hours') return 'block-invalid';
  const range = mode === 'days' && endDate ? `${date} a ${endDate}` : date;
  const interval = mode === 'hours' ? parseScheduleBlock(`${date} ${opens}-${closes}`, 'block_hours')
    : parseScheduleBlock(range, 'block_dates');
  if (!interval) return 'block-invalid';
  return withCalendarLock(randomUUID(), async () => {
    const { error } = await scheduleBlocks().insert({ id, ...interval });
    if (error && error.code !== '23505') throw error;
    return 'block-saved';
  }).then(result => typeof result === 'string' ? result : result.state);
}

export async function removePanelBlock(id: string) {
  return withCalendarLock(randomUUID(), async () => {
    const { data } = await scheduleBlocks().delete().eq('id', id).select('id').maybeSingle().throwOnError();
    return data ? 'block-removed' : 'changed';
  }).then(result => typeof result === 'string' ? result : result.state);
}

export async function savePanelTreatment(previous: SettingsTreatment | null, input: {
  name: string; description: string; price: string; duration: string; visibility: string;
}) {
  const price = parseTreatmentPrice(input.price);
  const duration = parseTreatmentDuration(input.duration);
  if (!input.name || input.name.length > 250 || input.description.length > 600 || price === null || duration === null ||
      !['visible', 'hidden'].includes(input.visibility)) return 'treatment-invalid';
  const values = { name: input.name, description: input.description || null, price, duration_minutes: duration,
    is_active: previous ? input.visibility === 'visible' : true };
  const result = await withCalendarLock(randomUUID(), async () => {
    const treatments = db.from('treatments');
    if (!previous) return treatments.insert(values).select('id').single();
    let query = treatments.update(values).eq('id', previous.id).eq('name', previous.name).eq('price', previous.price)
      .eq('duration_minutes', previous.duration_minutes).eq('is_active', previous.is_active);
    query = previous.description === null ? query.is('description', null) : query.eq('description', previous.description);
    return query.select('id').maybeSingle();
  });
  if ('state' in result) return result.state;
  if (result.error?.code === '23505') return 'treatment-duplicate';
  if (result.error) throw result.error;
  return result.data ? 'treatment-saved' : 'changed';
}

export async function savePanelFaq(previous: SettingsFaq | null, question: string, answer: string, visibility: string) {
  const validatedQuestion = faqInput('faq_question', question)?.question;
  const validatedAnswer = faqInput('faq_answer', answer)?.answer;
  if (!validatedQuestion || !validatedAnswer || !['visible', 'hidden'].includes(visibility)) return 'faq-invalid';
  const values = { question: validatedQuestion, answer: validatedAnswer,
    is_active: previous ? visibility === 'visible' : true };
  const faqs = db.from('faqs');
  const result = previous ? await faqs.update(values).eq('id', previous.id).eq('question', previous.question)
    .eq('answer', previous.answer).eq('is_active', previous.is_active).select('id').maybeSingle()
    : await faqs.insert(values).select('id').single();
  if (result.error?.code === '23505') return 'faq-duplicate';
  if (result.error) throw result.error;
  return result.data ? 'faq-saved' : 'changed';
}
