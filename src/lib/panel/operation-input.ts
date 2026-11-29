import 'server-only';
import { clinicInstant } from '@/lib/clinic-time';

export function operationDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9998-12-31') return null;
  try {
    clinicInstant(value, '12:00');
    return value;
  } catch {
    return null;
  }
}

export function operationInstant(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) && instant.toISOString() === value ? value : null;
}

export function operationUuid(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : null;
}

export function operationText(value: unknown, maximum: number): string {
  return typeof value === 'string' && value.length <= maximum ? value.trim() : '';
}

export function operationPage(value: unknown): number {
  return typeof value === 'string' && /^\d{1,5}$/.test(value) ? Math.max(1, Number(value)) : 1;
}
