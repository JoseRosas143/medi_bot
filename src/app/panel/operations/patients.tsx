import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { findUpcomingAppointmentsByWhatsApp, getPatientVisitHistory, type CalendarEventData } from '@/lib/calendar';
import { findDirectoryPatient, patientDirectory, searchPatientDirectory, type DirectoryPatient } from '@/lib/patient-directory';
import { operationCookies, panelDayTime, panelOperationUrl, requirePanelStaff } from '@/lib/panel/operation-session';
import { supabaseAdmin as db } from '@/lib/supabase';
import { isWhatsAppPhone } from '@/lib/whatsapp';
import type { PanelSearch } from '../panel-navigation';
import { addPanelAccountEntry, savePanelPatientName, searchPanelPatients, selectPanelPatient } from './patient-actions';
import { openInboxContact } from './inbox-actions';

const directorySize = 15;
const movementSize = 10;
const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const patientFeedback: Record<string, string> = {
  'ficha-cambio': 'La ficha cambió. Abre el expediente y vuelve a intentarlo.',
  'nombre-invalido': 'Escribe un nombre de 2 a 90 caracteres con letras, espacios, guiones o apóstrofos.',
  'nombre-guardado': 'Nombre actualizado.',
  'error-nombre': 'No se pudo confirmar el cambio de nombre. Revisa la ficha antes de intentar de nuevo.',
  'movimiento-invalido': 'Selecciona cargo o abono y registra un importe válido en MXN y un concepto.',
  'movimiento-guardado': 'Movimiento registrado en la cuenta.',
  'movimiento-incierto': 'No se pudo confirmar el registro. Revisa los movimientos antes de volver a registrarlo.',
  'saldo-insuficiente': 'El abono supera el saldo pendiente. Consulta el saldo actualizado.',
};

function pageNumber(value: PanelSearch[string]) {
  return typeof value === 'string' && /^\d{1,4}$/.test(value) ? Math.max(1, Number(value)) : 1;
}

function pageLinks(page: number, more: boolean, field: 'pagina' | 'movimientos') {
  const base = panelOperationUrl('pacientes');
  if (page === 1 && !more) return null;
  return <nav className="panel-op-inline" aria-label={field === 'pagina' ? 'Páginas del directorio' : 'Páginas de movimientos'}>
    {page > 1 && <a className="panel-button" href={`${base}&${field}=${page - 1}`}>Anterior</a>}
    {more && <a className="panel-button" href={`${base}&${field}=${page + 1}`}>Siguiente</a>}
  </nav>;
}

async function directoryPage(query: string, page: number) {
  if (query) return searchPatientDirectory(query, directorySize + 1);
  const from = (page - 1) * directorySize;
  const { data } = await patientDirectory().range(from, from + directorySize).throwOnError();
  return { patients: (data ?? []) as DirectoryPatient[], broad: false, valid: true };
}

async function patientAccount(phone: string, page: number) {
  const from = (page - 1) * movementSize;
  const [balance, statements] = await Promise.all([
    db.rpc('patient_account_balance', { p_phone: phone }).throwOnError(),
    db.from('patient_account_entries').select('id,delta_cents,note,created_at').eq('phone', phone)
      .order('created_at', { ascending: false }).order('id').range(from, from + movementSize).throwOnError(),
  ]);
  const cents = Number(balance.data);
  if (balance.data === null || !Number.isSafeInteger(cents) || cents < 0) throw new Error('Invalid balance');
  return { cents, movements: (statements.data ?? []) as { id: string; delta_cents: number; note: string; created_at: string }[] };
}

function VisitList({ visits, upcoming = false }: { visits: CalendarEventData[] | null; upcoming?: boolean }) {
  return visits === null ? <p className="panel-op-feedback">No se pudo consultar Calendar. Recarga la ficha para volver a intentar.</p>
    : !visits.length ? <p>{upcoming ? 'Sin citas futuras.' : 'Sin citas registradas en ese periodo.'}</p>
      : <ul className="panel-op-list">{visits.slice(0, 12).map(visit => <li className="panel-op-row" key={visit.eventId}>
        <strong>{panelDayTime.format(new Date(visit.start))}</strong>
        <span>{visit.visitStatus === 'arrived' ? 'Llegó' : visit.visitStatus === 'no_show' ? 'No asistió'
          : visit.attendanceConfirmed ? 'Confirmada' : upcoming ? 'Programada' : 'Sin registro de asistencia'}</span>
      </li>)}</ul>;
}

async function PatientRecord({ phone, accountPage }: { phone: string; accountPage: number }) {
  const found = await findDirectoryPatient(phone).then(patient => ({ patient, error: false }), () => ({ patient: null, error: true }));
  if (!found.patient) return <p className="panel-op-feedback">
    {found.error ? 'No se pudo abrir la ficha. Recarga la página.' : 'La ficha ya no está disponible. Elige otro paciente.'}
  </p>;
  const patient = found.patient;
  const now = Date.now();
  const [upcoming, seen, account] = await Promise.all([
    findUpcomingAppointmentsByWhatsApp(phone).catch(() => null),
    getPatientVisitHistory(phone, new Date(now - 180 * 86_400_000).toISOString(), new Date(now).toISOString())
      .then(visits => visits.filter(visit => Date.parse(visit.start) < now).sort((a, b) => Date.parse(b.start) - Date.parse(a.start)))
      .catch(() => null),
    patientAccount(phone, accountPage).catch(() => null),
  ]);
  return <div className="panel-op-grid">
    <section className="panel-card panel-op">
      <h2>{patient.full_name || 'Paciente sin nombre'}</h2>
      <p>WhatsApp +{patient.phone}</p>
      {patient.last_inbound_at && <p>Último mensaje · {panelDayTime.format(new Date(patient.last_inbound_at))}</p>}
      <form action={savePanelPatientName} className="panel-op-form">
        <input type="hidden" name="paciente" value={phone} />
        {patient.full_name !== null && <input type="hidden" name="original" value={patient.full_name} />}
        <label className="panel-op-field">Nombre completo
          <input name="nombre" autoComplete="off" defaultValue={patient.full_name ?? ''} required minLength={2} maxLength={90} />
        </label>
        <button className="panel-button" type="submit">Guardar nombre</button>
      </form>
      <form action={openInboxContact}>
        <input type="hidden" name="contacto" value={phone} />
        <input type="hidden" name="bandeja" value="recientes" />
        <button className="panel-button" type="submit">Abrir conversación</button>
      </form>
    </section>
    <section className="panel-card panel-op">
      <h2>Próximas citas</h2>
      <VisitList visits={upcoming} upcoming />
      <h3>Asistencia de los últimos 180 días</h3>
      {seen && <p>Llegó {seen.filter(visit => visit.visitStatus === 'arrived').length} · No asistió {seen.filter(visit => visit.visitStatus === 'no_show').length}</p>}
      <VisitList visits={seen} />
    </section>
    <section className="panel-card panel-op">
      <h2>Cuenta del paciente</h2>
      {account === null ? <p className="panel-op-feedback">No se pudo consultar el saldo. Recarga la ficha antes de registrar un movimiento.</p> : <>
        <p>Saldo pendiente <strong>{mxn.format(account.cents / 100)} MXN</strong></p>
        <form action={addPanelAccountEntry} className="panel-op-form">
          <input type="hidden" name="paciente" value={phone} />
          <input type="hidden" name="movimiento-id" value={randomUUID()} />
          <label className="panel-op-field">Tipo de movimiento
            <select name="tipo" required defaultValue=""><option value="" disabled>Selecciona</option><option value="cargo">Cargo</option><option value="abono">Abono</option></select>
          </label>
          <label className="panel-op-field">Importe en MXN<input name="importe" inputMode="decimal" maxLength={11} placeholder="0.00" required /></label>
          <label className="panel-op-field">Concepto<input name="concepto" required maxLength={160} /></label>
          <button className="panel-button panel-primary" type="submit">Registrar movimiento</button>
        </form>
        <h3>Movimientos registrados</h3>
        {account.movements.length ? <ul className="panel-op-list">
          {account.movements.slice(0, movementSize).map(row => <li className="panel-op-row" key={row.id}>
            <span><strong>{row.note}</strong><small>{panelDayTime.format(new Date(row.created_at))}</small></span>
            <span>{row.delta_cents > 0 ? 'Cargo' : 'Abono'} · {mxn.format(Math.abs(row.delta_cents) / 100)}</span>
          </li>)}
        </ul> : <p>{accountPage > 1 ? 'No hay más movimientos.' : 'Aún no hay movimientos registrados.'}</p>}
        {pageLinks(accountPage, account.movements.length > movementSize, 'movimientos')}
      </>}
    </section>
  </div>;
}

export async function PatientsOperations({ search }: { search: PanelSearch }) {
  await requirePanelStaff();
  const cookieStore = await cookies();
  const selected = cookieStore.get(operationCookies.patient)?.value ?? '';
  const query = cookieStore.get(operationCookies.query)?.value.slice(0, 100) ?? '';
  const page = pageNumber(search.pagina);
  const feedback = typeof search.resultado === 'string' && Object.hasOwn(patientFeedback, search.resultado) ? patientFeedback[search.resultado] : null;
  if (isWhatsAppPhone(selected)) return <div className="panel-op">
    <form action={selectPanelPatient}><button className="panel-button" type="submit">Volver al directorio</button></form>
    {feedback && <p role="status" className="panel-op-feedback">{feedback}</p>}
    <PatientRecord phone={selected} accountPage={pageNumber(search.movimientos)} />
  </div>;

  const directory = await directoryPage(query, page).catch(() => null);
  return <section className="panel-card panel-op">
    <h2>Directorio de pacientes</h2>
    <form action={searchPanelPatients} className="panel-op-inline">
      <label className="panel-op-field">Nombre o WhatsApp
        <input type="search" name="busqueda" autoComplete="off" defaultValue={query} maxLength={100} placeholder="Nombre, número o últimos 4 dígitos" />
      </label>
      <button className="panel-button panel-primary" type="submit">Buscar</button>
    </form>
    {query && <form action={searchPanelPatients}><button className="panel-button" type="submit">Limpiar búsqueda</button></form>}
    {feedback && <p role="status" className="panel-op-feedback">{feedback}</p>}
    {directory === null ? <p className="panel-op-feedback">No se pudo cargar el directorio. Recarga la página.</p>
      : !directory.valid ? <p>Escribe al menos dos letras de un nombre o los últimos cuatro dígitos del WhatsApp.</p>
      : <>
        {!directory.patients.length && <p>{query ? 'No hay coincidencias.' : 'No hay pacientes en esta página.'}</p>}
        {query && (directory.broad || directory.patients.length > directorySize) && <p>Agrega un apellido o usa el WhatsApp para acotar la búsqueda.</p>}
        <ul className="panel-op-list">{directory.patients.slice(0, directorySize).map(patient => <li className="panel-op-row" key={patient.phone}>
          <span><strong>{patient.full_name || 'Paciente sin nombre'}</strong><small>WhatsApp · •••• {patient.phone.slice(-4)}</small></span>
          <form action={selectPanelPatient}>
            <input type="hidden" name="paciente" value={patient.phone} />
            <button className="panel-button" type="submit">Abrir ficha</button>
          </form>
        </li>)}</ul>
        {!query && pageLinks(page, directory.patients.length > directorySize, 'pagina')}
      </>}
  </section>;
}
