'use server';

import { redirect } from 'next/navigation';
import { correctedName, savePatientName } from '@/lib/patient-name';
import { formText, panelOperationUrl, requirePanelStaff, setOperationValue, validOperationId } from '@/lib/panel/operation-session';
import { supabaseAdmin as db } from '@/lib/supabase';
import { isWhatsAppPhone } from '@/lib/whatsapp';

const crm = (feedback?: string) => panelOperationUrl('pacientes', feedback);

export async function searchPanelPatients(form: FormData) {
  await requirePanelStaff();
  const query = formText(form, 'busqueda').slice(0, 100);
  await setOperationValue('query', query);
  await setOperationValue('patient', '');
  redirect(crm());
}

export async function selectPanelPatient(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'paciente');
  if (phone && !isWhatsAppPhone(phone)) redirect(crm('ficha-cambio'));
  await setOperationValue('patient', phone);
  redirect(crm());
}

export async function savePanelPatientName(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'paciente');
  const name = correctedName(formText(form, 'nombre'));
  if (!isWhatsAppPhone(phone)) redirect(crm('ficha-cambio'));
  if (!name) redirect(crm('nombre-invalido'));
  const original = form.get('original');
  if (original !== null && (typeof original !== 'string' || original.length > 500)) redirect(crm('ficha-cambio'));

  const result = await savePatientName(phone, name, original).then(saved => saved ? 'nombre-guardado' : 'ficha-cambio',
    () => 'error-nombre');
  await setOperationValue('patient', phone);
  redirect(crm(result));
}

export async function addPanelAccountEntry(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'paciente');
  const id = formText(form, 'movimiento-id');
  if (!isWhatsAppPhone(phone) || !validOperationId(id)) redirect(crm('ficha-cambio'));
  const kind = formText(form, 'tipo');
  const note = formText(form, 'concepto');
  const amount = formText(form, 'importe');
  const cents = /^\d{1,8}(?:[.,]\d{1,2})?$/.test(amount) ? Math.round(Number(amount.replace(',', '.')) * 100) : 0;
  if ((kind !== 'cargo' && kind !== 'abono') || cents <= 0 || cents > 2_147_483_647 || !note || note.length > 160) {
    redirect(crm('movimiento-invalido'));
  }

  let feedback = 'movimiento-incierto';
  try {
    const { data } = await db.rpc('record_patient_account_entry', {
      p_id: id, p_phone: phone, p_delta: kind === 'cargo' ? cents : -cents, p_note: note,
    }).throwOnError();
    if (data === 'saved' || data === 'duplicate') feedback = 'movimiento-guardado';
    if (data === 'insufficient') feedback = 'saldo-insuficiente';
    if (data === 'missing') feedback = 'ficha-cambio';
  } catch {
    // The connection can drop after the database has committed the movement.
  }
  await setOperationValue('patient', phone);
  redirect(crm(feedback));
}
