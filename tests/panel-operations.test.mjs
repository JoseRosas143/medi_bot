import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

let authorized;
let appointment;
let verifiedContact;
let booked;
const calls = [];

const replacements = {
  'server-only': 'export {}',
  'next/navigation': 'export function redirect(url) { throw new Error(url); }',
  '@/lib/panel-access': 'export async function getPanelAccess() { return globalThis.panelOperationMock.access(); }',
  '@/lib/calendar': `export const { appointmentPatientName, cancelCalendarEvent, findCalendarBooking, findUpcomingAppointmentsByWhatsApp,
    getCalendarAppointment, isClinicAppointment, moveCalendarAppointment, recordCalendarVisit, saveCalendarAppointmentContact } = globalThis.panelOperationMock.calendar;`,
  '@/lib/appointment-actions': 'export const { bookWithLock } = globalThis.panelOperationMock;',
  '@/lib/appointment-notices': `export const { hasVerifiedCancellationContact, isPatientNoticeDestination, sendAppointmentNotice } = globalThis.panelOperationMock;`,
  '@/lib/calendar-lock': 'export const { withCalendarLock } = globalThis.panelOperationMock;',
  '@/lib/supabase': 'export const { supabaseAdmin } = globalThis.panelOperationMock;',
  '@/lib/waitlist': 'export const { offerReleasedAppointment, offerWaitlistSlot, withdrawWaitlistRequest } = globalThis.panelOperationMock;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const replacement = replacements[specifier];
    if (replacement) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(replacement)}` };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

process.env.CLINIC_TIMEZONE = 'America/Mexico_City';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-panel-only-key';

const patientPhone = '525500000002';
const start = '2099-11-20T14:00:00.000Z';
const requestId = 'ffa7118c-9d72-4b76-9782-5fa554dfe74b';
const savedAppointment = {
  eventId: 'abcdefgh', summary: 'Cita: Paciente de prueba', patientPhone, start, end: '2099-11-20T14:45:00.000Z',
};

globalThis.panelOperationMock = {
  access: async () => ({ status: authorized ? 'authenticated' : 'signed_out' }),
  calendar: {
    getCalendarAppointment: async () => { calls.push('read-appointment'); return appointment; },
    isClinicAppointment: event => event.summary.startsWith('Cita:'),
    appointmentPatientName: summary => summary.replace(/^Cita: /, ''),
    findCalendarBooking: async () => { calls.push('find-booking'); return booked; },
    findUpcomingAppointmentsByWhatsApp: async () => [savedAppointment],
    cancelCalendarEvent: async event => { calls.push('cancel'); return event; },
    moveCalendarAppointment: async () => ({ state: 'confirmed' }),
    recordCalendarVisit: async () => 'saved',
    saveCalendarAppointmentContact: async () => true,
  },
  withCalendarLock: async (_id, change) => change(),
  bookWithLock: async () => { calls.push('book'); booked = savedAppointment; return { state: 'confirmed' }; },
  hasVerifiedCancellationContact: async () => { calls.push('verify-contact'); return verifiedContact; },
  isPatientNoticeDestination: phone => phone === patientPhone,
  sendAppointmentNotice: async () => { calls.push('notify-cancellation'); return 'accepted'; },
  offerReleasedAppointment: async () => { calls.push('release'); },
  offerWaitlistSlot: async () => { calls.push('offer'); return 'sent'; },
  withdrawWaitlistRequest: async () => { calls.push('withdraw'); return { state: 'removed' }; },
  supabaseAdmin: { from: () => ({ upsert: async () => { calls.push('contact-record'); return { error: null }; } }) },
};

const { panelAppointmentVersion } = await import('../src/lib/panel/agenda-operations.ts');
const { managePanelAppointment, registerPanelAppointment, searchPanelAppointments } = await import('../src/app/panel/operations/appointment-actions.ts');
const { operatePanelWaitlist } = await import('../src/app/panel/operations/waitlist-actions.ts');

function fields(values) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

function appointmentForm(values) {
  return fields({ fecha: '2099-11-20', cita: savedAppointment.eventId, version: panelAppointmentVersion(savedAppointment),
    confirmar: 'si', ...values });
}

beforeEach(() => {
  authorized = true;
  appointment = savedAppointment;
  verifiedContact = true;
  booked = null;
  calls.length = 0;
});

test('panel actions reject unauthenticated users before reading or modifying clinic data', async () => {
  authorized = false;
  await assert.rejects(registerPanelAppointment(fields({})), { message: '/panel' });
  await assert.rejects(managePanelAppointment(appointmentForm({ accion: 'cancel_notice' })), { message: '/panel' });
  await assert.rejects(operatePanelWaitlist(fields({ solicitud: requestId, accion: 'withdraw', confirmar: 'si' })), { message: '/panel' });
  assert.deepEqual(calls, []);
});

test('a stale appointment form cannot cancel or send a notice to a changed contact', async () => {
  appointment = { ...savedAppointment, patientPhone: '525500000006' };
  await assert.rejects(managePanelAppointment(appointmentForm({ accion: 'cancel_notice' })), /resultadoAgenda=changed/);
  assert.deepEqual(calls, ['read-appointment']);
});

test('cancellation with notice verifies the patient contact and returns acceptance after cancellation', async () => {
  verifiedContact = false;
  await assert.rejects(managePanelAppointment(appointmentForm({ accion: 'cancel_notice' })), /resultadoAgenda=unverified/);
  assert.deepEqual(calls, ['read-appointment', 'verify-contact']);

  calls.length = 0;
  verifiedContact = true;
  await assert.rejects(managePanelAppointment(appointmentForm({ accion: 'cancel_notice', confirmar: '' })), /resultadoAgenda=invalid/);
  assert.deepEqual(calls, []);

  await assert.rejects(managePanelAppointment(appointmentForm({ accion: 'cancel_notice' })), /resultadoAgenda=cancelled_accepted/);
  assert.deepEqual(calls, ['read-appointment', 'verify-contact', 'cancel', 'notify-cancellation', 'release']);
});

test('re-submitting the same booking form reuses the original Calendar reservation', async () => {
  const form = fields({ fecha: '2099-11-20', reserva: requestId, horario: start, nombre: 'Paciente de prueba',
    telefono: '5500000002', tratamiento: '', motivo: 'Consulta' });
  await assert.rejects(registerPanelAppointment(form), /resultadoAgenda=created/);
  await assert.rejects(registerPanelAppointment(form), /resultadoAgenda=created/);
  assert.deepEqual(calls, ['find-booking', 'book', 'contact-record', 'find-booking', 'contact-record']);
});

test('appointment search does not return a patient’s phone number to the browser', async () => {
  const result = await searchPanelAppointments({ appointments: [], message: '' }, fields({ telefono: '5500000002' }));
  assert.deepEqual(result.appointments, [{ id: savedAppointment.eventId, patientName: 'Paciente de prueba', startAt: start, date: '2099-11-20' }]);
});

test('waitlist offers and withdrawals each require explicit confirmation', async () => {
  const form = fields({ solicitud: requestId, accion: 'offer', horario: start });
  await assert.rejects(operatePanelWaitlist(form), /resultadoEspera=invalid/);
  form.set('accion', 'withdraw');
  await assert.rejects(operatePanelWaitlist(form), /resultadoEspera=invalid/);
  assert.deepEqual(calls, []);

  form.set('confirmar', 'si');
  await assert.rejects(operatePanelWaitlist(form), /resultadoEspera=removed/);
  form.set('accion', 'offer');
  await assert.rejects(operatePanelWaitlist(form), /resultadoEspera=sent/);
  assert.deepEqual(calls, ['withdraw', 'offer']);
});
