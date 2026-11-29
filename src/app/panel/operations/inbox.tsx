import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { patientHumanSession } from '@/lib/human-chat';
import { operationCookies, panelDayTime, panelOperationUrl, requirePanelStaff } from '@/lib/panel/operation-session';
import { supabaseAdmin as db } from '@/lib/supabase';
import { hasWhatsAppWindow, isWhatsAppPhone } from '@/lib/whatsapp';
import type { PanelSearch } from '../panel-navigation';
import { changeInboxMode, openInboxContact, replyFromInbox } from './inbox-actions';

const queueSize = 15;
const historySize = 25;
const feedbackMessages: Record<string, string> = {
  'tomada': 'Recepción tiene el control de la conversación.',
  'cerrada': 'La conversación volvió a Benson.',
  'cambio': 'La conversación cambió. Verifica su estado antes de continuar.',
  'ocupada': 'Hay otra acción en esta conversación. Espera unos segundos y actualiza.',
  'error-modo': 'No se pudo confirmar el cambio. Actualiza la conversación para revisar quién tiene el control.',
  'ventana': 'La ventana de 24 horas de WhatsApp está cerrada. El paciente debe volver a escribir para que puedas responder.',
  'sin-configuracion': 'La conexión de WhatsApp del bot aún no está configurada. Consulta al administrador de la clínica.',
  'mensaje-invalido': 'Escribe un mensaje de entre 1 y 4096 caracteres.',
  'aceptada': 'WhatsApp aceptó el mensaje. La entrega al teléfono está pendiente de confirmar.',
  'aceptada-sin-historial': 'WhatsApp aceptó el mensaje, pero el panel no pudo guardarlo en el historial. Verifica el envío antes de repetirlo.',
  'rechazada': 'WhatsApp rechazó el envío. Revisa que la cuenta de WhatsApp esté operativa antes de intentarlo otra vez.',
  'incierta': 'No se pudo confirmar el envío. Verifica el historial y WhatsApp antes de intentarlo de nuevo.',
  'duplicada': 'Este intento de envío ya se registró. Revisa el historial antes de crear otro.',
};

type Queue = 'equipo' | 'recientes';
type Contact = { phone: string; full_name: string | null; chat_mode: string; last_inbound_at: string | null };
type Message = { id: string; role: string; content: string; created_at: string };

function pageNumber(value: PanelSearch[string]) {
  return typeof value === 'string' && /^\d{1,4}$/.test(value) ? Math.max(1, Number(value)) : 1;
}

const patientLabel = (contact: Contact) => contact.full_name?.trim() || 'Paciente sin nombre';
const inbox = (queue: Queue) => panelOperationUrl('bandeja', undefined, queue);

async function fetchQueue(queue: Queue, page: number) {
  const from = (page - 1) * queueSize;
  const entries = db.from('patients').select('phone,full_name,chat_mode,last_inbound_at');
  if (queue === 'equipo') entries.eq('chat_mode', 'WAITING_HUMAN');
  else entries.not('last_inbound_at', 'is', null);
  const { data } = await entries.order('last_inbound_at', { ascending: false, nullsFirst: false })
    .order('phone').range(from, from + queueSize).throwOnError();
  return (data ?? []) as Contact[];
}

async function messages(phone: string, page: number) {
  const from = (page - 1) * historySize;
  const { data } = await db.from('chat_messages').select('id,role,content,created_at').eq('patient_phone', phone)
    .order('created_at', { ascending: false }).order('id').range(from, from + historySize).throwOnError();
  return (data ?? []) as Message[];
}

function pages(queue: Queue, field: 'pagina' | 'historial', page: number, more: boolean) {
  if (page === 1 && !more) return null;
  const href = `${inbox(queue)}&${field}=`;
  return <nav className="panel-op-inline" aria-label={field === 'pagina' ? 'Páginas de bandeja' : 'Páginas de mensajes'}>
    {page > 1 && <a className="panel-button" href={href + (page - 1)}>{field === 'pagina' ? 'Anterior' : 'Más recientes'}</a>}
    {more && <a className="panel-button" href={href + (page + 1)}>{field === 'pagina' ? 'Siguiente' : 'Más antiguos'}</a>}
  </nav>;
}

function ContactFields({ phone, queue, session }: { phone: string; queue: Queue; session?: string | null }) {
  return <>
    <input type="hidden" name="contacto" value={phone} />
    <input type="hidden" name="bandeja" value={queue} />
    {session && <input type="hidden" name="sesion" value={session} />}
  </>;
}

async function Conversation({ phone, queue, historyPage }: { phone: string; queue: Queue; historyPage: number }) {
  const [contact, history] = await Promise.all([
    patientHumanSession(phone).then(data => ({ data, error: false }), () => ({ data: null, error: true })),
    messages(phone, historyPage).catch(() => null),
  ]);
  if (!contact.data) return <section className="panel-card panel-op"><p className="panel-op-feedback">
    {contact.error ? 'No se pudo abrir la conversación. Actualiza la bandeja.' : 'El contacto ya no está disponible.'}
  </p></section>;

  const patient = contact.data;
  const waiting = patient.chat_mode === 'WAITING_HUMAN';
  const open = hasWhatsAppWindow(patient.last_inbound_at);
  const historyRows = history?.slice(0, historySize).reverse();
  return <section className="panel-card panel-op">
    <h2>{patientLabel(patient)}</h2>
    <p>WhatsApp · •••• {phone.slice(-4)} · {waiting ? 'En recepción' : 'Atiende Benson'}</p>
    <div className="panel-op-inline">
      <a className="panel-button" href={inbox(queue)}>Actualizar</a>
      <form action={changeInboxMode}>
        <ContactFields phone={phone} queue={queue} session={patient.human_session_id} />
        <button className="panel-button" type="submit" name="accion" value={waiting ? 'cerrar' : 'tomar'}>
          {waiting ? 'Devolver a Benson' : 'Tomar conversación'}
        </button>
      </form>
    </div>
    <h3>Mensajes registrados</h3>
    {historyRows === undefined ? <p className="panel-op-feedback">No se pudo cargar el historial. Actualiza la conversación.</p>
      : !historyRows.length ? <p>{historyPage > 1 ? 'No hay mensajes más antiguos.' : 'Aún no hay mensajes registrados.'}</p>
      : <ol className="panel-op-list">{historyRows.map(message => <li className="panel-op-row panel-op-message" key={message.id}>
        <div><strong>{message.role === 'user' ? 'Paciente' : message.role === 'doctor' ? 'Recepción' : 'Benson'}</strong>
          <small>{panelDayTime.format(new Date(message.created_at))}</small><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.content}</p></div>
      </li>)}</ol>}
    {pages(queue, 'historial', historyPage, (history?.length ?? 0) > historySize)}
    {!open ? <p className="panel-op-feedback">El paciente necesita volver a escribir para abrir la ventana de WhatsApp.</p>
      : !waiting ? <p>Toma la conversación para responder por WhatsApp.</p>
      : !patient.human_session_id ? <p className="panel-op-feedback">Devuelve esta conversación a Benson y vuelve a tomarla para habilitar el envío.</p>
      : <form action={replyFromInbox} className="panel-op-form">
        <ContactFields phone={phone} queue={queue} session={patient.human_session_id} />
        <input type="hidden" name="envio-id" value={randomUUID()} />
        <label className="panel-op-field">Respuesta por WhatsApp
          <textarea name="mensaje" required maxLength={4096} rows={3} />
        </label>
        <button className="panel-button panel-primary" type="submit">Enviar mensaje</button>
      </form>}
  </section>;
}

export async function InboxOperations({ search }: { search: PanelSearch }) {
  await requirePanelStaff();
  const queue = search.bandeja === 'recientes' ? 'recientes' : 'equipo';
  const page = pageNumber(search.pagina);
  const phone = (await cookies()).get(operationCookies.contact)?.value ?? '';
  const contacts = await fetchQueue(queue, page).catch(() => null);
  const feedback = typeof search.resultado === 'string' && Object.hasOwn(feedbackMessages, search.resultado) ? feedbackMessages[search.resultado] : null;
  return <div className="panel-op">
    {feedback && <p role="status" className="panel-op-feedback">{feedback}</p>}
    <div className="panel-op-grid">
      <section className="panel-card panel-op">
        <h2>Conversaciones de WhatsApp</h2>
        <nav className="panel-op-inline" aria-label="Filtrar conversaciones">
          <a className={`panel-button${queue === 'equipo' ? ' panel-primary' : ''}`} href={inbox('equipo')} aria-current={queue === 'equipo' ? 'page' : undefined}>En recepción</a>
          <a className={`panel-button${queue === 'recientes' ? ' panel-primary' : ''}`} href={inbox('recientes')} aria-current={queue === 'recientes' ? 'page' : undefined}>Recientes</a>
        </nav>
        {contacts === null ? <p className="panel-op-feedback">No se pudo cargar la bandeja. Actualiza la página.</p> : <>
          {!contacts.length && <p>{queue === 'equipo' ? 'No hay conversaciones en recepción.' : 'No hay contactos recientes.'}</p>}
          <ul className="panel-op-list">{contacts.slice(0, queueSize).map(contact => <li className="panel-op-row" key={contact.phone}>
            <div><strong>{patientLabel(contact)}</strong><small>•••• {contact.phone.slice(-4)} · {contact.chat_mode === 'WAITING_HUMAN' ? 'Recepción' : 'Benson'}</small>
              {contact.last_inbound_at && <small>{panelDayTime.format(new Date(contact.last_inbound_at))}</small>}</div>
            <form action={openInboxContact}>
              <ContactFields phone={contact.phone} queue={queue} />
              <button className="panel-button" type="submit" aria-label={`Abrir conversación con ${patientLabel(contact)}`}>Abrir</button>
            </form>
          </li>)}</ul>
          {pages(queue, 'pagina', page, contacts.length > queueSize)}
        </>}
      </section>
      {isWhatsAppPhone(phone) ? <Conversation phone={phone} queue={queue} historyPage={pageNumber(search.historial)} />
        : <section className="panel-card panel-op"><h2>Historial</h2><p>Elige una conversación para revisar sus mensajes.</p></section>}
    </div>
  </div>;
}
