import { supabaseAdmin as db } from '@/lib/supabase';
import { showPatientMenu } from '@/lib/menus';
import { sendWhatsAppText } from '@/lib/whatsapp';

export function correctedName(input: string) {
  const name = input.trim().replace(/\s+/g, ' ');
  return name.length >= 2 && name.length <= 90 &&
    /^[\p{L}\p{M}]+(?:['’ -][\p{L}\p{M}]+)*$/u.test(name) ? name : null;
}

export async function savePatientName(phone: string, name: string, expectedName?: string | null) {
  let update = db.from('patients').update({ full_name: name, onboarding_completed: true }).eq('phone', phone);
  if (expectedName === null) update = update.is('full_name', null);
  else if (expectedName !== undefined) update = update.eq('full_name', expectedName);
  const { data } = await update.select('phone').maybeSingle().throwOnError();
  return Boolean(data);
}

export async function handlePatientNameCorrection(phone: string, option: string | undefined, content: string) {
  const command = !option && content.trim().match(/^corregir mi nombre(?:\s+(?:a\s+)?(.+))?$/i);
  if (option !== 'patient_name_edit' && !command) return false;
  const name = command && command[1] ? correctedName(command[1]) : null;
  if (!name) {
    await sendWhatsAppText(phone, 'Escribe «Corregir mi nombre a» seguido de tu nombre correcto.');
    return true;
  }
  if (await savePatientName(phone, name)) {
    await showPatientMenu(phone, name);
  }
  return true;
}
