'use client';

import { useActionState, useEffect, useState } from 'react';
import { activatePanelStaff } from './actions';

type Invitation = { accessToken: string; refreshToken: string };

export default function ActivatePanelStaffPage() {
  const [invitation, setInvitation] = useState<Invitation | null>();
  const [message, save, pending] = useActionState(activatePanelStaff, '');

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = fragment.get('access_token');
    const refreshToken = fragment.get('refresh_token');
    const type = fragment.get('type');
    setInvitation(accessToken && refreshToken && (type === 'invite' || type === 'recovery') ? { accessToken, refreshToken } : null);
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  return <main className="panel-login">
    <section className="panel-login-card" aria-labelledby="panel-activate-title">
      <h1 id="panel-activate-title">Activa tu acceso al editor</h1>
      {invitation ? <>
        <p>Elige una contraseña para iniciar sesión en el sitio de tu clínica.</p>
        <form className="panel-login-form" action={form => {
          form.set('access_token', invitation.accessToken);
          form.set('refresh_token', invitation.refreshToken);
          save(form);
        }}>
          {message && <p role="alert" className="panel-notice panel-notice-error">{message}</p>}
          <label htmlFor="panel-new-password">Contraseña nueva</label>
          <input id="panel-new-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <label htmlFor="panel-confirm-password">Repite la contraseña</label>
          <input id="panel-confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <button className="panel-button panel-primary" type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Guardar contraseña'}</button>
        </form>
      </> : <p>{invitation === null ? 'Abre el enlace de invitación que recibiste por correo.' : 'Estamos comprobando tu enlace.'}</p>}
      <a className="panel-demo-link" href="/panel?vista=sitio-web">Ir al acceso</a>
    </section>
  </main>;
}
