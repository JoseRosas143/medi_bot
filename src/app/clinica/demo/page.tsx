import type { Metadata } from 'next';
import { ClinicSite } from '../clinic-site';

export const metadata: Metadata = { title: 'Clínica Olivo · Demostración', robots: { index: false, follow: false } };

export default async function ClinicSiteDemo({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ClinicSite search={await searchParams} demo />;
}
