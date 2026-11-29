'use client';

import { useActionState, useState } from 'react';
import { prepareClinicBooking, prepareDemoClinicBooking, type BookingState } from './booking-actions';

export function BookingForm({ demo, slots, date, service }: {
  demo: boolean; slots: { value: string; label: string }[]; date: string; service: string;
}) {
  const [dismissed, setDismissed] = useState<BookingState | null>(null);
  const [result, action, pending] = useActionState(demo ? prepareDemoClinicBooking : prepareClinicBooking, {} as BookingState);
  const current = result !== dismissed && slots.find(slot => slot.value === result.slot);

  if (current && (demo ? result.demo : result.url)) {
    return <div className="clinic-booking-form">
      <strong>Horario elegido · {current.label}</strong>
      <div className="clinic-booking-result" role="status">
        {!demo && result.url ? <>
          <p>Envía el mensaje preparado en WhatsApp. La cita se guarda al confirmar con el asistente de la clínica.</p>
          <a className="clinic-button" href={result.url} target="_blank" rel="noopener noreferrer">Abrir WhatsApp para confirmar</a>
        </> : <p>Horario seleccionado en la demostración. Aquí se abriría WhatsApp para confirmar.</p>}
        <button className="clinic-button clinic-button-outline" type="button" onClick={() => setDismissed(result)}>Elegir otro horario</button>
      </div>
    </div>;
  }

  return <form action={action} className="clinic-booking-form">
    <input type="hidden" name="date" value={date} /><input type="hidden" name="service" value={service} />
    <fieldset disabled={pending}>
      <legend>Horarios disponibles</legend>
      <div className="clinic-slots">{slots.map(slot => <label key={slot.value}>
        <input type="radio" name="slot" value={slot.value} required />
        <span>{slot.label}</span>
      </label>)}</div>
    </fieldset>
    <div className="clinic-booking-result">
      <button className="clinic-button" disabled={pending} type="submit">
        {pending ? 'Verificando horario…' : demo ? 'Probar este horario' : 'Preparar mi reserva'}
      </button>
      {result.message && <p role="alert">{result.message}</p>}
    </div>
  </form>;
}
