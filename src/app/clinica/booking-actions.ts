'use server';

import { clinicDate } from '@/lib/clinic-time';
import { getClinicModules } from '@/lib/clinic-module-access';
import { clinicOnlineBookingEnabled, publicBookingDate, publicClinicProfile, publicTreatmentId } from '@/lib/clinic-public';
import { createWebBookingToken } from '@/lib/web-booking-token';

export type BookingState = { message?: string; slot?: string; url?: string; demo?: boolean };

function bookingSelection(form: FormData) {
  const start = form.get('slot');
  const date = form.get('date');
  const service = form.get('service');
  const id = typeof service === 'string' ? publicTreatmentId(service) : undefined;
  if (typeof start !== 'string' || typeof date !== 'string' || typeof service !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(start) || !Number.isFinite(Date.parse(start)) ||
    !publicBookingDate(date) || clinicDate(new Date(start)) !== date || id === undefined) {
    return null;
  }
  return { date, start, id };
}

export async function prepareDemoClinicBooking(_previous: BookingState, form: FormData): Promise<BookingState> {
  const selection = bookingSelection(form);
  return selection ? { slot: selection.start, demo: true } : { message: 'Elige un horario disponible para continuar.' };
}

export async function prepareClinicBooking(_previous: BookingState, form: FormData): Promise<BookingState> {
  if (!(await getClinicModules()).publicPage) return { message: 'La reserva en línea no está disponible en este momento.' };
  const selection = bookingSelection(form);
  if (!selection) return { message: 'Elige un horario disponible para continuar.' };
  const { date, start, id } = selection;

  const phone = publicClinicProfile().whatsapp;
  if (!phone || !clinicOnlineBookingEnabled()) return { message: 'La reserva en línea no está disponible en este momento.' };

  try {
    const { getAvailableSlots } = await import('@/lib/calendar');
    const { getSchedulableTreatment, DEFAULT_APPOINTMENT_MINUTES } = await import('@/lib/treatment-duration');
    const treatment = id === null ? null : await getSchedulableTreatment(id);
    if (id !== null && !treatment) return { message: 'Ese servicio cambió. Selecciona otro para ver los horarios.' };
    const availability = await getAvailableSlots(date, (treatment?.duration_minutes ?? DEFAULT_APPOINTMENT_MINUTES) * 60_000);
    if (!availability.slots.some(slot => slot.start === start)) {
      return { message: 'Ese horario ya se ocupó. Vuelve a consultar los horarios.' };
    }
    const token = createWebBookingToken(start, id);
    return { slot: start, url: `https://wa.me/${phone}?text=${encodeURIComponent(`Reservar web ${token}`)}` };
  } catch {
    return { message: 'No pudimos comprobar la disponibilidad. Intenta de nuevo o escribe a recepción.' };
  }
}
