'use server';

import { redirect } from 'next/navigation';
import { operatorIdentity } from '@/lib/operator-access';
import { createPanelAuth } from '@/lib/panel-access';

export async function activateOperator(_previous: string, form: FormData): Promise<string> {
  const accessToken = form.get('access_token');
  const refreshToken = form.get('refresh_token');
  const password = form.get('password');
  const confirmation = form.get('confirmation');
  if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 8192 ||
      typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 2048) {
    return 'Abre el enlace de invitación más reciente para activar tu acceso.';
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || password !== confirmation) {
    return 'Usa al menos 12 caracteres y comprueba que las dos contraseñas coincidan.';
  }
  const auth = createPanelAuth();
  if (!auth) return 'El acceso de operador no está disponible en este momento.';
  try {
    const session = await auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (session.error || !operatorIdentity(session.data.user)) {
      return 'El enlace venció o la cuenta todavía no tiene acceso de operador.';
    }
    const updated = await auth.updateUser({ password });
    if (updated.error) return 'No pudimos guardar la contraseña. Elige otra o solicita una nueva invitación.';
    await auth.signOut({ scope: 'local' }).catch(() => undefined);
  } catch {
    return 'No pudimos activar el acceso. Intenta nuevamente en unos minutos.';
  }
  redirect('/admin');
}
