'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { bookWithLock } from '@/lib/appointment-actions';
import { hasVerifiedCancellationContact, isPatientNoticeDestination, sendAppointmentNotice } from '@/lib/appointment-notices';
import {
  appointmentPatientName, cancelCalendarEvent, findCalendarBooking, findUpcomingAppointmentsByWhatsApp,
  moveCalendarAppointment, recordCalendarVisit, saveCalendarAppointmentContact,
} from '@/lib/calendar';
import { withCalendarLock } from '@/lib/calendar-lock';
import { clinicDate } from '@/lib/clinic-time';
import { getPanelAccess } from '@/lib/panel-access';
import { getPanelAppointment, panelAppointmentSummary, panelAppointmentVersion, panelEventId, panelTreatmentId } from '@/lib/panel/agenda-operations';
import { operationDate, operationInstant, operationText, operationUuid } from '@/lib/panel/operation-input';
import { correctedName } from '@/lib/patient-name';
import { supabaseAdmin as db } from '@/lib/supabase';
import { DEFAULT_APPOINTMENT_MINUTES, getSchedulableTreatment } from '@/lib/treatment-duration';
import { offerReleasedAppointment } from '@/lib/waitlist';
import { parseClinicWhatsApp } from '@/lib/whatsapp';

type AgendaResult = 'created' | 'moved' | 'contact' | 'arrival' | 'cancelled' | 'cancelled_accepted' |
  'cancelled_unverified' | 'cancelled_unknown' | 'invalid' | 'unavailable' | 'unverified' | 'busy' | 'changed' | 'too_early' | 'unknown';

function resultUrl(date: string, result: AgendaResult, id?: string | null, target = 'gestionar-cita') {
  const search = new URLSearchParams({ vista: 'agenda', fecha: date, resultadoAgenda: result });
  if (id) search.set('cita', id);
  return `/panel?${search}#${target}`;
}

export async function registerPanelAppointment(form: FormData) {
  if ((await getPanelAccess()).status !== 'authenticated') redirect('/panel');
  const date = operationDate(form.get('fecha')) ?? clinicDate();
  const actionId = operationUuid(form.get('reserva'));
  const start = operationInstant(form.get('horario'));
  const patientName = correctedName(operationText(form.get('nombre'), 90));
  const patientPhone = parseClinicWhatsApp(operationText(form.get('telefono'), 35));
  const treatment = form.get('tratamiento');
  const treatmentId = panelTreatmentId(treatment);
  const reason = operationText(form.get('motivo'), 240);
  if (!actionId || !start || !patientName || !patientPhone || !isPatientNoticeDestination(patientPhone) ||
      clinicDate(new Date(start)) !== date || (treatment !== '' && treatmentId === null) || !reason) {
    redirect(resultUrl(date, 'invalid', undefined, 'crear-cita'));
  }

  let result: AgendaResult = 'unknown';
  try {
    const saved = await findCalendarBooking(actionId);
    if (saved) {
      result = saved.patientPhone === patientPhone && Date.parse(saved.start) === Date.parse(start) &&
        appointmentPatientName(saved.summary) === patientName ? 'created' : 'changed';
    } else {
      const service = treatmentId ? await getSchedulableTreatment(treatmentId) : null;
      if (treatmentId && !service) {
        result = 'unavailable';
      } else {
        const reservation = await bookWithLock({
          actionId, patientName, patientPhone, startTime: start, reason,
          treatmentId: treatmentId ?? undefined, durationMinutes: service?.duration_minutes ?? DEFAULT_APPOINTMENT_MINUTES,
        });
        result = reservation.state === 'confirmed' ? 'created' : reservation.state;
      }
    }
    if (result === 'created') {
      const { error } = await db.from('patients').upsert({ phone: patientPhone }, { onConflict: 'phone', ignoreDuplicates: true });
      if (error) console.error('Panel booking contact could not be registered', { code: error.code });
    }
  } catch {
    // Calendar can persist a booking before a network error reaches the server.
    const saved = await findCalendarBooking(actionId).catch(() => null);
    if (saved && saved.patientPhone === patientPhone && Date.parse(saved.start) === Date.parse(start) &&
        appointmentPatientName(saved.summary) === patientName) result = 'created';
    else console.error('Panel booking could not be verified');
  }
  redirect(resultUrl(date, result, undefined, 'crear-cita'));
}

export async function managePanelAppointment(form: FormData) {
  if ((await getPanelAccess()).status !== 'authenticated') redirect('/panel');
  const date = operationDate(form.get('fecha')) ?? clinicDate();
  const id = panelEventId(form.get('cita'));
  const version = operationText(form.get('version'), 64);
  const operation = operationText(form.get('accion'), 25);
  if (!id || !version || form.get('confirmar') !== 'si') redirect(resultUrl(date, 'invalid', id));

  let result: AgendaResult = 'changed';
  let resultDate = date;
  try {
    const appointment = await getPanelAppointment(id);
    if (appointment && panelAppointmentVersion(appointment) === version) {
      if (operation === 'arrived' || operation === 'no_show') {
        const status = await recordCalendarVisit(appointment, operation);
        result = status === 'saved' ? 'arrival' : status;
      } else if (operation === 'contact') {
        const phone = parseClinicWhatsApp(operationText(form.get('telefono'), 35));
        result = !phone || !isPatientNoticeDestination(phone) ? 'invalid'
          : await saveCalendarAppointmentContact(appointment, phone) ? 'contact' : 'changed';
      } else if (operation === 'move') {
        const start = operationInstant(form.get('horario'));
        if (!start || !isPatientNoticeDestination(appointment.patientPhone) || Date.parse(start) <= Date.now()) result = 'invalid';
        else {
          const move = await withCalendarLock(randomUUID(), () => moveCalendarAppointment(appointment, appointment.patientPhone, start));
          if (move.state === 'confirmed') {
            result = 'moved';
            resultDate = clinicDate(new Date(start));
            await offerReleasedAppointment(appointment).catch(() => console.error('Panel reschedule opening could not be processed'));
          } else result = move.state;
        }
      } else if (operation === 'cancel' || operation === 'cancel_notice') {
        if (operation === 'cancel_notice' && !await hasVerifiedCancellationContact(appointment)) result = 'unverified';
        else {
          const cancelled = await cancelCalendarEvent(appointment);
          if (cancelled) {
            result = 'cancelled';
            if (operation === 'cancel_notice') {
              const notice = await sendAppointmentNotice(cancelled, 'cancellation').catch(() => 'uncertain');
              result = notice === 'accepted' ? 'cancelled_accepted'
                : notice === 'unverified_contact' ? 'cancelled_unverified' : 'cancelled_unknown';
            }
            await offerReleasedAppointment(cancelled).catch(() => console.error('Panel cancellation opening could not be processed'));
          }
        }
      } else result = 'invalid';
    }
  } catch {
    result = 'unknown';
    console.error('Panel appointment update could not be verified');
  }
  redirect(resultUrl(resultDate, result, result.startsWith('cancelled') ? undefined : id));
}

type SearchState = { appointments: ReturnType<typeof panelAppointmentSummary>[]; message: string };

export async function searchPanelAppointments(_previous: SearchState, form: FormData): Promise<SearchState> {
  if ((await getPanelAccess()).status !== 'authenticated') return { appointments: [], message: 'Vuelve a iniciar sesión.' };
  const phone = parseClinicWhatsApp(operationText(form.get('telefono'), 35));
  if (!phone) return { appointments: [], message: 'Ingresa un número de WhatsApp válido.' };
  try {
    const events = await findUpcomingAppointmentsByWhatsApp(phone);
    const appointments = events.slice(0, 10).map(panelAppointmentSummary);
    return { appointments, message: appointments.length ? '' : 'No se encontraron citas futuras para ese WhatsApp.' };
  } catch {
    return { appointments: [], message: 'No se pudo buscar en la agenda. Intenta de nuevo.' };
  }
}
