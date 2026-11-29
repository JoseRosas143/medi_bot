import { supabaseAdmin as db } from '@/lib/supabase';

export type ClinicMode = 'bot' | 'bot_page' | 'complete';

export type ClinicInstallation = {
  mode: ClinicMode;
  revision: number;
  changedAt: string | null;
};

export function isClinicMode(value: unknown): value is ClinicMode {
  return value === 'bot' || value === 'bot_page' || value === 'complete';
}

export function clinicModules(mode: ClinicMode) {
  return { publicPage: mode === 'bot_page' || mode === 'complete', receptionPanel: mode === 'complete' };
}

function installationFromRow(row: unknown): ClinicInstallation {
  if (typeof row !== 'object' || row === null || !('mode' in row) || !isClinicMode(row.mode) ||
      !('revision' in row) || typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
      !('changed_at' in row) || (row.changed_at !== null && typeof row.changed_at !== 'string')) {
    throw new Error('La configuración de módulos de la clínica es inválida.');
  }
  return { mode: row.mode, revision: row.revision, changedAt: row.changed_at };
}

export async function readClinicInstallation(): Promise<ClinicInstallation> {
  const { data } = await db.from('clinic_installation').select('mode,revision,changed_at').eq('id', 1).single().throwOnError();
  return installationFromRow(data);
}

export async function getClinicMode(): Promise<ClinicMode> {
  return (await readClinicInstallation()).mode;
}

export async function changeClinicMode({ mode, expectedRevision, actorId }: {
  mode: ClinicMode;
  expectedRevision: number;
  actorId: string;
}): Promise<ClinicInstallation | null> {
  const { data } = await db.rpc('set_clinic_installation_mode', {
    requested_mode: mode,
    expected_revision: expectedRevision,
    operator_id: actorId,
  }).throwOnError();
  if (!Array.isArray(data)) throw new Error('La clínica no devolvió el resultado del cambio de módulos.');
  return data.length ? installationFromRow(data[0]) : null;
}
