import 'server-only';
import { createClient, type User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getClinicModules } from '@/lib/clinic-module-access';

export const panelCookieName = 'benson_panel_session';
export const panelCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/panel',
} as const;

export function createPanelAuth() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  try {
    return createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    }).auth;
  } catch {
    return null;
  }
}

export function panelStaffEmail(user: User | null): string | null {
  if (user?.app_metadata.benson_panel !== 'staff' || !user.email_confirmed_at) return null;
  return user.email ?? null;
}

type PanelAccess =
  | { status: 'unavailable' }
  | { status: 'signed_out' }
  | { status: 'authenticated'; email: string };

export async function getPanelAccess(section: 'receptionPanel' | 'publicPage' = 'receptionPanel'): Promise<PanelAccess> {
  if (!(await getClinicModules())[section]) return { status: 'unavailable' };
  const auth = createPanelAuth();
  if (!auth) return { status: 'unavailable' };

  const token = (await cookies()).get(panelCookieName)?.value;
  if (!token) return { status: 'signed_out' };

  const { data, error } = await auth.getUser(token);
  if (error) {
    const status = error.status ?? 0;
    return { status: status === 0 || status === 429 || status >= 500 ? 'unavailable' : 'signed_out' };
  }

  const email = panelStaffEmail(data.user);
  return email ? { status: 'authenticated', email } : { status: 'signed_out' };
}
