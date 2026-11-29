'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getClinicModules } from '@/lib/clinic-module-access';
import { createPanelAuth, panelCookieName, panelCookieOptions, panelStaffEmail } from '@/lib/panel-access';
import { operationCookies } from '@/lib/panel/operation-session';

export async function signInToPanel(form: FormData) {
  if (!(await getClinicModules()).receptionPanel) redirect('/panel');
  const auth = createPanelAuth();
  if (!auth) redirect('/panel');

  const email = form.get('email');
  const password = form.get('password');
  if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
      typeof password !== 'string' || !password || password.length > 1024) {
    redirect('/panel?acceso=invalido');
  }

  const { data, error } = await auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.session) redirect('/panel?acceso=invalido');

  if (!panelStaffEmail(data.user)) {
    await auth.signOut({ scope: 'local' });
    redirect('/panel?acceso=invalido');
  }

  const cookieStore = await cookies();
  for (const name of Object.values(operationCookies)) cookieStore.set(name, '', { ...panelCookieOptions, maxAge: 0 });
  cookieStore.set(panelCookieName, data.session.access_token, {
    ...panelCookieOptions,
    maxAge: data.session.expires_in,
  });
  redirect('/panel');
}

export async function signOutOfPanel() {
  const cookieStore = await cookies();
  const token = cookieStore.get(panelCookieName)?.value;
  cookieStore.set(panelCookieName, '', { ...panelCookieOptions, maxAge: 0 });
  for (const name of Object.values(operationCookies)) cookieStore.set(name, '', { ...panelCookieOptions, maxAge: 0 });

  const auth = createPanelAuth();
  if (auth && token) await auth.admin.signOut(token, 'local');
  redirect('/panel');
}
