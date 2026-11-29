'use client';

import { useActionState } from 'react';
import { searchPanelAppointments } from './appointment-actions';

export function AppointmentSearch({ timezone }: { timezone: string }) {
  const [result, action, pending] = useActionState(searchPanelAppointments, { appointments: [], message: '' });
  const format = new Intl.DateTimeFormat('es-MX', {
    timeZone: timezone, dateStyle: 'medium', timeStyle: 'short',
  });

  return <details className="panel-op" open={result.appointments.length > 0 || Boolean(result.message) || undefined}>
    <summary>Buscar cita por WhatsApp</summary>
    <form className="panel-op-form" action={action}>
      <label className="panel-op-field">Número de WhatsApp
        <input name="telefono" type="tel" autoComplete="off" maxLength={35} required />
      </label>
      <button className="panel-button" type="submit" disabled={pending}>{pending ? 'Buscando…' : 'Buscar citas futuras'}</button>
    </form>
    {result.message && <p className="panel-op-feedback" role="status">{result.message}</p>}
    {!!result.appointments.length && <ul className="panel-op-list">
      {result.appointments.map(event => {
        const time = new Date(event.startAt);
        const params = new URLSearchParams({ vista: 'agenda', fecha: event.date, cita: event.id });
        return <li className="panel-op-row" key={event.id}>
          <div><strong>{event.patientName}</strong><br />{format.format(time)}</div>
          <a className="panel-button" href={`/panel?${params}#gestionar-cita`}>Gestionar</a>
        </li>;
      })}
    </ul>}
  </details>;
}
