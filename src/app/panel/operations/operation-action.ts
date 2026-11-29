import { redirect } from 'next/navigation';
import { getPanelAccess } from '@/lib/panel-access';

type Section = 'pendientes' | 'configuracion';
export const settingsPages = ['bloqueos', 'tratamientos', 'preguntas'] as const;
export type SettingsPage = typeof settingsPages[number];

export function settingsPage(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
}

export function formText(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

export async function runOperation(section: Section, form: FormData, change: () => Promise<string>) {
  if ((await getPanelAccess()).status !== 'authenticated') redirect('/panel');

  let feedback: string;
  try {
    feedback = await change();
  } catch {
    console.error('Benson panel operation failed', { section });
    feedback = 'error';
  }
  const query = new URLSearchParams({ vista: section, operacion: feedback });
  const date = formText(form, 'viewDate');
  const page = formText(form, 'taskPage');
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) query.set('fecha', date);
  if (section === 'pendientes' && /^[1-9]\d{0,4}$/.test(page) && page !== '1') query.set('pagina', page);
  if (section === 'configuracion') {
    for (const key of settingsPages) {
      const page = settingsPage(form.get(key));
      if (page > 1) query.set(key, String(page));
    }
  }
  redirect(`/panel?${query}`);
}
