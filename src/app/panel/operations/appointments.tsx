import { randomUUID } from 'node:crypto';
import { appointmentPatientName, getAvailableSlots, type CalendarEventData } from '@/lib/calendar';
import { clinicDate, CLINIC_TIMEZONE, formatAppointment } from '@/lib/clinic-time';
import { getPanelAccess } from '@/lib/panel-access';
import { getPanelAppointment, panelAppointmentVersion, panelEventId, panelSchedulableTreatments, panelTreatmentId } from '@/lib/panel/agenda-operations';
import type { PanelAppointment } from '@/lib/panel/data';
import { operationDate } from '@/lib/panel/operation-input';
import { DEFAULT_APPOINTMENT_MINUTES, type SchedulableTreatment } from '@/lib/treatment-duration';
import { hasVerifiedCancellationContact, isPatientNoticeDestination } from '@/lib/appointment-notices';
import type { PanelSearch } from '../panel-navigation';
import { managePanelAppointment, registerPanelAppointment } from './appointment-actions';
import { AppointmentSearch } from './appointment-search';

const feedback = {
  created: 'Cita guardada en Google Calendar.',
  moved: 'Cita reagendada. El paciente podrá confirmar el nuevo horario en WhatsApp.',
  contact: 'WhatsApp actualizado en Calendar.',
  arrival: 'Asistencia registrada en Calendar.',
  cancelled: 'Cita cancelada sin enviar aviso de cancelación.',
  cancelled_accepted: 'Cita cancelada. WhatsApp aceptó el aviso al paciente.',
  cancelled_unverified: 'Cita cancelada. El contacto cambió y el aviso no salió.',
  cancelled_unknown: 'Cita cancelada. No se confirmó el envío del aviso.',
  invalid: 'Revisa los datos y vuelve a confirmar.',
  unavailable: 'El horario o el tratamiento dejó de estar disponible. Consulta otras opciones.',
  unverified: 'El WhatsApp de la cita debe coincidir con la ficha del paciente para enviar el aviso.',
  busy: 'Benson está registrando otro cambio en la agenda. Intenta de nuevo en unos segundos.',
  changed: 'La cita cambió o ya pasó. Actualiza la agenda para consultar su estado.',
  too_early: 'Puedes marcar una inasistencia a partir de la hora de la cita.',
  unknown: 'No se pudo verificar el resultado. Revisa la agenda antes de volver a intentarlo.',
};

type Slots = Awaited<ReturnType<typeof getAvailableSlots>>['slots'];

function SlotPicker({ slots, label = 'Horario disponible' }: { slots: Slots; label?: string }) {
  return <label className="panel-op-field">{label}
    <select name="horario" defaultValue="" required>
      <option value="" disabled>Selecciona una hora</option>
      {slots.map(slot => <option key={slot.start} value={slot.start}>{slot.label}</option>)}
    </select>
  </label>;
}

function AppointmentFields({ event, version, date }: { event: CalendarEventData; version: string; date: string }) {
  return <>
    <input type="hidden" name="cita" value={event.eventId} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="fecha" value={date} />
  </>;
}

function Confirmation({ children }: { children: string }) {
  return <label className="panel-op-inline"><input name="confirmar" type="checkbox" value="si" required /> {children}</label>;
}

function BookingForm({ day, today, selectedDay, treatmentId, treatments, slots, open }: {
  day: string; today: string; selectedDay: string | null; treatmentId: number | null;
  treatments: SchedulableTreatment[] | null; slots: Slots | null; open: boolean;
}) {
  return <details id="crear-cita" className="panel-op" open={open || undefined}>
    <summary>Crear cita</summary>
    {treatments === null ? <p className="panel-notice panel-notice-error">No se pudo consultar el catálogo.</p> : <>
      <form className="panel-op-form" method="get" action="/panel#crear-cita">
        <input type="hidden" name="vista" value="agenda" />
        <input type="hidden" name="fecha" value={day} />
        <div className="panel-op-grid">
          <label className="panel-op-field">Fecha de la cita
            <input name="fechaHorario" type="date" min={today} defaultValue={selectedDay ?? (day < today ? today : day)} required />
          </label>
          <label className="panel-op-field">Tratamiento
            <select name="tratamiento" defaultValue={treatmentId ?? ''}>
              <option value="">Cita general ({DEFAULT_APPOINTMENT_MINUTES} min)</option>
              {treatments.map(treatment => <option key={treatment.id} value={treatment.id}>{treatment.name} ({treatment.duration_minutes} min)</option>)}
            </select>
          </label>
        </div>
        <button className="panel-button" type="submit">Consultar horarios</button>
      </form>
      {selectedDay && slots === null ? <p className="panel-notice panel-notice-error">No se pudieron consultar los horarios.</p>
        : selectedDay && slots?.length === 0 ? <p className="panel-notice">No hay horarios disponibles ese día.</p>
        : selectedDay && slots && <form className="panel-op-form" action={registerPanelAppointment}>
          <input type="hidden" name="reserva" value={randomUUID()} />
          <input type="hidden" name="fecha" value={selectedDay} />
          <input type="hidden" name="tratamiento" value={treatmentId ?? ''} />
          <SlotPicker slots={slots} />
          <div className="panel-op-grid">
            <label className="panel-op-field">Nombre del paciente<input name="nombre" maxLength={90} autoComplete="off" required /></label>
            <label className="panel-op-field">WhatsApp<input name="telefono" type="tel" maxLength={35} autoComplete="off" required /></label>
          </div>
          <label className="panel-op-field">Motivo o tratamiento<textarea name="motivo" maxLength={240}
            defaultValue={treatments.find(item => item.id === treatmentId)?.name} required /></label>
          <button className="panel-button panel-primary" type="submit">Confirmar y registrar cita</button>
        </form>}
    </>}
  </details>;
}

function ManagedAppointment({ event, date, today, moveDay, moveSlots, notify }: {
  event: CalendarEventData; date: string; today: string; moveDay: string | null; moveSlots: Slots | null; notify: boolean;
}) {
  const version = panelAppointmentVersion(event);
  const isFuture = Date.parse(event.start) > Date.now();
  return <section className="panel-op" id="gestionar-cita">
    <div className="panel-card-header"><div><h2>Gestionar cita</h2>
      <p>{appointmentPatientName(event.summary)} · {formatAppointment(event.start)}</p></div>
      <a href={`/panel?vista=agenda&fecha=${date}`}>Cerrar</a></div>
    {clinicDate(new Date(event.start)) === today && <form className="panel-op-form" action={managePanelAppointment}>
      <AppointmentFields {...{ event, version, date }} />
      <input type="hidden" name="confirmar" value="si" />
      <div className="panel-op-inline">
        <button type="submit" className="panel-button" name="accion" value="arrived">Registrar llegada</button>
        <button type="submit" className="panel-button" name="accion" value="no_show" disabled={isFuture}>Registrar inasistencia</button>
      </div>
    </form>}
    {isFuture && <>
      {isPatientNoticeDestination(event.patientPhone) && <details className="panel-op" open={moveDay !== null || undefined}>
        <summary>Cambiar horario</summary>
        <form className="panel-op-form" method="get" action="/panel#gestionar-cita">
          <input type="hidden" name="vista" value="agenda" />
          <input type="hidden" name="fecha" value={date} />
          <input type="hidden" name="cita" value={event.eventId} />
          <label className="panel-op-field">Nueva fecha
            <input name="fechaHorario" type="date" min={today} defaultValue={moveDay ?? clinicDate(new Date(event.start))} required />
          </label>
          <button type="submit" className="panel-button">Consultar horarios</button>
        </form>
        {moveDay && moveSlots === null ? <p className="panel-notice panel-notice-error">No se pudieron consultar los horarios.</p>
          : moveDay && moveSlots?.length === 0 ? <p className="panel-notice">No hay otros horarios disponibles ese día.</p>
          : moveDay && moveSlots && <form className="panel-op-form" action={managePanelAppointment}>
            <AppointmentFields {...{ event, version, date }} />
            <input type="hidden" name="accion" value="move" />
            <SlotPicker slots={moveSlots} label="Nuevo horario" />
            <Confirmation>Confirmo el cambio. Benson podrá ofrecer el horario liberado.</Confirmation>
            <button type="submit" className="panel-button panel-primary">Reagendar cita</button>
          </form>}
      </details>}
      <details className="panel-op">
        <summary>Corregir WhatsApp</summary>
        <form className="panel-op-form" action={managePanelAppointment}>
          <AppointmentFields {...{ event, version, date }} />
          <input type="hidden" name="accion" value="contact" />
          <label className="panel-op-field">Nuevo WhatsApp{event.patientPhone ? ` · actual termina en ${event.patientPhone.slice(-4)}` : ''}
            <input name="telefono" type="tel" maxLength={35} autoComplete="off" required />
          </label>
          <Confirmation>El nuevo número pertenece a este paciente.</Confirmation>
          <button type="submit" className="panel-button">Guardar WhatsApp</button>
        </form>
      </details>
      <details className="panel-op">
        <summary>Cancelar cita</summary>
        <form className="panel-op-form" action={managePanelAppointment}>
          <AppointmentFields {...{ event, version, date }} />
          <Confirmation>Confirmo la cancelación. Benson podrá ofrecer el horario liberado.</Confirmation>
          <div className="panel-op-inline">
            <button type="submit" className="panel-button" name="accion" value="cancel">Cancelar sin aviso</button>
            {notify && <button type="submit" className="panel-button" name="accion" value="cancel_notice">
              Cancelar y avisar al WhatsApp ····{event.patientPhone.slice(-4)}
            </button>}
          </div>
        </form>
      </details>
    </>}
  </section>;
}

export async function AppointmentOperations({ date, search = {}, appointments = [] }: {
  date: string; search?: PanelSearch; appointments?: PanelAppointment[];
}) {
  if ((await getPanelAccess()).status !== 'authenticated') return null;
  const today = clinicDate();
  const result = typeof search.resultadoAgenda === 'string' && Object.hasOwn(feedback, search.resultadoAgenda)
    ? feedback[search.resultadoAgenda as keyof typeof feedback] : null;
  const id = panelEventId(search.cita);
  const requestedDay = operationDate(search.fechaHorario);
  const selectedDay = requestedDay && requestedDay >= today ? requestedDay : null;
  const treatmentId = panelTreatmentId(search.tratamiento);
  const [treatments, event] = await Promise.all([
    panelSchedulableTreatments().catch(() => null),
    id ? getPanelAppointment(id).catch(() => null) : null,
  ]);
  const treatment = treatments?.find(item => item.id === treatmentId);
  const [slots, notify] = await Promise.all([
    selectedDay && event ? getAvailableSlots(selectedDay, Date.parse(event.end) - Date.parse(event.start))
      .then(response => response.slots.filter(slot => Date.parse(slot.start) !== Date.parse(event.start))).catch(() => null)
      : selectedDay && !id && (treatmentId === null || treatment) ? getAvailableSlots(selectedDay,
        (treatment?.duration_minutes ?? DEFAULT_APPOINTMENT_MINUTES) * 60_000).then(response => response.slots).catch(() => null) : null,
    event ? hasVerifiedCancellationContact(event).catch(() => false) : false,
  ]);

  return <section className="panel-card">
    <header className="panel-card-header"><div><h2>Operación de agenda</h2></div></header>
    <div className="panel-card-content panel-op-list">
      {result && <p className="panel-op-feedback" role="status">{result}</p>}
      {event ? <ManagedAppointment {...{ event, date, today, notify }} moveDay={selectedDay} moveSlots={slots} />
        : id ? <p className="panel-notice" id="gestionar-cita">La cita seleccionada ya no está disponible.</p>
        : <div id="gestionar-cita">{appointments.length > 0 && <form className="panel-op-form" method="get" action="/panel#gestionar-cita">
          <input type="hidden" name="vista" value="agenda" />
          <input type="hidden" name="fecha" value={date} />
          <label className="panel-op-field">Cita de la agenda
            <select name="cita" defaultValue="" required>
              <option value="" disabled>Selecciona una cita</option>
              {appointments.map(item => <option value={item.id} key={item.id}>{item.patientName} · {formatAppointment(item.startAt)}</option>)}
            </select>
          </label>
          <button type="submit" className="panel-button">Gestionar cita</button>
        </form>}</div>}
      <BookingForm day={date} {...{ today, treatmentId, treatments }} selectedDay={id ? null : selectedDay} slots={id ? null : slots}
        open={!id && (selectedDay !== null || result !== null)} />
      <AppointmentSearch timezone={CLINIC_TIMEZONE} />
    </div>
  </section>;
}
