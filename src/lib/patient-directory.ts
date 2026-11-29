import { supabaseAdmin as db } from '@/lib/supabase';
import { normalized } from '@/lib/menus';
import { comparableWhatsApp, parseClinicWhatsApp } from '@/lib/whatsapp';

export type DirectoryPatient = { phone: string; full_name: string | null; last_inbound_at: string | null };
export const patientDirectoryColumns = 'phone,full_name,last_inbound_at';

export function patientDirectory() {
  return db.from('patients').select(patientDirectoryColumns)
    .order('last_inbound_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false }).order('phone');
}

export async function findDirectoryPatient(phone: string): Promise<DirectoryPatient | null> {
  const { data } = await db.from('patients').select(patientDirectoryColumns).eq('phone', phone).maybeSingle().throwOnError();
  return data;
}

export async function searchPatientDirectory(term: string, limit = 9) {
  const digits = parseClinicWhatsApp(term);
  const suffix = /^\d{4,9}$/.test(term.trim()) ? term.trim() : null;
  const tokens = normalized(term.slice(0, 100)).match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!digits && !suffix && !tokens.some(token => token.length >= 2)) {
    return { patients: [] as DirectoryPatient[], broad: false, valid: false };
  }

  if (digits || suffix) {
    const query = patientDirectory().limit(limit);
    if (digits) {
      const phone = comparableWhatsApp(digits);
      query.in('phone', /^52\d{10}$/.test(phone) ? [phone, `521${phone.slice(2)}`] : [phone]);
    } else query.like('phone', `%${suffix}`);
    const { data } = await query.throwOnError();
    return { patients: (data ?? []) as DirectoryPatient[], broad: false, valid: true };
  }

  const longest = tokens.reduce((left, right) => left.length >= right.length ? left : right);
  // Search an accent-tolerant subset in the database and validate every word against the full name.
  const pattern = `%${longest.replace(/[aeioun]/g, '_')}%`;
  const patients: DirectoryPatient[] = [];
  const batch = 80;
  for (let offset = 0; offset < 800; offset += batch) {
    const { data } = await patientDirectory().ilike('full_name', pattern).range(offset, offset + batch - 1).throwOnError();
    const matches = ((data ?? []) as DirectoryPatient[]).filter(patient =>
      tokens.every(token => normalized(patient.full_name || '').includes(token)));
    patients.push(...matches.slice(0, limit - patients.length));
    if (patients.length >= limit || (data?.length ?? 0) < batch) return { patients, broad: false, valid: true };
  }
  return { patients, broad: true, valid: true };
}
