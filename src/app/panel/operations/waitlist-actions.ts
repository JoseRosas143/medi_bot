'use server';

import { redirect } from 'next/navigation';
import { getPanelAccess } from '@/lib/panel-access';
import { operationInstant, operationPage, operationUuid } from '@/lib/panel/operation-input';
import { offerWaitlistSlot, withdrawWaitlistRequest } from '@/lib/waitlist';

function outcomeUrl(result: string, request: string | null, page: number) {
  const search = new URLSearchParams({ vista: 'lista-de-espera', resultadoEspera: result });
  if (request) search.set('solicitud', request);
  if (page > 1) search.set('pagina', String(page));
  return `/panel?${search}#gestionar-espera`;
}

export async function operatePanelWaitlist(form: FormData) {
  if ((await getPanelAccess()).status !== 'authenticated') redirect('/panel');
  const request = operationUuid(form.get('solicitud'));
  const page = operationPage(form.get('pagina'));
  const operation = form.get('accion');
  const start = operationInstant(form.get('horario'));
  if (!request || form.get('confirmar') !== 'si' ||
      (operation !== 'withdraw' && (operation !== 'offer' || !start || Date.parse(start) <= Date.now()))) {
    redirect(outcomeUrl('invalid', request, page));
  }

  let outcome: string;
  try {
    if (operation === 'withdraw') {
      outcome = (await withdrawWaitlistRequest(request)).state;
    } else {
      outcome = await offerWaitlistSlot(request, start!);
    }
  } catch {
    console.error('Panel waitlist operation could not be verified');
    outcome = 'unknown';
  }
  redirect(outcomeUrl(outcome, outcome === 'removed' ? null : request, page));
}
