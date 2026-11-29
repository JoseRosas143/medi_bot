import { clinicDate, clinicInstant } from '@/lib/clinic-time';

export const demoPanelViews = ['resumen', 'agenda', 'lista-de-espera', 'pendientes'] as const;
export const panelViews = [...demoPanelViews, 'pacientes', 'bandeja', 'configuracion', 'sitio-web'] as const;
export type PanelView = typeof panelViews[number];
export type PanelSearch = Record<string, string | string[] | undefined>;

export function panelSelection(search: PanelSearch, demo = false) {
  const today = clinicDate();
  const view = (demo ? demoPanelViews : panelViews).find(item => item === search.vista) ?? 'resumen';
  const date = validDate(search.fecha) ?? today;
  const rawPage = search.pagina;
  const listPage = (view === 'lista-de-espera' || view === 'pendientes') && typeof rawPage === 'string' && /^\d{1,5}$/.test(rawPage)
    ? Math.max(1, Number(rawPage)) : 1;
  return { today, view, date, listPage };
}

function validDate(value: PanelSearch[string]) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9998-12-31') return null;
  try {
    clinicInstant(value, '12:00');
    return value;
  } catch {
    return null;
  }
}

export function panelHref(base: string, view: PanelView, date?: string, page = 1) {
  const params = new URLSearchParams();
  if (view !== 'resumen') params.set('vista', view);
  if (date) params.set('fecha', date);
  if (page > 1) params.set('pagina', String(page));
  return params.size ? `${base}?${params}` : base;
}
