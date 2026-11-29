import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { CLINIC_TIMEZONE } from '@/lib/clinic-time';
import { getPanelAccess, panelCookieOptions } from '@/lib/panel-access';

const selectionOptions = { ...panelCookieOptions, maxAge: 20 * 60 };
export const operationCookies = {
  patient: 'benson_panel_patient',
  query: 'benson_panel_patient_query',
  contact: 'benson_panel_contact',
} as const;

export function panelOperationUrl(view: 'pacientes' | 'bandeja', feedback?: string, queue?: string) {
  const params = new URLSearchParams({ vista: view });
  if (feedback) params.set('resultado', feedback);
  if (queue === 'recientes') params.set('bandeja', queue);
  return `/panel?${params}`;
}

export async function requirePanelStaff() {
  if ((await getPanelAccess()).status !== 'authenticated') redirect('/panel');
}

export async function setOperationValue(field: keyof typeof operationCookies, value: string) {
  (await cookies()).set(operationCookies[field], value, { ...selectionOptions, maxAge: value ? selectionOptions.maxAge : 0 });
}

export function formText(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim() : '';
}

export function validOperationId(value: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export const panelDayTime = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: CLINIC_TIMEZONE,
});
