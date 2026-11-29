import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getClinicModules } from '@/lib/clinic-module-access';
import { ClinicSite } from './clinic-site';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: `${process.env.CLINIC_PUBLIC_NAME || process.env.CLINIC_NAME || 'Clínica dental'} · Agenda tu cita` };

export default async function PublicClinicPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getClinicModules()).publicPage) notFound();
  return <ClinicSite search={await searchParams} />;
}
