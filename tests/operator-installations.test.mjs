import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { afterEach, test } from 'node:test';

const token = 'ac'.repeat(32);
const actorId = 'bc0ac0e3-967f-40af-964d-f9917eaa2b33';
const state = { mode: 'bot_page', revision: 2, changedAt: '2026-11-28T12:00:00.000Z' };
const calls = [];
let updated = state;

globalThis.operatorInstallationMock = {
  readClinicInstallation: async () => { calls.push(['local-read']); return state; },
  changeClinicMode: async change => { calls.push(['local-change', change]); return updated; },
};

const replacements = {
  'server-only': 'export {}',
  'next/server': 'export const NextResponse = Response;',
  '@/lib/clinic-modules': `export const { readClinicInstallation, changeClinicMode } = globalThis.operatorInstallationMock;
    export const isClinicMode = value => ['bot', 'bot_page', 'complete'].includes(value);`,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (replacements[specifier]) return {
      shortCircuit: true,
      url: `data:text/javascript,${encodeURIComponent(replacements[specifier])}`,
    };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

const { listOperatorInstallations, readOperatorInstallation, updateOperatorInstallation } = await import('../src/lib/operator-installations.ts');
const { GET, PUT } = await import('../src/app/api/admin/installation-mode/route.ts');

afterEach(() => {
  delete process.env.BENSON_MANAGED_INSTALLATIONS;
  delete process.env.BENSON_INSTALLATION_MANAGEMENT_TOKEN;
  calls.length = 0;
  updated = state;
});

test('the operator console sends the change only to the selected installation without exporting its token', async t => {
  const secondToken = 'bd'.repeat(32);
  process.env.BENSON_MANAGED_INSTALLATIONS = JSON.stringify([
    { id: 'norte', name: 'Clínica Norte', url: 'https://norte.example', token },
    { id: 'sur', name: 'Clínica Sur', url: 'https://sur.example', token: secondToken },
  ]);
  const request = { mode: 'bot_page', expectedRevision: 1, actorId };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://sur.example/api/admin/installation-mode');
    assert.equal(options.headers.Authorization, `Bearer ${secondToken}`);
    assert.equal(options.redirect, 'error');
    if (options.method === 'PUT') assert.deepEqual(JSON.parse(options.body), request);
    return Response.json(state);
  });
  assert.deepEqual(listOperatorInstallations().slice(1), [
    { id: 'norte', name: 'Clínica Norte' },
    { id: 'sur', name: 'Clínica Sur' },
  ]);
  assert.deepEqual(await updateOperatorInstallation('sur', request), state);
  assert.deepEqual(await readOperatorInstallation('sur'), state);
  await assert.rejects(updateOperatorInstallation('sin-registro', request), /Unknown Benson installation/);
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(calls, []);
});

test('the remote mode endpoint authenticates before reading or changing the installation', async () => {
  const url = 'https://sur.example/api/admin/installation-mode';
  const change = { mode: 'complete', expectedRevision: 2, actorId };
  const put = (value, body) => PUT(new Request(url, {
    method: 'PUT', headers: { Authorization: `Bearer ${value}` }, body: JSON.stringify(body),
  }));

  assert.equal((await GET(new Request(url))).status, 404);
  process.env.BENSON_INSTALLATION_MANAGEMENT_TOKEN = token;
  assert.equal((await GET(new Request(url))).status, 401);
  assert.equal((await put('bd'.repeat(32), change)).status, 401);
  assert.equal((await put(token, { ...change, expectedRevision: -1 })).status, 400);
  assert.equal((await put(token, { ...change, mode: 'invalid' })).status, 400);
  assert.deepEqual(calls, []);

  const response = await GET(new Request(url, { headers: { Authorization: `Bearer ${token}` } }));
  assert.deepEqual(await response.json(), state);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await put(token, change)).status, 200);
  updated = null;
  assert.equal((await put(token, change)).status, 409);
  assert.deepEqual(calls, [['local-read'], ['local-change', change], ['local-change', change]]);
});
