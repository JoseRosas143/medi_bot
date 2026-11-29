export const clinicWebsiteThemes = ['olivo', 'brisa', 'atelier'] as const;
export type ClinicWebsiteTheme = typeof clinicWebsiteThemes[number];

export const maxClinicWebsiteSections = 8;
export const clinicWebsiteLimits = { title: 100, aboutBody: 1600, sectionBody: 1800, ctaLabel: 48, url: 2048, mapEmbedUrl: 4000 } as const;

export type ClinicWebsiteSection = {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  ctaLabel: string;
  ctaUrl: string;
  enabled: boolean;
  position: 'beforeBooking' | 'afterVisit';
};

export type ClinicWebsiteSettings = {
  theme: ClinicWebsiteTheme;
  about: { title: string; body: string; imageUrl: string };
  sections: ClinicWebsiteSection[];
  mapEmbedUrl: string;
  termsUrl: string;
  cancellationUrl: string;
};

export function defaultClinicWebsiteSettings(): ClinicWebsiteSettings {
  return {
    theme: 'olivo', about: { title: '', body: '', imageUrl: '' }, sections: [],
    mapEmbedUrl: '', termsUrl: '', cancellationUrl: '',
  };
}

type ValidationResult = { settings: ClinicWebsiteSettings } | { message: string };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function theme(value: unknown): value is ClinicWebsiteTheme {
  return clinicWebsiteThemes.some(option => option === value);
}

function plainText(value: unknown, limit: number, multiline = false): string | null {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return null;
  const normalized = value.trim().replace(/\r\n?/g, '\n');
  return !multiline && /[\r\n\t]/.test(normalized) ? null : normalized;
}

function secureUrl(value: string): URL | null {
  if (!/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function contentUrl(value: unknown, kind: 'image' | 'link'): string | null {
  const link = plainText(value, clinicWebsiteLimits.url);
  if (!link || /[\s\\]/.test(link)) return link === '' ? '' : null;
  const absolute = secureUrl(link);
  if (absolute) return absolute.href.length <= clinicWebsiteLimits.url ? absolute.href : null;
  if (kind === 'link' && /^#[\w-]+$/.test(link)) return link;
  if (!/^\/(?!\/)/.test(link)) return null;
  const localOrigin = 'https://benson.example';
  const url = new URL(link, localOrigin);
  const relative = `${url.pathname}${url.search}${url.hash}`;
  return url.origin === localOrigin && /^\/(?!\/)/.test(relative) && relative.length <= clinicWebsiteLimits.url ? relative : null;
}

function googleMapsEmbed(value: unknown): string | null {
  const text = plainText(value, clinicWebsiteLimits.mapEmbedUrl);
  if (!text) return text;
  const url = secureUrl(text);
  if (!url || url.origin !== 'https://www.google.com' || url.hash || url.href.length > clinicWebsiteLimits.mapEmbedUrl) return null;
  const share = url.pathname === '/maps/embed' && Boolean(url.searchParams.get('pb')?.trim());
  const embedApi = /^\/maps\/embed\/v1\/(place|view|directions|streetview|search)$/.test(url.pathname) && Boolean(url.searchParams.get('key')?.trim());
  return share || embedApi ? url.href : null;
}

function section(value: unknown): ClinicWebsiteSection | null {
  const input = record(value);
  if (!input || !validClinicWebsiteRevision(input.id) || typeof input.enabled !== 'boolean') return null;
  const title = plainText(input.title, clinicWebsiteLimits.title);
  const body = plainText(input.body, clinicWebsiteLimits.sectionBody, true);
  const imageUrl = contentUrl(input.imageUrl, 'image');
  const ctaLabel = plainText(input.ctaLabel, clinicWebsiteLimits.ctaLabel);
  const ctaUrl = contentUrl(input.ctaUrl, 'link');
  const position = input.position ?? 'beforeBooking';
  if (title === null || body === null || imageUrl === null || ctaLabel === null || ctaUrl === null ||
      (position !== 'beforeBooking' && position !== 'afterVisit') ||
      Boolean(ctaLabel) !== Boolean(ctaUrl) || (input.enabled && (!title || !body))) return null;
  return { id: input.id, title, body, imageUrl, ctaLabel, ctaUrl, enabled: input.enabled, position };
}

export function validClinicWebsiteRevision(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}

export function validateClinicWebsiteSettings(value: unknown): ValidationResult {
  const input = record(value);
  if (!input || !theme(input.theme)) return { message: 'Elige un tema disponible.' };
  const about = record(input.about);
  const aboutTitle = plainText(about?.title, clinicWebsiteLimits.title);
  const aboutBody = plainText(about?.body, clinicWebsiteLimits.aboutBody, true);
  const aboutImage = contentUrl(about?.imageUrl, 'image');
  if (aboutTitle === null || aboutBody === null || aboutImage === null) return { message: 'Revisa el título, el texto y la imagen de la presentación.' };
  if ((aboutTitle || aboutBody || aboutImage) && (!aboutTitle || !aboutBody)) return { message: 'Agrega un título y un texto para publicar la presentación.' };

  if (!Array.isArray(input.sections) || input.sections.length > maxClinicWebsiteSections) {
    return { message: `Puedes guardar hasta ${maxClinicWebsiteSections} secciones.` };
  }
  const sections: ClinicWebsiteSection[] = [];
  const ids = new Set<string>();
  for (const [index, entry] of input.sections.entries()) {
    const item = section(entry);
    if (!item || ids.has(item.id)) {
      return { message: `Revisa la sección ${index + 1}. Las secciones visibles necesitan título y texto y cada botón necesita una etiqueta y un enlace.` };
    }
    ids.add(item.id);
    sections.push(item);
  }

  const mapEmbedUrl = googleMapsEmbed(input.mapEmbedUrl);
  if (mapEmbedUrl === null) return { message: 'Ingresa la URL de inserción de Google Maps o deja el campo vacío.' };
  const termsUrl = contentUrl(input.termsUrl, 'link');
  const cancellationUrl = contentUrl(input.cancellationUrl, 'link');
  if (termsUrl === null || cancellationUrl === null) return { message: 'Revisa los enlaces de términos y cancelaciones.' };

  return { settings: {
    theme: input.theme, about: { title: aboutTitle, body: aboutBody, imageUrl: aboutImage }, sections,
    mapEmbedUrl, termsUrl, cancellationUrl,
  } };
}
