import 'server-only';
import { clinicDate, nextDate, parseClinicDateInput } from '@/lib/clinic-time';
import { parseClinicWhatsApp } from '@/lib/whatsapp';
import { webBookingEnabled } from '@/lib/web-booking-token';

export type PublicService = { id: number; name: string; description: string | null; duration_minutes: number };

function httpsLink(input?: string) {
  if (!input?.trim()) return null;
  try {
    const url = new URL(input.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function imageLink(input?: string) {
  const path = input?.trim();
  return path && /^\/(?!\/)[\w./-]+$/.test(path) ? path : httpsLink(path);
}

function accentColor(input?: string) {
  const value = input?.trim();
  if (!value || !/^#[\da-f]{6}$/i.test(value)) return null;
  const [red, green, blue] = [1, 3, 5].map(index => {
    const channel = parseInt(value.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return 1.05 / (luminance + 0.05) >= 4.5 ? value : null;
}

export function publicClinicProfile(demo = false) {
  if (demo) return {
    name: 'Clínica Olivo', headline: 'Tu próxima visita empieza aquí.',
    description: 'Conoce nuestros servicios dentales y elige un horario para tu primera consulta.',
    address: 'Ubicación de muestra · Puebla, México', map: null, logo: null, hero: null, accent: null, whatsapp: null, privacy: null,
  };
  return {
    name: process.env.CLINIC_PUBLIC_NAME?.trim() || process.env.CLINIC_NAME?.trim() || 'Clínica dental',
    headline: process.env.CLINIC_PUBLIC_HEADLINE?.trim() || 'Tu próxima visita empieza aquí.',
    description: process.env.CLINIC_PUBLIC_DESCRIPTION?.trim() || 'Conoce nuestros servicios dentales y elige un horario para tu próxima visita.',
    address: process.env.CLINIC_PUBLIC_ADDRESS?.trim() || '',
    map: httpsLink(process.env.CLINIC_PUBLIC_MAP_URL),
    logo: imageLink(process.env.CLINIC_PUBLIC_LOGO_URL),
    hero: imageLink(process.env.CLINIC_PUBLIC_HERO_URL),
    accent: accentColor(process.env.CLINIC_PUBLIC_ACCENT),
    whatsapp: process.env.CLINIC_PUBLIC_WHATSAPP ? parseClinicWhatsApp(process.env.CLINIC_PUBLIC_WHATSAPP) : null,
    privacy: httpsLink(process.env.CLINIC_PUBLIC_PRIVACY_URL),
  };
}

export const clinicOnlineBookingEnabled = () => Boolean(publicClinicProfile().whatsapp && webBookingEnabled());

export function publicBookingRange() {
  const today = clinicDate();
  return { today, last: nextDate(today, 13) };
}

export function publicBookingDate(input: string) {
  const parsed = parseClinicDateInput(input);
  return parsed && parsed === input && parsed <= publicBookingRange().last ? parsed : null;
}

export function publicTreatmentId(input: string) {
  if (input === 'valoracion') return null;
  const id = Number(input);
  return /^\d{1,10}$/.test(input) && id > 0 && id <= 2_147_483_647 ? id : undefined;
}
