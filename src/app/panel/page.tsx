import { getPanelAccess } from '@/lib/panel-access';
import { getClinicModules } from '@/lib/clinic-module-access';
import { signInToPanel } from './auth/actions';
import { Dashboard, type PanelOperations } from './dashboard';
import { Icon } from './panel-icons';
import { demoPanelViews, panelSelection, type PanelSearch, type PanelView } from './panel-navigation';
import type { PanelData } from '@/lib/panel/data';

export const dynamic = 'force-dynamic';

async function renderOperations(view: PanelView, date: string, listPage: number, search: PanelSearch, data: PanelData): Promise<PanelOperations> {
  const feedback = typeof search.operacion === 'string' ? search.operacion : undefined;
  switch (view) {
    case 'agenda': {
      const { AppointmentOperations } = await import('./operations/appointments');
      return <AppointmentOperations date={date} search={search} appointments={data.appointments.data ?? []} />;
    }
    case 'lista-de-espera': {
      const { WaitlistOperations } = await import('./operations/waitlist');
      return <WaitlistOperations search={search} entries={data.waitlist.data?.items ?? []} />;
    }
    case 'pendientes': {
      const { TasksOperations } = await import('./operations/tasks');
      return pagination => <TasksOperations date={date} taskPage={listPage} data={data.tasks} feedback={feedback}>{pagination}</TasksOperations>;
    }
    case 'pacientes': {
      const { PatientsOperations } = await import('./operations/patients');
      return <PatientsOperations search={search} />;
    }
    case 'bandeja': {
      const [{ InboxOperations }, { InboxRefresh }] = await Promise.all([import('./operations/inbox'), import('./operations/inbox-refresh')]);
      return <><InboxRefresh /><InboxOperations search={search} /></>;
    }
    case 'configuracion': {
      const { SettingsOperations } = await import('./operations/settings');
      return <SettingsOperations date={date} feedback={feedback} query={search} />;
    }
    case 'sitio-web': {
      const { WebsiteOperations } = await import('./operations/website');
      return <WebsiteOperations />;
    }
    default: return null;
  }
}

export default async function PanelPage({ searchParams }: { searchParams: Promise<PanelSearch> }) {
  const [modules, search] = await Promise.all([getClinicModules(), searchParams]);
  const website = modules.publicPage && (!modules.receptionPanel || search.vista === 'sitio-web');
  const access = await getPanelAccess(website ? 'publicPage' : 'receptionPanel');
  if (access.status === 'authenticated') {
    const view = website ? 'sitio-web' : search.vista === 'sitio-web' ? 'resumen' : search.vista;
    const selection = panelSelection({ ...search, vista: view });
    const { loadPanelData, panelListPageSize } = await import('@/lib/panel/data');
    const dataView = demoPanelViews.find(view => view === selection.view) ?? 'identidad';
    const data = await loadPanelData(selection.date, {
      view: dataView,
      waitlistPage: selection.view === 'lista-de-espera' ? selection.listPage : 1,
      tasksPage: selection.view === 'pendientes' ? selection.listPage : 1,
    });
    const operations = await renderOperations(selection.view, selection.date, selection.listPage, search, data);
    return <Dashboard {...selection} listPageSize={panelListPageSize} data={data} operations={operations} modules={modules} />;
  }

  return <main className="panel-login">
    <section className="panel-login-card" aria-labelledby="panel-login-title">
      <div className="panel-brand">
        <span className="panel-logo"><Icon name="logo" /></span>
        <span><strong>Benson</strong><small>Panel de clínica</small></span>
      </div>
      <h1 id="panel-login-title">{website ? 'Acceso al sitio web' : 'Acceso de recepción'}</h1>
      {access.status === 'unavailable' ? <p role="status" className="panel-notice panel-notice-error">
        El acceso al panel no está disponible en este momento.
      </p> : <>
        <p>Ingresa con tu cuenta del equipo de la clínica.</p>
        <form action={signInToPanel} className="panel-login-form">
          {website && <input type="hidden" name="destino" value="sitio-web" />}
          {search.acceso === 'invalido' && <p role="alert" className="panel-notice panel-notice-error">
            No pudimos iniciar sesión. Revisa tus datos o consulta al administrador de la clínica.
          </p>}
          <label htmlFor="panel-email">Correo electrónico</label>
          <input id="panel-email" type="email" name="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="panel-password">Contraseña</label>
          <input id="panel-password" type="password" name="password" autoComplete="current-password" required />
          <button className="panel-button panel-primary" type="submit">Iniciar sesión</button>
        </form>
      </>}
      <a className="panel-demo-link" href="/panel/demo">Ver demostración</a>
    </section>
  </main>;
}
