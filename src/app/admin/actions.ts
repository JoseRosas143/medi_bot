'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isClinicMode } from '@/lib/clinic-modules';
import { getOperatorAccess, operatorCookieName, operatorCookieOptions, operatorIdentity } from '@/lib/operator-access';
import { updateOperatorInstallation } from '@/lib/operator-installations';
import { createPanelAuth } from '@/lib/panel-access';
import { operatorClinics, operatorUrl } from '@/app/admin/navigation';

export async function signInToOperatorConsole(form: FormData) {
  const auth = createPanelAuth();
  if (!auth) redirect('/admin');

  const email = form.get('email');
  const password = form.get('password');
  if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
      typeof password !== 'string' || !password || password.length > 1024) {
    redirect('/admin?acceso=invalido');
  }

  const result = await auth.signInWithPassword({ email: email.trim(), password }).catch(() => null);
  if (!result || result.error || !result.data.session) redirect('/admin?acceso=invalido');
  const { session, user } = result.data;
  if (!operatorIdentity(user)) {
    await auth.signOut({ scope: 'local' }).catch(() => undefined);
    redirect('/admin?acceso=invalido');
  }

  const jar = await cookies();
  jar.set(operatorCookieName, session.access_token, { ...operatorCookieOptions, maxAge: session.expires_in });
  redirect('/admin');
}

export async function signOutOfOperatorConsole() {
  const jar = await cookies();
  const token = jar.get(operatorCookieName)?.value;
  jar.set(operatorCookieName, '', { ...operatorCookieOptions, maxAge: 0 });
  const auth = createPanelAuth();
  if (auth && token) await auth.admin.signOut(token, 'local').catch(() => undefined);
  redirect('/admin');
}

export async function saveOperatorMode(installationId: string, expectedRevision: number, form: FormData) {
  const access = await getOperatorAccess();
  if (access.status !== 'authenticated') redirect('/admin');
  if (!operatorClinics()?.some(clinic => clinic.id === installationId)) redirect('/admin?estado=instalacion');

  const mode = form.get('mode');
  if (!isClinicMode(mode) || !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2_147_483_647) {
    redirect(operatorUrl(installationId, 'invalido'));
  }
  const updated = await updateOperatorInstallation(installationId, { mode, expectedRevision, actorId: access.id }).catch(() => undefined);
  if (updated === undefined) redirect(operatorUrl(installationId, 'no-guardado'));
  if (updated === null) redirect(operatorUrl(installationId, 'desactualizado'));
  redirect(operatorUrl(installationId, updated.revision === expectedRevision ? 'sin-cambios' : 'guardado'));
}
