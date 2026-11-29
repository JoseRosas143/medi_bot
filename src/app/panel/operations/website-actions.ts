'use server';

import { saveClinicWebsite } from '@/lib/clinic-website';
import { getPanelAccess } from '@/lib/panel-access';

type WebsiteSaveState =
  | { status: 'ready'; revision: string | null }
  | { status: 'saved'; revision: string }
  | { status: 'stale' | 'invalid' | 'unavailable'; revision: string | null; message: string };

export async function publishClinicWebsite(previous: WebsiteSaveState, form: FormData): Promise<WebsiteSaveState> {
  if ((await getPanelAccess('publicPage')).status !== 'authenticated') {
    return {
      status: 'unavailable', revision: previous.revision,
      message: 'No se pudo verificar tu acceso al editor. Abre el panel e inicia sesión de nuevo.',
    };
  }

  const source = form.get('website');
  if (typeof source !== 'string' || !source || source.length > 128_000) {
    return { status: 'invalid', revision: previous.revision, message: 'Revisa los campos del sitio e intenta nuevamente.' };
  }
  let draft: unknown;
  try {
    draft = JSON.parse(source);
  } catch {
    return { status: 'invalid', revision: previous.revision, message: 'No se pudo leer el borrador. Revisa los campos del sitio.' };
  }

  try {
    const result = await saveClinicWebsite(draft, previous.revision);
    if (result.status === 'saved') return result;
    return { ...result, revision: previous.revision };
  } catch {
    return {
      status: 'unavailable', revision: previous.revision,
      message: 'No se pudo confirmar la publicación. Revisa el sitio antes de volver a publicar.',
    };
  }
}
