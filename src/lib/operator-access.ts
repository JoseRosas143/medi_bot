import 'server-only';
import type { User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { createPanelAuth } from '@/lib/panel-access';

export const operatorCookieName = 'benson_operator_session';
export const operatorCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/admin',
} as const;

export function operatorIdentity(user: User | null) {
  if (user?.app_metadata.benson_operator !== true || !user.email_confirmed_at || !user.email) return null;
  return { id: user.id, email: user.email };
}

type OperatorAccess =
  | { status: 'unavailable' }
  | { status: 'signed_out' }
  | { status: 'authenticated'; id: string; email: string };

export async function getOperatorAccess(): Promise<OperatorAccess> {
  const auth = createPanelAuth();
  if (!auth) return { status: 'unavailable' };

  const token = (await cookies()).get(operatorCookieName)?.value;
  if (!token) return { status: 'signed_out' };

  try {
    const { data, error } = await auth.getUser(token);
    if (error) {
      const status = error.status ?? 0;
      return { status: status === 0 || status === 429 || status >= 500 ? 'unavailable' : 'signed_out' };
    }
    const operator = operatorIdentity(data.user);
    return operator ? { status: 'authenticated', ...operator } : { status: 'signed_out' };
  } catch {
    return { status: 'unavailable' };
  }
}
