import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const replacements = {
  'server-only': 'export {}',
  'next/navigation': 'export function redirect(url) { throw new Error(url); }',
  '@/lib/panel-access': 'export async function getPanelAccess() { return globalThis.settingsMock.access(); }',
  '@/lib/supabase': 'export const supabaseAdmin = globalThis.settingsMock.database;',
  '@/lib/calendar-lock': 'export const withCalendarLock = globalThis.settingsMock.lock;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const replacement = replacements[specifier];
    if (replacement) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(replacement)}` };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

const token = '874a1195-6c83-4ece-8d61-6f64e0422890';
const identity = { id: 1, clinic_name: 'Dental Original', bot_name: 'Benson' };
const treatment = { id: 2, name: 'Revisión', description: null, price: 280, duration_minutes: 30, is_active: true };
const mock = { authorized: true, busy: false, tables: {}, calls: [] };

function query(table) {
  mock.calls.push(table);
  const filters = [];
  const filter = (field, value) => { filters.push(row => Object.is(row[field], value)); return builder; };
  let write;
  const builder = {
    eq: filter, is: filter,
    or: () => { filters.push(row => row.reminder_state !== 'sending'); return builder; },
    select: () => builder, single: () => builder, maybeSingle: () => builder, throwOnError: () => builder,
    insert: input => { write = { type: 'insert', input }; return builder; },
    update: input => { write = { type: 'update', input }; return builder; },
    then(resolve) {
      const items = mock.tables[table];
      if (write?.type === 'insert') {
        if (write.input.creation_token && items.some(item => item.creation_token === write.input.creation_token)) {
          return resolve({ data: null, error: { code: '23505' } });
        }
        const data = { id: items.length + 1, reminder_at: null, reminder_state: null, is_completed: false, ...write.input };
        items.push(data);
        return resolve({ data, error: null });
      }
      const data = items.find(row => filters.every(match => match(row))) ?? null;
      if (data && write?.type === 'update') Object.assign(data, write.input);
      return resolve({ data, error: null });
    },
  };
  return builder;
}

globalThis.settingsMock = {
  access: async () => ({ status: mock.authorized ? 'authenticated' : 'signed_out' }),
  database: { from: query },
  lock: async (_id, operation) => mock.busy ? { state: 'busy' } : operation(),
};

process.env.CLINIC_TIMEZONE = 'America/Mexico_City';
const { createPanelTask, changePanelTaskReminder, closePanelTask } = await import('../src/app/panel/operations/task-actions.ts');
const { updateClinicIdentity, createScheduleBlock, updateTreatment } = await import('../src/app/panel/operations/settings-actions.ts');

function form(values = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  mock.authorized = true;
  mock.busy = false;
  mock.calls.length = 0;
  mock.tables = { clinic_tasks: [], clinic_schedule_blocks: [], bot_settings: [{ ...identity }], treatments: [{ ...treatment }] };
});

test('settings and task writes authenticate before accessing clinic rows', async () => {
  mock.authorized = false;
  await assert.rejects(createPanelTask(token, form({ description: 'Pendiente local' })), { message: '/panel' });
  await assert.rejects(updateClinicIdentity(identity, form({ clinic: 'Otra clínica', bot: 'Benson' })), { message: '/panel' });
  assert.deepEqual(mock.calls, []);
});

test('task web actions reuse creation IDs, validate reminder changes, and require withdrawal confirmation', async () => {
  const fields = form({ description: 'Revisar agenda', reminder: '2099-11-20T10:00', viewDate: '2099-11-20' });
  await assert.rejects(createPanelTask(token, fields), /operacion=task-created/);
  await assert.rejects(createPanelTask(token, fields), /operacion=task-created/);
  assert.equal(mock.tables.clinic_tasks.length, 1);
  const task = mock.tables.clinic_tasks[0];
  const original = task.reminder_at;
  assert.equal(original, '2099-11-20T16:00:00.000Z');
  await assert.rejects(changePanelTaskReminder(task.id, original, form({ reminder: '2099-11-20T11:00Textra' })), /operacion=invalid_schedule/);
  await assert.rejects(changePanelTaskReminder(task.id, original, form({ reminder: '2099-11-20T11:00' })), /operacion=reminder-saved/);
  await assert.rejects(changePanelTaskReminder(task.id, original, form({ reminder: '2099-11-20T12:00' })), /operacion=unavailable/);
  assert.equal(task.reminder_at, '2099-11-20T17:00:00.000Z');
  await assert.rejects(closePanelTask(task.id, true, form()), /operacion=confirm-task/);
  assert.equal(task.is_completed, false);
  await assert.rejects(closePanelTask(task.id, true, form({ confirmWithdraw: 'yes' })), /operacion=task-withdrawn/);
  assert.equal(task.is_completed, true);
});

test('a stale settings form cannot overwrite a more recent clinic identity or catalog edit', async () => {
  const fields = form({ clinic: 'Dental Nueva', bot: 'Benson', preguntas: '2' });
  await assert.rejects(updateClinicIdentity(identity, fields), /operacion=identity-saved&preguntas=2/);
  await assert.rejects(updateClinicIdentity(identity, form({ clinic: 'Sobrescribir', bot: 'Benson' })), /operacion=changed/);
  assert.equal(mock.tables.bot_settings[0].clinic_name, 'Dental Nueva');
  const catalog = form({ name: 'Revisión inicial', price: '290.50', duration: '45', visibility: 'hidden' });
  await assert.rejects(updateTreatment(treatment, catalog), /operacion=treatment-saved/);
  await assert.rejects(updateTreatment(treatment, catalog), /operacion=changed/);
  assert.deepEqual(mock.tables.treatments[0], { ...treatment, name: 'Revisión inicial', price: 290.5, duration_minutes: 45, is_active: false });
});

test('settings serialize a block with booking and hold the complete selected local days', async () => {
  const fields = form({ date: '2099-11-20', endDate: '2099-11-21' });
  mock.busy = true;
  await assert.rejects(createScheduleBlock(token, 'days', fields), /operacion=busy/);
  assert.deepEqual(mock.calls, []);
  mock.busy = false;
  await assert.rejects(createScheduleBlock(token, 'days', fields), /operacion=block-saved/);
  const { id, starts_at, ends_at } = mock.tables.clinic_schedule_blocks[0];
  assert.deepEqual({ id, starts_at, ends_at }, { id: token, starts_at: '2099-11-20T06:00:00.000Z', ends_at: '2099-11-22T06:00:00.000Z' });
});
