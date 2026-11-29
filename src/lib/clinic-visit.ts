import { clinicName } from '@/lib/clinic-time';
import { publicClinicProfile } from '@/lib/clinic-public';

const arrivalReference = 'https://maps.app.goo.gl/15xyVp2bi89p6Lrs5?g_st=ac';

export async function formatVisitLocation() {
  const clinic = process.env.CLINIC_PUBLIC_NAME?.trim() || await clinicName();
  const { address, map } = publicClinicProfile();
  const reference = map ?? (!address && clinic === 'J R Dental' ? arrivalReference : null);
  if (!address && !reference) return `📍 *${clinic}*\nConsulta con recepción cómo llegar.`;
  return [`📍 *Referencia de llegada · ${clinic}*`, address, reference].filter(Boolean).join('\n');
}
