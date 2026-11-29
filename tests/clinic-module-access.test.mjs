import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const state = { mode: 'bot', calls: [], slot: '' };
const user = {
  app_metadata: { benson_panel: 'staff' }, email_confirmed_at: '2026-01-01T00:00:00Z', email: 'recepcion@example.com',
};
globalThis.moduleAccessMock = {
  database: {
    from(table) {
      assert.equal(table, 'clinic_installation');
      const query = {
        select: () => query,
        eq: () => query,
        single: () => query,
        throwOnError: async () => {
          if (!state.mode) throw new Error('Installation settings unavailable');
          return { data: { mode: state.mode, revision: 0, changed_at: null } };
        },
      };
      return query;
    },
  },
  auth: {
    async getUser() {
      state.calls.push('load user');
      return { data: { user } };
    },
    async signInWithPassword() {
      state.calls.push('sign in');
      return { data: { user, session: { access_token: 'test-token', expires_in: 3600 } } };
    },
    async setSession(tokens) {
      state.calls.push('verify invitation');
      return { data: { user: tokens.access_token === 'staff-token' ? user : { ...user, app_metadata: {} }, session: {} } };
    },
    async updateUser() { state.calls.push('set password'); return { error: null }; },
    async signOut() { state.calls.push('close invitation'); },
  },
  async availability() {
    state.calls.push('calendar');
    return { slots: [{ start: state.slot }] };
  },
};

const stubs = {
  'server-only': 'export {}',
  'next/headers': 'export async function cookies() { return { get: () => ({ value: "test-token" }), set: () => {} }; }',
  'next/navigation': 'export function redirect(url) { throw new Error(url); }',
  '@supabase/supabase-js': 'export function createClient() { return { auth: globalThis.moduleAccessMock.auth }; }',
  '@/lib/supabase': 'export const supabaseAdmin = globalThis.moduleAccessMock.database;',
  '@/lib/calendar': 'export const getAvailableSlots = globalThis.moduleAccessMock.availability;',
  '@/lib/treatment-duration': 'export const DEFAULT_APPOINTMENT_MINUTES = 45; export async function getSchedulableTreatment() { return null; }',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = stubs[specifier];
    if (stub) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(stub)}` };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
process.env.CLINIC_PUBLIC_WHATSAPP = '525500001234';
process.env.CLINIC_WEB_BOOKING_SECRET = 'test-web-booking-secret-for-signed-links';

const { getPanelAccess } = await import('../src/lib/panel-access.ts');
const { clinicDate, clinicInstant, nextDate } = await import('../src/lib/clinic-time.ts');
const { signInToPanel } = await import('../src/app/panel/auth/actions.ts');
const { activatePanelStaff } = await import('../src/app/panel/activar/actions.ts');
const { runOperation } = await import('../src/app/panel/operations/operation-action.ts');
const { prepareClinicBooking, prepareDemoClinicBooking } = await import('../src/app/clinica/booking-actions.ts');

function fields(values) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

test('only Completo admits staff and executes reception actions, including already-signed-in staff', async () => {
  const credentials = fields({ email: user.email, password: 'example' });
  const operation = () => runOperation('pendientes', new FormData(), async () => {
    state.calls.push('change task');
    return 'task-created';
  });
  state.calls.length = 0;
  for (const mode of ['bot', 'bot_page', null]) {
    state.mode = mode;
    assert.deepEqual(await getPanelAccess(), { status: 'unavailable' });
    await assert.rejects(signInToPanel(credentials), /^Error: \/panel$/);
    await assert.rejects(operation(), /^Error: \/panel$/);
  }
  assert.deepEqual(state.calls, []);

  state.mode = 'complete';
  await assert.rejects(signInToPanel(credentials), /^Error: \/panel$/);
  assert.deepEqual(await getPanelAccess(), { status: 'authenticated', email: user.email });
  await assert.rejects(operation(), /operacion=task-created/);
  assert.deepEqual(state.calls, ['sign in', 'load user', 'load user', 'change task']);
});

test('public booking actions require the page module while demo booking stays simulated', async () => {
  const date = nextDate(clinicDate());
  state.slot = clinicInstant(date, '11:00').toISOString();
  const form = fields({ date, slot: state.slot, service: 'valoracion' });
  state.calls.length = 0;
  for (const mode of ['bot', null]) {
    state.mode = mode;
    assert.match((await prepareClinicBooking({}, form)).message, /no está disponible/);
    assert.deepEqual(await prepareDemoClinicBooking({}, form), { slot: state.slot, demo: true });
  }
  assert.deepEqual(state.calls, []);

  for (const mode of ['bot_page', 'complete']) {
    state.mode = mode;
    assert.match((await prepareClinicBooking({}, form)).url, /^https:\/\/wa\.me\/525500001234\?text=Reservar%20web%20/);
  }
  assert.deepEqual(state.calls, ['calendar', 'calendar']);
});

test('Bot + Página admits staff into the site editor without granting reception access', async () => {
  const credentials = fields({ email: user.email, password: 'example', destino: 'sitio-web' });
  state.calls.length = 0;
  state.mode = 'bot';
  assert.deepEqual(await getPanelAccess('publicPage'), { status: 'unavailable' });
  await assert.rejects(signInToPanel(credentials), /^Error: \/panel$/);
  assert.deepEqual(state.calls, []);

  state.mode = 'bot_page';
  await assert.rejects(signInToPanel(credentials), /\/panel\?vista=sitio-web/);
  assert.equal((await getPanelAccess('publicPage')).status, 'authenticated');
  assert.deepEqual(await getPanelAccess(), { status: 'unavailable' });
  assert.deepEqual(state.calls, ['sign in', 'load user']);
});

test('staff activation sets a password only for an authorized invitation while the website is enabled', async () => {
  const form = (token) => fields({ access_token: token, refresh_token: 'test-refresh', password: 'long-test-password', confirmation: 'long-test-password' });
  state.calls.length = 0;
  state.mode = 'bot';
  assert.match(await activatePanelStaff('', form('staff-token')), /no está habilitado/);
  assert.deepEqual(state.calls, []);
  state.mode = 'bot_page';
  assert.match(await activatePanelStaff('', form('other-token')), /permiso para el editor/);
  assert.deepEqual(state.calls, ['verify invitation']);
  state.calls.length = 0;
  await assert.rejects(activatePanelStaff('', form('staff-token')), /\/panel\?vista=sitio-web/);
  assert.deepEqual(state.calls, ['verify invitation', 'set password', 'close invitation']);
});
