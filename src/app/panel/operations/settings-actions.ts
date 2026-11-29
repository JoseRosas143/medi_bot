'use server';

import type { WeeklyHours } from '@/lib/clinic-configuration';
import {
  addPanelBlock, removePanelBlock, savePanelFaq, savePanelHours, savePanelIdentity, savePanelTreatment,
  type SettingsFaq, type SettingsIdentity, type SettingsTreatment,
} from '@/lib/panel/settings';
import { formText, runOperation } from '@/app/panel/operations/operation-action';

export async function updateClinicIdentity(previous: SettingsIdentity, form: FormData) {
  return runOperation('configuracion', form, () => savePanelIdentity(previous, formText(form, 'clinic'), formText(form, 'bot')));
}

export async function updateClinicHours(previous: WeeklyHours[number], form: FormData) {
  return runOperation('configuracion', form, () => savePanelHours(previous,
    formText(form, 'mode'), formText(form, 'opens'), formText(form, 'closes')));
}

export async function createScheduleBlock(id: string, mode: 'days' | 'hours', form: FormData) {
  return runOperation('configuracion', form, () => addPanelBlock(id, mode,
    formText(form, 'date'), formText(form, 'endDate'), formText(form, 'opens'), formText(form, 'closes')));
}

export async function deleteScheduleBlock(id: string, form: FormData) {
  return runOperation('configuracion', form, () => removePanelBlock(id));
}

export async function updateTreatment(previous: SettingsTreatment | null, form: FormData) {
  return runOperation('configuracion', form, () => savePanelTreatment(previous, {
    name: formText(form, 'name'), description: formText(form, 'description'), price: formText(form, 'price'),
    duration: formText(form, 'duration'), visibility: previous ? formText(form, 'visibility') : 'visible',
  }));
}

export async function updateFaq(previous: SettingsFaq | null, form: FormData) {
  return runOperation('configuracion', form, () => savePanelFaq(previous,
    formText(form, 'question'), formText(form, 'answer'), previous ? formText(form, 'visibility') : 'visible'));
}
