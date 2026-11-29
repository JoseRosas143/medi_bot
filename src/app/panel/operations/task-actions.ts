'use server';

import { closeClinicTask, createClinicTask, setClinicTaskReminder } from '@/lib/clinic-tasks';
import { formText, runOperation } from '@/app/panel/operations/operation-action';

function reminder(form: FormData) {
  const value = formText(form, 'reminder');
  const [, date, time] = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value) ?? [];
  return { date, time, reminder_requested: Boolean(value) };
}

export async function createPanelTask(token: string, form: FormData) {
  return runOperation('pendientes', form, async () => {
    const result = await createClinicTask({ description: formText(form, 'description'), ...reminder(form) }, token);
    return result.state === 'saved' ? 'task-created' : result.state;
  });
}

export async function changePanelTaskReminder(id: number, previousReminder: string | null, form: FormData) {
  return runOperation('pendientes', form, async () => {
    const { date, time } = reminder(form);
    const result = await setClinicTaskReminder(id, date, time, previousReminder);
    return result.state === 'saved' ? 'reminder-saved' : result.state;
  });
}

export async function closePanelTask(id: number, withdraw: boolean, form: FormData) {
  return runOperation('pendientes', form, async () => {
    if (withdraw && form.get('confirmWithdraw') !== 'yes') return 'confirm-task';
    const state = await closeClinicTask(id);
    return state === 'closed' ? (withdraw ? 'task-withdrawn' : 'task-completed') : state;
  });
}
