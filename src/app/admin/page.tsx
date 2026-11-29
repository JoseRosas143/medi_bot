import { clinicModules, type ClinicMode } from '@/lib/clinic-modules';
import { getOperatorAccess } from '@/lib/operator-access';
import { readOperatorInstallation } from '@/lib/operator-installations';
import { Icon } from '../panel/panel-icons';
import { saveOperatorMode, signInToOperatorConsole, signOutOfOperatorConsole } from './actions';
import { operatorClinics, operatorUrl } from './navigation';

export const dynamic = 'force-dynamic';

const modeOptions: { mode: ClinicMode; label: string; description: string }[] = [
  { mode: 'bot', label: 'Solo Bot', description: 'Atención y gestión de citas por WhatsApp.' },
  { mode: 'bot_page', label: 'Bot + Página', description: 'WhatsApp y reservas desde la página pública de la clínica.' },
  { mode: 'complete', label: 'Completo', description: 'WhatsApp, página pública y panel privado de recepción.' },
];

const feedback = {
  guardado: 'Modo guardado.',
  'sin-cambios': 'Ese modo ya está activo.',
  desactualizado: 'El modo cambió desde que abriste la página. Revisa el modo actual antes de guardar.',
  'no-guardado': 'No pudimos confirmar el cambio. Revisa el modo actual antes de intentarlo de nuevo.',
  invalido: 'Selecciona uno de los modos disponibles.',
  instalacion: 'La clínica elegida ya no está disponible en este panel.',
} as const;

type OperatorSearch = { acceso?: string | string[]; clinica?: string | string[]; estado?: string | string[] };

function Brand() {
  return <div className="panel-brand">
    <span className="panel-logo"><Icon name="logo" /></span>
    <span><strong>Benson</strong><small>Administración interna</small></span>
  </div>;
}

function OperatorLogin({ unavailable, invalid }: { unavailable: boolean; invalid: boolean }) {
  return <main className="panel-login">
    <section className="panel-login-card" aria-labelledby="operator-login-title">
      <Brand />
      <h1 id="operator-login-title">Acceso del operador</h1>
      {unavailable ? <p role="status" className="panel-notice panel-notice-error">El acceso no está disponible en este momento.</p> : <>
        <p>Ingresa con tu cuenta de administración de Benson.</p>
        <form action={signInToOperatorConsole} className="panel-login-form">
          {invalid && <p role="alert" className="panel-notice panel-notice-error">No pudimos iniciar sesión. Revisa tus datos y el permiso de operador.</p>}
          <label htmlFor="operator-email">Correo electrónico</label>
          <input id="operator-email" type="email" name="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="operator-password">Contraseña</label>
          <input id="operator-password" type="password" name="password" autoComplete="current-password" maxLength={1024} required />
          <button className="panel-button panel-primary" type="submit">Iniciar sesión</button>
        </form>
      </>}
    </section>
  </main>;
}

function ModeStatus({ mode }: { mode: ClinicMode }) {
  const modules = clinicModules(mode);
  return <ul className="operator-module-list" aria-label="Módulos activos">
    <li><Icon name="chat" /><span>Bot de WhatsApp</span><strong>Activo</strong></li>
    <li><Icon name="calendar" /><span>Página de reservas</span><strong data-inactive={!modules.publicPage}>{modules.publicPage ? 'Activa' : 'Inactiva'}</strong></li>
    <li><Icon name="users" /><span>Panel de recepción</span><strong data-inactive={!modules.receptionPanel}>{modules.receptionPanel ? 'Activo' : 'Inactivo'}</strong></li>
  </ul>;
}

function ModeForm({ installationId, mode, revision, changedAt }: { installationId: string; mode: ClinicMode; revision: number; changedAt: string | null }) {
  const current = modeOptions.find(option => option.mode === mode);
  const date = changedAt ? new Date(changedAt) : null;
  return <>
    <div className="panel-card operator-current-mode">
      <div className="panel-card-header">
        <div><p>Modo activo</p><h2>{current?.label}</h2></div>
        {date && Number.isFinite(date.getTime()) && <div className="operator-date">
          Último cambio
          <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(date)}</time>
        </div>}
      </div>
      <ModeStatus mode={mode} />
    </div>
    <form key={`${installationId}:${revision}`} action={saveOperatorMode.bind(null, installationId, revision)} className="panel-card operator-mode-form">
      <fieldset aria-describedby="operator-change-effect">
        <legend>Cambiar modo</legend>
        <div className="operator-mode-options">
          {modeOptions.map(option => <label className="operator-mode-option" key={option.mode}>
            <input type="radio" name="mode" value={option.mode} defaultChecked={option.mode === mode} required />
            <span><strong>{option.label}</strong><small>{option.description}</small></span>
          </label>)}
        </div>
      </fieldset>
      <div className="operator-save">
        <p id="operator-change-effect">El cambio se aplica al guardar y conserva las citas y el historial.</p>
        <button className="panel-button panel-primary" type="submit">Guardar modo</button>
      </div>
    </form>
  </>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<OperatorSearch> }) {
  const [access, search] = await Promise.all([getOperatorAccess(), searchParams]);
  if (access.status !== 'authenticated') return <OperatorLogin unavailable={access.status === 'unavailable'} invalid={search.acceso === 'invalido'} />;

  const installations = operatorClinics();
  const selectedId = search.clinica ?? installations?.[0]?.id;
  const selected = installations?.find(clinic => clinic.id === selectedId);
  const state = selected ? await readOperatorInstallation(selected.id).catch(() => null) : null;
  const status = typeof search.estado === 'string' && Object.hasOwn(feedback, search.estado)
    ? search.estado as keyof typeof feedback : null;
  const success = status === 'guardado' || status === 'sin-cambios';

  return <div className="panel-shell operator-shell">
    <a className="panel-skip" href="#operator-main">Ir al contenido</a>
    <aside className="panel-sidebar operator-sidebar" aria-label="Administración de instalaciones">
      <Brand />
      <nav className="panel-nav operator-clinics" aria-label="Clínicas">
        <h2>Clínicas</h2>
        {installations?.map(clinic => <a key={clinic.id} href={operatorUrl(clinic.id)} aria-current={clinic.id === selected?.id ? 'page' : undefined}>
          <Icon name="home" /><span>{clinic.name}</span>
        </a>)}
      </nav>
      <div className="panel-sidebar-footer operator-profile">
        <div className="panel-profile"><Icon name="user" /><span>{access.email}</span></div>
        <form action={signOutOfOperatorConsole}>
          <button className="panel-logout" type="submit"><Icon name="logout" />Cerrar sesión</button>
        </form>
      </div>
    </aside>
    <main id="operator-main" className="panel-main operator-main">
      <header className="panel-page-heading">
        <div><h1>{selected?.name ?? 'Activación por clínica'}</h1><p>Configuración de módulos</p></div>
      </header>
      <div className="operator-content">
        {status && <p className={`panel-notice ${success ? 'operator-notice-success' : 'panel-notice-error'}`} role={success ? 'status' : 'alert'}>{feedback[status]}</p>}
        {selected && state ? <ModeForm installationId={selected.id} {...state} /> : <div className="panel-card">
          <p role="alert" className="panel-notice panel-notice-error">{!installations
            ? 'No pudimos cargar la lista de clínicas. Revisa la configuración del panel de administración.' : selected
            ? 'No pudimos consultar el modo de esta clínica. Verifica la conexión y que se haya aplicado la migración.'
            : 'Elige una clínica de la lista para gestionar sus módulos.'}</p>
        </div>}
      </div>
    </main>
  </div>;
}
