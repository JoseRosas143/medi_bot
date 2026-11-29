import type { ReactNode } from 'react';
import { CLINIC_TIMEZONE, nextDate } from '@/lib/clinic-time';
import type { PanelAppointment, PanelData, PanelReminderStatus } from '@/lib/panel/data';
import { signOutOfPanel } from './auth/actions';
import { Icon, type IconName } from './panel-icons';
import { demoPanelViews, panelHref, panelViews, type PanelView } from './panel-navigation';

const navigation = {
  resumen: { label: 'Resumen', icon: 'home', description: 'Organiza las citas y el seguimiento de recepción en un solo lugar.' },
  agenda: { label: 'Agenda', icon: 'calendar', description: 'Consulta las citas de Google Calendar y sus confirmaciones por WhatsApp.' },
  'lista-de-espera': { label: 'Lista de espera', icon: 'users', description: 'Solicitudes activas de pacientes que quieren adelantar su cita.' },
  pendientes: { label: 'Pendientes', icon: 'tasks', description: 'Revisa las tareas abiertas de recepción y sus recordatorios.' },
  pacientes: { label: 'Pacientes', icon: 'user', description: 'Consulta los datos de contacto, las visitas y el saldo de cada paciente.' },
  bandeja: { label: 'Bandeja de WhatsApp', icon: 'chat', description: 'Atiende conversaciones y devuélvelas al asistente cuando termines.' },
  configuracion: { label: 'Configuración', icon: 'settings', description: 'Administra los horarios, servicios y respuestas de la clínica.' },
  'sitio-web': { label: 'Sitio web', icon: 'external', description: 'Elige un tema y publica las secciones de la página de tu clínica.' },
} satisfies Record<PanelView, { label: string; icon: IconName; description: string }>;

const appointmentStatuses = {
  scheduled: { label: 'Por confirmar', tone: 'amber', icon: 'clock' },
  confirmed: { label: 'Confirmada', tone: 'green', icon: 'check' },
  arrived: { label: 'Asistió', tone: 'blue', icon: 'check' },
  no_show: { label: 'No asistió', tone: 'slate', icon: 'alert' },
} satisfies Record<PanelAppointment['status'], { label: string; tone: string; icon: IconName }>;

const reminderLabels: Record<PanelReminderStatus, string> = {
  sending: 'Enviando',
  accepted: 'Aceptado por WhatsApp',
  delivered: 'Entregado',
  failed: 'Entrega fallida',
  rejected: 'Rechazado por WhatsApp',
  uncertain: 'Sin confirmación de envío',
};

const dayFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('es-MX', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CLINIC_TIMEZONE,
});
const detailFormat = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  hourCycle: 'h23', timeZone: CLINIC_TIMEZONE,
});

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es-MX');
}

function Chip({ children, tone, icon }: { children: ReactNode; tone: string; icon?: IconName }) {
  return <span className={`panel-chip tone-${tone}`}>{icon && <Icon name={icon} />}{children}</span>;
}

function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={`panel-notice${error ? ' panel-notice-error' : ''}`}>
    {error && <Icon name="alert" />}{children}
  </p>;
}

function DateControls({ base, view, date, today }: { base: string; view: PanelView; date: string; today: string }) {
  return <nav className="panel-date-controls" aria-label="Cambiar fecha">
    {date > '1900-01-01' && <a className="panel-button panel-icon-button" href={panelHref(base, view, nextDate(date, -1))}
      aria-label="Día anterior"><Icon name="left" /></a>}
    <a className="panel-button panel-today" href={panelHref(base, view, today)}>Hoy</a>
    {date < '9998-12-31' && <a className="panel-button panel-icon-button" href={panelHref(base, view, nextDate(date))}
      aria-label="Día siguiente"><Icon name="right" /></a>}
    <details className="panel-date-picker">
      <summary className="panel-button panel-icon-button" aria-label="Elegir fecha" title="Elegir fecha"><Icon name="calendar" /></summary>
      <form method="get" action={base}>
        {view !== 'resumen' && <input type="hidden" name="vista" value={view} />}
        <label htmlFor="panel-date">Fecha de la agenda</label>
        <input type="date" name="fecha" id="panel-date" defaultValue={date} min="1900-01-01" max="9998-12-31" required />
        <button className="panel-button panel-primary" type="submit">Ver fecha</button>
      </form>
    </details>
  </nav>;
}

function Agenda({ data, date, today, expanded, href, manage }: {
  data: PanelData; date: string; today: string; expanded: boolean; href: string; manage?: boolean;
}) {
  const appointments = data.appointments.data;
  const dateLabel = dayFormat.format(new Date(`${date}T12:00:00Z`));
  return <section className="panel-card panel-agenda" aria-labelledby="panel-agenda-title">
    <header className="panel-card-header">
      <div><h2 id="panel-agenda-title">Agenda del día</h2><p>{date === today ? `Hoy, ${dateLabel}` : dateLabel}</p></div>
      {!expanded && appointments && appointments.length > 4 && <a href={href}>Ver agenda</a>}
    </header>
    <div className="panel-card-content">
      {appointments === null ? <Notice error>No se pudo cargar la agenda. Intenta recargar la página.</Notice>
        : appointments.length === 0 ? <Notice>No hay citas para esta fecha.</Notice>
        : <div className="panel-table-wrap">
          <table className="panel-table">
            <thead><tr><th scope="col">Hora</th><th scope="col">Paciente</th><th scope="col">Estado</th>
              {expanded && <th scope="col">Recordatorio</th>}
            </tr></thead>
            <tbody>{(expanded ? appointments : appointments.slice(0, 4)).map(appointment => {
              const status = appointmentStatuses[appointment.status];
              const reminders = data.reminders.data;
              const reminder = reminders && Object.hasOwn(reminders, appointment.id) ? reminders[appointment.id] : undefined;
              return <tr key={appointment.id}>
                <td className="panel-time"><time dateTime={appointment.startAt}>{timeFormat.format(new Date(appointment.startAt))}</time></td>
                <td><div className="panel-person">
                  <span className="panel-avatar" aria-hidden="true">{initials(appointment.patientName)}</span>
                  <div><strong>{manage ? <a className="panel-record-link" href={`${href}&cita=${encodeURIComponent(appointment.id)}#gestionar-cita`}>{appointment.patientName}</a>
                    : appointment.patientName}</strong>{appointment.service && <small>{appointment.service}</small>}</div>
                </div></td>
                <td><Chip tone={status.tone} icon={status.icon}>{status.label}</Chip></td>
                {expanded && <td className="panel-reminder">{reminder ? reminderLabels[reminder]
                  : data.reminders.error ? 'Estado no disponible' : 'Sin registro'}</td>}
              </tr>;
            })}</tbody>
          </table>
        </div>}
    </div>
  </section>;
}

function ListNavigation({ pagination, total, count }: { pagination: ListPagination; total: number | null; count: number }) {
  const { page, size, pageHref } = pagination;
  if (page === 1 && (total === null || total <= size)) return null;
  const offset = (page - 1) * size;
  return <nav className="panel-list-navigation" aria-label="Páginas de resultados">
    {total !== null && <p className="panel-row-count">{count ? `${offset + 1}–${offset + count} de ${total}` : `${total} resultados`}</p>}
    <div>
      {page > 1 && <a className="panel-button" href={pageHref(count ? page - 1 : 1)}>{count ? 'Anterior' : 'Primera página'}</a>}
      {total !== null && offset + count < total && count > 0 && <a className="panel-button" href={pageHref(page + 1)}>Siguiente</a>}
    </div>
  </nav>;
}

type ListPagination = { page: number; size: number; pageHref: (page: number) => string };

function Waitlist({ result, href, pagination, manage }: { result: PanelData['waitlist']; href: string; pagination?: ListPagination; manage?: boolean }) {
  const rows = result.data?.items ?? [];
  return <section className="panel-card" aria-labelledby="panel-waitlist-title">
    <header className="panel-card-header">
      <div><h2 id="panel-waitlist-title">Lista de espera</h2><p>Pacientes que solicitaron adelantar su cita.</p></div>
      {!pagination && rows.length > 2 && <a href={href}>Ver lista</a>}
    </header>
    <div className="panel-card-content">
      {result.error ? <Notice error>No se pudo cargar la lista de espera.</Notice>
        : rows.length === 0 ? <Notice>{result.data.total ? 'No hay solicitudes en esta página.' : 'No hay solicitudes activas.'}</Notice>
        : <ul className="panel-rows">{(pagination ? rows : rows.slice(0, 2)).map(entry => <li key={entry.id}>
          <div className="panel-person">
            <span className="panel-avatar" aria-hidden="true">{initials(entry.patientName)}</span>
            <div><strong>{manage ? <a className="panel-record-link" href={`${pagination?.pageHref(pagination.page) ?? href}&solicitud=${encodeURIComponent(entry.id)}#gestionar-espera`}>{entry.patientName}</a>
              : entry.patientName}</strong><small>Cita actual · {detailFormat.format(new Date(entry.originalStart))}</small></div>
          </div>
          <Chip tone="blue">{entry.status === 'offered' ? 'Oferta activa' : 'En espera'}</Chip>
        </li>)}</ul>}
      {pagination && <ListNavigation pagination={pagination} total={result.data?.total ?? null} count={rows.length} />}
    </div>
  </section>;
}

function Tasks({ result, href, pagination }: { result: PanelData['tasks']; href: string; pagination?: ListPagination }) {
  const rows = result.data?.items ?? [];
  return <section className="panel-card" aria-labelledby="panel-tasks-title">
    <header className="panel-card-header">
      <div><h2 id="panel-tasks-title">Pendientes</h2><p>Seguimiento y gestiones de recepción.</p></div>
      {!pagination && rows.length > 2 && <a href={href}>Ver pendientes</a>}
    </header>
    <div className="panel-card-content">
      {result.error ? <Notice error>No se pudieron cargar los pendientes.</Notice>
        : rows.length === 0 ? <Notice>{result.data.total ? 'No hay pendientes en esta página.' : 'No hay pendientes abiertos.'}</Notice>
        : <ul className="panel-rows">{(pagination ? rows : rows.slice(0, 2)).map(task => <li key={task.id}>
          <div className="panel-person">
            <span className="panel-avatar panel-task-icon"><Icon name="tasks" /></span>
            <div><strong>{task.title}</strong><small>#{task.id}{task.reminderAt
              && ` · Aviso ${detailFormat.format(new Date(task.reminderAt))}`}</small></div>
          </div>
          <Chip tone="orange">Pendiente</Chip>
        </li>)}</ul>}
      {pagination && <ListNavigation pagination={pagination} total={result.data?.total ?? null} count={rows.length} />}
    </div>
  </section>;
}

export type PanelOperations = ReactNode | ((pagination: ReactNode) => ReactNode);

type DashboardProps = {
  data: PanelData;
  date: string;
  today: string;
  view: PanelView;
  listPage: number;
  listPageSize?: number;
  demo?: boolean;
  operations?: PanelOperations;
  modules?: { publicPage: boolean; receptionPanel: boolean };
};

export function Dashboard({ data, date, today, view, listPage, listPageSize = 12, demo = false, operations, modules }: DashboardProps) {
  const base = demo ? '/panel/demo' : '/panel';
  const identity = data.identity.data;
  const clinic = identity?.clinic ?? (demo ? 'Clínica dental' : process.env.CLINIC_NAME || 'J R Dental');
  const bot = identity?.bot ?? 'Benson';
  const current = navigation[view];
  const href = (target: PanelView, page = 1) => panelHref(base, target, date === today ? undefined : date, page);
  const views = demo ? demoPanelViews : panelViews.filter(item => item === 'sitio-web' ? modules?.publicPage : modules?.receptionPanel);
  const home = demo || modules?.receptionPanel ? 'resumen' : 'sitio-web';
  const pagination = { page: listPage, size: listPageSize, pageHref: (page: number) => href(view, page) };
  const metrics = [
    { label: 'Citas del día', number: data.appointments.data?.length, icon: 'calendar', tone: 'blue', view: 'agenda' },
    { label: 'Confirmadas', number: data.appointments.data?.filter(appointment => appointment.status === 'confirmed').length,
      icon: 'check', tone: 'green', view: 'agenda' },
    { label: 'Lista de espera', number: data.waitlist.data?.total, icon: 'users', tone: 'violet', view: 'lista-de-espera' },
    { label: 'Pendientes abiertos', number: data.tasks.data?.total, icon: 'list', tone: 'orange', view: 'pendientes' },
  ] satisfies { label: string; number: number | undefined; icon: IconName; tone: string; view: PanelView }[];

  return <div className="panel-shell">
    <a className="panel-skip" href="#panel-main">Ir al contenido</a>
    <aside className="panel-sidebar">
      <a className="panel-brand" href={href(home)}>
        <span className="panel-logo"><Icon name="logo" /></span>
        <span><strong>{bot}</strong><small>Panel de clínica</small></span>
      </a>
      <nav className="panel-nav" aria-label="Secciones">
        {views.map(key => <a key={key} href={href(key)} aria-current={view === key ? 'page' : undefined}>
          <Icon name={navigation[key].icon} />{navigation[key].label}
        </a>)}
        {(demo || modules?.publicPage) && <a href={demo ? '/clinica/demo' : '/clinica'}><Icon name="external" />Página de la clínica</a>}
      </nav>
      <div className="panel-sidebar-footer">
        <div className="panel-profile">
          <span className="panel-avatar"><Icon name="user" /></span><div><strong>{home === 'sitio-web' ? 'Equipo de la clínica' : 'Recepción'}</strong><small>{clinic}</small></div>
        </div>
        {demo ? <a className="panel-logout" href="/panel"><Icon name="logout" />Ir al acceso</a>
          : <form action={signOutOfPanel}><button className="panel-logout" type="submit"><Icon name="logout" />Cerrar sesión</button></form>}
      </div>
    </aside>
    <div className="panel-workspace">
      <header className="panel-topbar"><strong>{clinic}</strong><span>{demo ? 'Demostración · Datos ficticios' : home === 'sitio-web' ? 'Equipo de la clínica' : 'Acceso de recepción'}</span></header>
      <main className="panel-main" id="panel-main" tabIndex={-1}>
        <div className="panel-page-heading">
          <div><h1>{current.label}</h1><p>{current.description}</p></div>
          {(view === 'resumen' || view === 'agenda') && <DateControls base={base} {...{ view, date, today }} />}
        </div>
        {view === 'resumen' && <div className="panel-metrics" aria-label="Indicadores">
          {metrics.map(metric => <a key={metric.label} className="panel-metric" href={href(metric.view)}>
            <span className={`panel-metric-icon tone-${metric.tone}`}><Icon name={metric.icon} /></span>
            <span><span className="panel-metric-label">{metric.label}</span>
              <strong>{metric.number ?? <span aria-label="Datos no disponibles">—</span>}</strong></span>
          </a>)}
        </div>}
        <div className={view === 'resumen' ? 'panel-columns' : 'panel-single'}>
          {(view === 'resumen' || view === 'agenda') && <Agenda data={data} date={date} today={today}
            expanded={view === 'agenda'} href={href('agenda')} manage={!demo && view === 'agenda'} />}
          {view === 'resumen' && <div className="panel-secondary">
            <Waitlist result={data.waitlist} href={href('lista-de-espera')} />
            <Tasks result={data.tasks} href={href('pendientes')} />
          </div>}
          {view === 'lista-de-espera' && <Waitlist result={data.waitlist} pagination={pagination} href={href(view)} manage={!demo} />}
          {view === 'pendientes' && typeof operations !== 'function' && <Tasks result={data.tasks} pagination={pagination} href={href(view)} />}
          {typeof operations === 'function' ? operations(<ListNavigation pagination={pagination}
            total={data.tasks.data?.total ?? null} count={data.tasks.data?.items.length ?? 0} />) : operations}
        </div>
      </main>
    </div>
  </div>;
}
