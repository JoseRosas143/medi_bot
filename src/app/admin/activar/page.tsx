'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { activateOperator } from './actions';

export default function ActivateOperatorPage() {
  const invitation = useRef<{ token_hash: string } | { access_token: string; refresh_token: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [message, save, pending] = useActionState(activateOperator, '');

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const tokenHash = fragment.get('token_hash');
    const accessToken = fragment.get('access_token');
    const refreshToken = fragment.get('refresh_token');
    const type = fragment.get('type');
    if (tokenHash && type === 'invite') {
      invitation.current = { token_hash: tokenHash };
    } else if (accessToken && refreshToken && (type === 'invite' || type === 'recovery')) {
      invitation.current = { access_token: accessToken, refresh_token: refreshToken };
    }
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    setReady(true);
  }, []);

  return <main className="panel-login">
    <section className="panel-login-card" aria-labelledby="activate-title">
      <h1 id="activate-title">Activa tu acceso a Benson</h1>
      {ready && invitation.current ? <>
        <p>Elige una contraseña para entrar a la administración de tu clínica.</p>
        <form className="panel-login-form" action={form => {
          const session = invitation.current;
          if (!session) return;
          for (const [key, value] of Object.entries(session)) form.set(key, value);
          save(form);
        }}>
          {message && <p role="alert" className="panel-notice panel-notice-error">{message}</p>}
          <label htmlFor="new-password">Contraseña nueva</label>
          <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <label htmlFor="confirm-password">Repite la contraseña</label>
          <input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <button className="panel-button panel-primary" type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Guardar contraseña'}</button>
        </form>
      </> : <p>{ready ? 'Abre el enlace de invitación que recibiste por correo.' : 'Estamos comprobando tu enlace.'}</p>}
      <p><a href="/admin">Volver a administración</a></p>
    </section>
  </main>;
}
