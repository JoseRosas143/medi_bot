import { loadClinicWebsite } from '@/lib/clinic-website';
import { getPanelAccess } from '@/lib/panel-access';
import { OperationCard } from './shared';
import { WebsiteEditor } from './website-editor';

export async function WebsiteOperations() {
  const access = await getPanelAccess('publicPage');
  if (access.status !== 'authenticated') return <OperationCard title="Editor del sitio público">
    <p className="panel-notice panel-notice-error" role="alert">El editor requiere una sesión de personal y una página pública activa.</p>
    <a className="panel-button" href="/panel?vista=sitio-web">Volver a verificar acceso</a>
  </OperationCard>;

  const configuration = await loadClinicWebsite().catch(() => null);
  if (!configuration?.available) return <OperationCard title="Editor del sitio público">
    <p className="panel-notice panel-notice-error" role="alert">No se pudo cargar la configuración del sitio. Actualiza la página. Si el problema continúa, consulta al administrador.</p>
  </OperationCard>;

  return <OperationCard title="Editor del sitio público" description="Personaliza la presentación, las secciones y los enlaces. Los cambios aparecen al publicarlos.">
    <div className="panel-op-inline">
      <a className="panel-button" href="/clinica" target="_blank" rel="noreferrer">Abrir sitio público</a>
    </div>
    <WebsiteEditor key={configuration.revision ?? 'initial'} settings={configuration.settings} revision={configuration.revision} />
  </OperationCard>;
}
