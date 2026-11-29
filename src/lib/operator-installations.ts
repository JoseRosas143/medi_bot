import 'server-only';
import { changeClinicMode, isClinicMode, readClinicInstallation } from '@/lib/clinic-modules';

type Installation = { id: string; name: string };
type ManagedInstallation = Installation & { endpoint: string; token: string };
type InstallationState = Awaited<ReturnType<typeof readClinicInstallation>>;
type ModeChange = Parameters<typeof changeClinicMode>[0];

const installationPath = '/api/admin/installation-mode';
const installationId = /^[a-z0-9][a-z0-9-]{0,47}$/;
const actorId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const managementToken = /^[a-f0-9]{64}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function validRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647;
}

export function validInstallationToken(value: unknown): value is string {
  return typeof value === 'string' && managementToken.test(value);
}

export function parseInstallationModeChange(value: unknown): ModeChange | null {
  const input = record(value);
  if (!input || !isClinicMode(input.mode) || !validRevision(input.expectedRevision)
    || typeof input.actorId !== 'string' || !actorId.test(input.actorId)) return null;
  return { mode: input.mode, expectedRevision: input.expectedRevision, actorId: input.actorId };
}

function managedInstallations(): ManagedInstallation[] {
  const config = process.env.BENSON_MANAGED_INSTALLATIONS?.trim();
  if (!config) return [];
  const entries: unknown = JSON.parse(config);
  if (!Array.isArray(entries)) throw new Error('Invalid Benson installation registry.');
  const ids = new Set(['local']);
  const origins = new Set<string>();
  return entries.map(value => {
    const entry = record(value);
    if (!entry || typeof entry.id !== 'string' || !installationId.test(entry.id) || ids.has(entry.id)
      || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 100
      || typeof entry.url !== 'string' || !validInstallationToken(entry.token)) {
      throw new Error('Invalid Benson installation registry entry.');
    }
    const url = new URL(entry.url);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/'
      || url.search || url.hash || origins.has(url.origin)) {
      throw new Error('Invalid Benson installation URL.');
    }
    ids.add(entry.id);
    origins.add(url.origin);
    return { id: entry.id, name: entry.name.trim(), endpoint: new URL(installationPath, url).href, token: entry.token };
  });
}

export function listOperatorInstallations(): Installation[] {
  return [
    { id: 'local', name: process.env.CLINIC_NAME?.trim() || 'Clínica de esta instalación' },
    ...managedInstallations().map(({ id, name }) => ({ id, name })),
  ];
}

async function requestInstallation(id: string, change?: ModeChange): Promise<InstallationState | null> {
  const installation = managedInstallations().find(entry => entry.id === id);
  if (!installation) throw new Error('Unknown Benson installation.');
  const response = await fetch(installation.endpoint, {
    method: change ? 'PUT' : 'GET',
    headers: {
      Authorization: `Bearer ${installation.token}`,
      ...(change ? { 'Content-Type': 'application/json' } : {}),
    },
    body: change ? JSON.stringify(change) : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (change && response.status === 409) return null;
  if (!response.ok) throw new Error('Benson installation is unavailable.');
  const state = record(await response.json());
  if (!state || !isClinicMode(state.mode) || !validRevision(state.revision)
    || (state.changedAt !== null && (typeof state.changedAt !== 'string' || !Number.isFinite(Date.parse(state.changedAt))))) {
    throw new Error('Invalid response from Benson installation.');
  }
  return { mode: state.mode, revision: state.revision, changedAt: state.changedAt };
}

export async function readOperatorInstallation(id: string): Promise<InstallationState> {
  if (id === 'local') return readClinicInstallation();
  const state = await requestInstallation(id);
  if (!state) throw new Error('Missing Benson installation state.');
  return state;
}

export async function updateOperatorInstallation(id: string, change: ModeChange): Promise<InstallationState | null> {
  return id === 'local' ? changeClinicMode(change) : requestInstallation(id, change);
}
