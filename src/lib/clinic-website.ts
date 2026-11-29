import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  defaultClinicWebsiteSettings, validClinicWebsiteRevision, validateClinicWebsiteSettings, type ClinicWebsiteSettings,
} from '@/lib/clinic-website-model';

type ClinicWebsiteState = { settings: ClinicWebsiteSettings; revision: string | null; available: boolean };
type WebsiteSave = { status: 'saved'; revision: string } | { status: 'stale' | 'invalid' | 'unavailable'; message: string };

const unavailable = { status: 'unavailable', message: 'No se pudo guardar la página. Confirma que la instalación tenga habilitado el editor.' } as const;
const stale = { status: 'stale', message: 'Alguien actualizó la página mientras la editabas. Recarga el editor para ver los cambios guardados.' } as const;

export async function loadClinicWebsite(): Promise<ClinicWebsiteState> {
  const defaults = defaultClinicWebsiteSettings();
  try {
    const { supabaseAdmin } = await import('@/lib/supabase');
    const { data, error } = await supabaseAdmin.from('clinic_website_settings').select('settings,revision').eq('id', 1).maybeSingle();
    if (!error) {
      if (!data) return { settings: defaults, revision: null, available: true };
      if (validClinicWebsiteRevision(data.revision)) {
        const validated = validateClinicWebsiteSettings(data.settings);
        return { settings: 'settings' in validated ? validated.settings : defaults, revision: data.revision, available: true };
      }
    }
  } catch {
    // The public clinic page also works when the installation has no editor configured.
  }
  return { settings: defaults, revision: null, available: false };
}

export async function saveClinicWebsite(input: unknown, expectedRevision: string | null): Promise<WebsiteSave> {
  if (expectedRevision !== null && !validClinicWebsiteRevision(expectedRevision)) {
    return { status: 'invalid', message: 'Recarga el editor para recuperar la versión guardada.' };
  }
  const validated = validateClinicWebsiteSettings(input);
  if ('message' in validated) return { status: 'invalid', message: validated.message };
  const revision = randomUUID();

  try {
    const { supabaseAdmin } = await import('@/lib/supabase');
    const table = supabaseAdmin.from('clinic_website_settings');
    const values = { settings: validated.settings, revision, updated_at: new Date().toISOString() };
    const { data, error } = expectedRevision === null
      ? await table.insert({ id: 1, ...values }).select('revision').single()
      : await table.update(values).eq('id', 1).eq('revision', expectedRevision).select('revision').maybeSingle();
    if (expectedRevision === null && error?.code === '23505') return stale;
    if (error) return unavailable;
    if (!data) return stale;
    if (data.revision !== revision) return unavailable;
    return { status: 'saved', revision };
  } catch {
    return unavailable;
  }
}
