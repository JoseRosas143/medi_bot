'use server';

import { redirect } from 'next/navigation';
import { getClinicModules } from '@/lib/clinic-module-access';
import { createPanelAuth, panelStaffEmail } from '@/lib/panel-access';

export async function activatePanelStaff(_previous: string, form: FormData): Promise<string> {
  const accessToken = form.get('access_token');
  const refreshToken = form.get('refresh_token');
  const password = form.get('password');
  if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 8192 ||
      typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 2048) {
    return 'Abre el enlace de invitación más reciente.';
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || password !== form.get('confirmation')) {
    return 'Usa de 12 a 128 caracteres y comprueba que las contraseñas coincidan.';
  }
  if (!(await getClinicModules()).publicPage) return 'El editor de la clínica no está habilitado en esta instalación.';
  const auth = createPanelAuth();
  if (!auth) return 'El acceso al editor no está disponible en este momento.';

  try {
    const { data, error } = await auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error || !data.session || !panelStaffEmail(data.user)) return 'El enlace venció o la cuenta todavía no tiene permiso para el editor.';
    const updated = await auth.updateUser({ password });
    if (updated.error) return 'No pudimos guardar la contraseña. Elige otra o solicita una nueva invitación.';
    await auth.signOut({ scope: 'local' }).catch(() => undefined);
  } catch {
    return 'No pudimos comprobar la invitación. Intenta nuevamente en unos minutos.';
  }
  redirect('/panel?vista=sitio-web');
}
