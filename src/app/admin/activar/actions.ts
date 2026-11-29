'use server';

import { redirect } from 'next/navigation';
import { operatorIdentity } from '@/lib/operator-access';
import { createPanelAuth } from '@/lib/panel-access';

export async function activateOperator(_previous: string, form: FormData): Promise<string> {
  const tokenHash = form.get('token_hash');
  const accessToken = form.get('access_token');
  const refreshToken = form.get('refresh_token');
  const password = form.get('password');
  const confirmation = form.get('confirmation');
  const validHash = typeof tokenHash === 'string' && /^[a-zA-Z0-9_-]{32,160}$/.test(tokenHash);
  const validSession = typeof accessToken === 'string' && accessToken.length > 0 && accessToken.length <= 8192 &&
    typeof refreshToken === 'string' && refreshToken.length > 0 && refreshToken.length <= 2048;
  if (!validHash && !validSession) {
    return 'Abre el enlace de invitación más reciente para activar tu acceso.';
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || password !== confirmation) {
    return 'Usa al menos 12 caracteres y comprueba que las dos contraseñas coincidan.';
  }
  const auth = createPanelAuth();
  if (!auth) return 'El acceso de operador no está disponible en este momento.';
  try {
    const session = validHash
      ? await auth.verifyOtp({ token_hash: tokenHash, type: 'invite' })
      : await auth.setSession({ access_token: accessToken as string, refresh_token: refreshToken as string });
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
