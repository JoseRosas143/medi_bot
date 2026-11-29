import 'server-only';
import { createHmac } from 'node:crypto';
import { appointmentPatientName, getCalendarAppointment, isClinicAppointment, type CalendarEventData } from '@/lib/calendar';
import { clinicDate } from '@/lib/clinic-time';
import { supabaseAdmin as db } from '@/lib/supabase';
import type { SchedulableTreatment } from '@/lib/treatment-duration';

export function panelEventId(value: unknown): string | null {
  return typeof value === 'string' && /^[a-zA-Z0-9_\-]{1,1024}$/.test(value) ? value : null;
}

export async function getPanelAppointment(id: string) {
  const event = await getCalendarAppointment(id);
  return event && isClinicAppointment(event) ? event : null;
}

export function panelAppointmentVersion(event: CalendarEventData) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Panel appointment version is not configured');
  return createHmac('sha256', key).update(JSON.stringify([
    'benson-panel-appointment', event.eventId, event.summary, event.start, event.end,
    event.patientPhone, event.attendanceConfirmed, event.visitStatus,
  ])).digest('hex');
}

export async function panelSchedulableTreatments(): Promise<SchedulableTreatment[]> {
  const { data } = await db.from('treatments').select('id,name,duration_minutes')
    .eq('is_active', true).order('name').order('id').throwOnError();
  return data ?? [];
}

export function panelAppointmentSummary(event: CalendarEventData) {
  return {
    id: event.eventId, patientName: appointmentPatientName(event.summary), startAt: event.start, date: clinicDate(new Date(event.start)),
  };
}

export function panelTreatmentId(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 2_147_483_647 ? id : null;
}
