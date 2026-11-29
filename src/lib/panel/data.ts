import 'server-only';
import { appointmentPatientName, getAppointmentsByDateRange, isClinicAppointment } from '@/lib/calendar';
import { clinicIdentity } from '@/lib/clinic-configuration';
import { clinicDayRange } from '@/lib/clinic-time';
import type { TaskReminderState } from '@/lib/clinic-tasks';
import { supabaseAdmin as db } from '@/lib/supabase';

export type PanelSection<T> = { data: T; error: false } | { data: null; error: true };

export type PanelAppointment = {
  id: string;
  patientName: string;
  startAt: string;
  endAt: string;
  status: 'scheduled' | 'confirmed' | 'arrived' | 'no_show';
  service: string | null;
};

export type PanelWaitlistEntry = {
  id: string;
  patientName: string;
  status: 'waiting' | 'offered';
  originalStart: string;
  requestedAt: string;
};

export type PanelTask = {
  id: number;
  title: string;
  status: 'pending';
  reminderAt: string | null;
  reminderState?: TaskReminderState | null;
};

export type PanelReminderStatus = 'sending' | 'accepted' | 'delivered' | 'failed' | 'rejected' | 'uncertain';

type PanelList<T> = { items: T[]; total: number };

export type PanelData = {
  identity: PanelSection<{ clinic: string; bot: string }>;
  appointments: PanelSection<PanelAppointment[]>;
  reminders: PanelSection<Record<string, PanelReminderStatus>>;
  waitlist: PanelSection<PanelList<PanelWaitlistEntry>>;
  tasks: PanelSection<PanelList<PanelTask>>;
};

type WaitlistRow = {
  id: string;
  original_start: string;
  requested_at: string;
  patients: { full_name: string | null } | null;
};

type ReminderRow = { event_id: string; scheduled_start: string; state: PanelReminderStatus };

export const panelListPageSize = 12;

function itemRange(page: number) {
  const offset = (page - 1) * panelListPageSize;
  const first = Number.isInteger(page) && offset >= 0 && offset <= 2_147_483_647 - panelListPageSize ? offset : 0;
  return [first, first + panelListPageSize - 1] as const;
}

async function readSection<T>(section: string, read: () => Promise<T>, requested = true): Promise<PanelSection<T>> {
  if (!requested) return { data: null, error: true };
  try {
    return { data: await read(), error: false };
  } catch {
    console.error('Benson panel data unavailable', { section });
    return { data: null, error: true };
  }
}

async function loadAppointments(start: string, end: string): Promise<PanelAppointment[]> {
  const events = await getAppointmentsByDateRange(start, end);
  const [from, until] = [Date.parse(start), Date.parse(end)];
  return events.filter(event => {
    // Calendar also returns events that overlap the beginning of the interval.
    const begins = Date.parse(event.start);
    return begins >= from && begins < until && isClinicAppointment(event);
  }).map(event => ({
    id: event.eventId,
    patientName: appointmentPatientName(event.summary),
    startAt: event.start,
    endAt: event.end,
    status: event.visitStatus ?? (event.attendanceConfirmed ? 'confirmed' : 'scheduled'),
    service: null,
  }));
}

async function loadReminderRows(start: string, end: string): Promise<ReminderRow[]> {
  const { data } = await db.from('appointment_notices').select('event_id,scheduled_start,state')
    .eq('kind', 'reminder').gte('scheduled_start', start).lt('scheduled_start', end).throwOnError();
  return data ?? [];
}

function remindersForAppointments(
  appointments: PanelSection<PanelAppointment[]>,
  rows: PanelSection<ReminderRow[]>,
): PanelData['reminders'] {
  if (appointments.error || rows.error) return { data: null, error: true };
  const starts = new Map(appointments.data.map(appointment => [appointment.id, Date.parse(appointment.startAt)]));
  return {
    data: Object.fromEntries(rows.data.filter(row => starts.get(row.event_id) === Date.parse(row.scheduled_start))
      .map(row => [row.event_id, row.state])),
    error: false,
  };
}

async function loadWaitlist(now: string, page: number): Promise<PanelList<PanelWaitlistEntry>> {
  const { data, count } = await db.from('appointment_waitlist')
    .select('id,original_start,requested_at,patients(full_name)', { count: 'exact' })
    .gt('original_start', now).order('requested_at').order('id').range(...itemRange(page)).throwOnError();
  if (count === null) throw new Error('Waitlist count unavailable');
  const entries = (data ?? []) as unknown as WaitlistRow[];
  if (!entries.length) return { items: [], total: count };

  const { data: openings } = await db.from('waitlist_openings').select('candidate_id')
    .in('candidate_id', entries.map(entry => entry.id)).in('state', ['offered', 'processing'])
    .gt('deadline', now).gt('start_at', now).throwOnError();
  const activeOffers = new Set((openings ?? []).map(opening => opening.candidate_id));
  return {
    total: count,
    items: entries.map(entry => ({
      id: entry.id,
      patientName: entry.patients?.full_name?.trim() || 'Paciente',
      status: activeOffers.has(entry.id) ? 'offered' : 'waiting',
      originalStart: entry.original_start,
      requestedAt: entry.requested_at,
    })),
  };
}

async function loadTasks(page: number): Promise<PanelList<PanelTask>> {
  const { data, count } = await db.from('clinic_tasks').select('id,description,reminder_at,reminder_state', { count: 'exact' })
    .eq('is_completed', false).order('id', { ascending: false }).range(...itemRange(page)).throwOnError();
  if (count === null) throw new Error('Pending task count unavailable');
  return {
    total: count,
    items: (data ?? []).map(task => ({ id: task.id, title: task.description, status: 'pending',
      reminderAt: task.reminder_at, reminderState: task.reminder_state })),
  };
}

// The current Benson deployment has one clinic and one Calendar. The caller must authorize staff before loading it.
type DataView = 'resumen' | 'agenda' | 'lista-de-espera' | 'pendientes' | 'identidad';

export async function loadPanelData(date: string, { waitlistPage = 1, tasksPage = 1, view = 'resumen' }: {
  waitlistPage?: number; tasksPage?: number; view?: DataView;
} = {}): Promise<PanelData> {
  const [start, end] = clinicDayRange(date);
  const now = new Date().toISOString();
  const show = (section: DataView) => view === 'resumen' || view === section;
  const [identity, appointments, reminderRows, waitlist, tasks] = await Promise.all([
    readSection('identity', clinicIdentity),
    readSection('appointments', () => loadAppointments(start, end), show('agenda')),
    readSection('reminders', () => loadReminderRows(start, end), show('agenda')),
    readSection('waitlist', () => loadWaitlist(now, waitlistPage), show('lista-de-espera')),
    readSection('tasks', () => loadTasks(tasksPage), show('pendientes')),
  ]);
  return { identity, appointments, reminders: remindersForAppointments(appointments, reminderRows), waitlist, tasks };
}
