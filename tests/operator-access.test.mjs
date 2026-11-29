import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const modules = {
  'server-only': 'export {}',
  'next/headers': 'export const cookies = globalThis.operatorTest.cookies;',
  'next/navigation': 'export function redirect(url) { throw new Error(url); }',
  '@/lib/panel-access': 'export const createPanelAuth = globalThis.operatorTest.createAuth;',
  '@/lib/operator-installations': 'export const { listOperatorInstallations, updateOperatorInstallation } = globalThis.operatorTest;',
  '@/lib/supabase': 'export const supabaseAdmin = {};',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const replacement = modules[specifier];
    if (replacement) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(replacement)}` };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

const operator = {
  id: '0cbab750-8f79-436e-b284-ac244ea6b42f',
  email: 'operador@example.test',
  email_confirmed_at: '2026-11-28T12:00:00Z',
  app_metadata: { benson_operator: true },
};
const calls = [];
const browserCookies = new Map();
let sessionUser;
let modeResult;

globalThis.operatorTest = {
  cookies: async () => ({
    get: name => browserCookies.get(name),
    set: (name, value, options) => {
      if (options.maxAge) browserCookies.set(name, { value, options });
      else browserCookies.delete(name);
    },
  }),
  createAuth: () => ({
    getUser: async token => {
      calls.push(['get-user', token]);
      return { data: { user: sessionUser } };
    },
    signInWithPassword: async () => ({ data: { user: sessionUser, session: { access_token: 'operator-token', expires_in: 3600 } } }),
    signOut: async () => { calls.push(['discard-login']); },
    admin: { signOut: async token => { calls.push(['sign-out', token]); } },
  }),
  listOperatorInstallations: () => [{ id: 'local', name: 'Clínica local' }, { id: 'norte', name: 'Clínica Norte' }],
  updateOperatorInstallation: async (id, payload) => {
    calls.push(['update', id, payload]);
    return modeResult;
  },
};

const { getOperatorAccess, operatorCookieName } = await import('../src/lib/operator-access.ts');
const { saveOperatorMode, signInToOperatorConsole, signOutOfOperatorConsole } = await import('../src/app/admin/actions.ts');

function fields(values) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

beforeEach(() => {
  browserCookies.clear();
  calls.length = 0;
  sessionUser = operator;
  modeResult = { mode: 'bot_page', revision: 2, changedAt: null };
});

test('a reception session or editable profile cannot authorize operator writes', async () => {
  browserCookies.set('benson_panel_session', { value: 'staff-token' });
  await assert.rejects(saveOperatorMode('norte', 1, fields({ mode: 'bot_page' })), { message: '/admin' });
  assert.deepEqual(calls, []);

  browserCookies.set(operatorCookieName, { value: 'operator-token' });
  sessionUser = { ...operator, app_metadata: { benson_panel: 'staff' }, user_metadata: { benson_operator: true } };
  await assert.rejects(saveOperatorMode('norte', 1, fields({ mode: 'bot_page' })), { message: '/admin' });
  assert.deepEqual(calls, [['get-user', 'operator-token']]);
});

test('only a verified operator receives a private cookie for the internal console', async () => {
  const credentials = fields({ email: operator.email, password: 'test-password' });
  sessionUser = { ...operator, email_confirmed_at: undefined };
  await assert.rejects(signInToOperatorConsole(credentials), { message: '/admin?acceso=invalido' });
  assert.equal(browserCookies.has(operatorCookieName), false);
  assert.deepEqual(calls, [['discard-login']]);

  sessionUser = operator;
  await assert.rejects(signInToOperatorConsole(credentials), { message: '/admin' });
  const cookie = browserCookies.get(operatorCookieName);
  assert.equal(cookie.value, 'operator-token');
  assert.equal(cookie.options.path, '/admin');
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, 'strict');
  assert.equal((await getOperatorAccess()).id, operator.id);
  await assert.rejects(signOutOfOperatorConsole(), { message: '/admin' });
  assert.equal(browserCookies.has(operatorCookieName), false);
});

test('operator changes are limited to registered clinics and supported modes', async () => {
  browserCookies.set(operatorCookieName, { value: 'operator-token' });
  await assert.rejects(saveOperatorMode('otra', 1, fields({ mode: 'bot_page' })), /estado=instalacion/);
  await assert.rejects(saveOperatorMode('norte', 1, fields({ mode: 'otro' })), /estado=invalido/);
  await assert.rejects(saveOperatorMode('norte', -1, fields({ mode: 'bot_page' })), /estado=invalido/);
  assert.equal(calls.some(([operation]) => operation === 'update'), false);

  await assert.rejects(saveOperatorMode('norte', 1, fields({ mode: 'bot_page', actorId: 'forjado' })), /estado=guardado/);
  assert.deepEqual(calls.at(-1), ['update', 'norte', { mode: 'bot_page', expectedRevision: 1, actorId: operator.id }]);
});

test('a stale clinic revision asks the operator to review the current mode', async () => {
  browserCookies.set(operatorCookieName, { value: 'operator-token' });
  modeResult = null;
  await assert.rejects(saveOperatorMode('norte', 1, fields({ mode: 'bot_page' })), { message: '/admin?clinica=norte&estado=desactualizado' });
});
