import { clinicDate, formatAppointment } from '@/lib/clinic-time';
import { getPanelAccess } from '@/lib/panel-access';
import type { PanelWaitlistEntry } from '@/lib/panel/data';
import { operationDate, operationPage, operationUuid } from '@/lib/panel/operation-input';
import { supabaseAdmin as db } from '@/lib/supabase';
import { waitlistOfferHistory, type WaitlistOfferStatus } from '@/lib/waitlist-offer-log';
import { waitlistSlots } from '@/lib/waitlist';
import type { PanelSearch } from '../panel-navigation';
import { operatePanelWaitlist } from './waitlist-actions';

const historyPageSize = 12;

const historyStatus: Record<WaitlistOfferStatus, string> = {
  sending: 'Enviando', sent: 'Aceptada por WhatsApp', unknown: 'Envío sin confirmar', send_error: 'Envío rechazado',
  accepted: 'Aceptada por el paciente', declined: 'Rechazada por el paciente', expired: 'Vencida',
  withdrawn: 'Solicitud retirada', unavailable: 'Horario dejó de estar disponible',
};

const feedback = {
  sent: 'WhatsApp aceptó la oferta. La cita se mueve si el paciente acepta y el espacio sigue disponible.',
  unknown: 'No se confirmó el envío. Revisa el historial y la oferta activa antes de volver a intentar.',
  rejected: 'WhatsApp rechazó el envío de la oferta.',
  unavailable: 'La solicitud o el horario dejó de estar disponible.',
  closed_window: 'La ventana de WhatsApp está cerrada y falta una plantilla de oferta aprobada.',
  already_offered: 'Ese horario ya tiene una oferta o ya se ofreció a este paciente.',
  busy: 'Benson está registrando otro cambio en la agenda. Intenta de nuevo en unos segundos.',
  processing: 'El paciente está respondiendo a la oferta. Actualiza la solicitud antes de retirarla.',
  removed: 'Solicitud retirada. La cita conserva su horario.',
  missing: 'La solicitud dejó de estar activa.',
  invalid: 'Revisa los datos y confirma la operación.',
};

type OfferRow = {
  offer_id: string;
  start_at: string;
  deadline: string | null;
  status: WaitlistOfferStatus;
  patients: { full_name: string | null } | null;
};

type RequestRow = {
  id: string;
  original_start: string;
  patients: { full_name: string | null } | null;
};

function waitlistHref(options: { page: number; request?: string | null; historyPage?: number }, anchor: string) {
  const params = new URLSearchParams({ vista: 'lista-de-espera' });
  if (options.page > 1) params.set('pagina', String(options.page));
  if (options.request) params.set('solicitud', options.request);
  if (options.historyPage) params.set('paginaOfertas', String(options.historyPage));
  return `/panel?${params}#${anchor}`;
}

async function findRequest(request: string) {
  const { data } = await db.from('appointment_waitlist').select('id,original_start,patients(full_name)')
    .eq('id', request).gt('original_start', new Date().toISOString()).maybeSingle().throwOnError();
  return data as unknown as RequestRow | null;
}

async function recentOffers(page: number) {
  const offset = (page - 1) * historyPageSize;
  const { data } = await waitlistOfferHistory().select('offer_id,start_at,deadline,status,patients(full_name)')
    .order('created_at', { ascending: false }).order('offer_id').range(offset, offset + historyPageSize).throwOnError();
  return (data ?? []) as unknown as OfferRow[];
}

function OfferHistory({ page, request, historyPage, history }: {
  page: number; request: string | null; historyPage: number; history: OfferRow[] | null;
}) {
  const now = Date.now();
  const href = (next: number) => waitlistHref({ page, request, historyPage: next }, 'historial-ofertas');
  return <section className="panel-op" id="historial-ofertas">
    <div className="panel-card-header"><h2>Historial de ofertas</h2></div>
    {history === null ? <p className="panel-notice panel-notice-error">No se pudo cargar el historial.</p>
      : history.length === 0 ? <p className="panel-notice">No hay ofertas en esta página.</p>
      : <ul className="panel-op-list">{history.slice(0, historyPageSize).map(offer => {
        const pending = offer.status === 'sending' || offer.status === 'sent' || offer.status === 'unknown';
        const expired = Boolean(pending && offer.deadline && Date.parse(offer.deadline) <= now);
        return <li className="panel-op-row" key={offer.offer_id}>
          <div><strong>{offer.patients?.full_name || 'Paciente'}</strong><br />{formatAppointment(offer.start_at)}</div>
          <div><strong>{expired ? 'Vencida' : historyStatus[offer.status]}</strong>
            {pending && !expired && offer.deadline && <><br />Vence {formatAppointment(offer.deadline)}</>}
          </div>
        </li>;
      })}</ul>}
    {(historyPage > 1 || (history?.length ?? 0) > historyPageSize) && <nav className="panel-op-inline" aria-label="Páginas de ofertas">
      {historyPage > 1 && <a className="panel-button" href={href(historyPage - 1)}>Anteriores</a>}
      {history && history.length > historyPageSize && historyPage < 99_999 && <a className="panel-button" href={href(historyPage + 1)}>Siguientes</a>}
    </nav>}
  </section>;
}

type OfferSlots = NonNullable<Awaited<ReturnType<typeof waitlistSlots>>>['slots'];

function RequestOperations({ request, page, date, slots }: { request: RequestRow; page: number; date: string | null; slots: OfferSlots | null }) {
  const patientName = request.patients?.full_name?.trim() || 'Paciente';
  const today = clinicDate();
  const latestDay = clinicDate(new Date(request.original_start));
  const hidden = <><input type="hidden" name="solicitud" value={request.id} />
    <input type="hidden" name="pagina" value={page} /></>;
  return <>
    <div className="panel-card-header"><div><h2>{patientName}</h2><p>Cita actual · {formatAppointment(request.original_start)}</p></div>
      <a href={waitlistHref({ page }, 'gestionar-espera')}>Cerrar</a></div>
    <form className="panel-op-form" method="get" action="/panel#gestionar-espera">
      <input type="hidden" name="vista" value="lista-de-espera" />{hidden}
      <label className="panel-op-field">Fecha para la oferta
        <input type="date" name="fechaOferta" defaultValue={date ?? today} min={today} max={latestDay} required />
      </label>
      <button type="submit" className="panel-button">Consultar horarios anteriores</button>
    </form>
    {date && slots === null ? <p className="panel-notice panel-notice-error">No se pudieron verificar los horarios de esta solicitud.</p>
      : date && slots?.length === 0 ? <p className="panel-notice">No hay espacios anteriores a la cita en ese día.</p>
      : date && slots && <form className="panel-op-form" action={operatePanelWaitlist}>
        {hidden}<input type="hidden" name="accion" value="offer" />
        <label className="panel-op-field">Horario que se ofrecerá
          <select name="horario" defaultValue="" required>
            <option value="" disabled>Selecciona una hora</option>
            {slots.map(slot => <option key={slot.start} value={slot.start}>{slot.label}</option>)}
          </select>
        </label>
        <label className="panel-op-inline"><input name="confirmar" type="checkbox" value="si" required />
          Confirmo enviar esta oferta a {patientName} por WhatsApp.
        </label>
        <button type="submit" className="panel-button panel-primary">Enviar oferta</button>
      </form>}
    <details className="panel-op">
      <summary>Retirar solicitud</summary>
      <form className="panel-op-form" action={operatePanelWaitlist}>
        {hidden}<input type="hidden" name="accion" value="withdraw" />
        <label className="panel-op-inline"><input name="confirmar" type="checkbox" value="si" required />
          Confirmo retirar a {patientName} de la lista. Su cita conserva el horario y una oferta vigente puede pasar al siguiente paciente.
        </label>
        <button type="submit" className="panel-button">Retirar de la lista</button>
      </form>
    </details>
  </>;
}

export async function WaitlistOperations({ search = {}, entries = [] }: { search?: PanelSearch; entries?: PanelWaitlistEntry[] } = {}) {
  if ((await getPanelAccess()).status !== 'authenticated') return null;
  const page = operationPage(search.pagina);
  const historyPage = operationPage(search.paginaOfertas);
  const request = operationUuid(search.solicitud);
  const [entry, history] = await Promise.all([
    request ? findRequest(request).catch(() => null) : null,
    recentOffers(historyPage).catch(() => null),
  ]);
  const requestedDate = operationDate(search.fechaOferta);
  const date = entry && requestedDate && requestedDate >= clinicDate() && requestedDate <= clinicDate(new Date(entry.original_start)) ? requestedDate : null;
  const available = entry && date ? await waitlistSlots(entry.id, date).catch(() => null) : null;
  const result = typeof search.resultadoEspera === 'string' && Object.hasOwn(feedback, search.resultadoEspera)
    ? feedback[search.resultadoEspera as keyof typeof feedback] : null;

  return <section className="panel-card">
    <header className="panel-card-header"><div><h2>Operación de lista de espera</h2></div></header>
    <div className="panel-card-content panel-op-list">
      <section className="panel-op" id="gestionar-espera">
        {result && <p className="panel-op-feedback" role="status">{result}</p>}
        {entry ? <RequestOperations request={entry} {...{ page, date }} slots={available?.slots ?? null} />
          : request ? <p className="panel-notice">No se encontró una solicitud activa.</p>
          : entries.length > 0 && <form method="get" action="/panel#gestionar-espera" className="panel-op-form">
            <input type="hidden" name="vista" value="lista-de-espera" /><input type="hidden" name="pagina" value={page} />
            <label className="panel-op-field">Solicitud
              <select name="solicitud" defaultValue="" required>
                <option value="" disabled>Selecciona un paciente</option>
                {entries.map(item => <option value={item.id} key={item.id}>{item.patientName} · {formatAppointment(item.originalStart)}</option>)}
              </select>
            </label>
            <button type="submit" className="panel-button">Gestionar solicitud</button>
          </form>}
      </section>
      <OfferHistory {...{ page, request, historyPage, history }} />
    </div>
  </section>;
}
