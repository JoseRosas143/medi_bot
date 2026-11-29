import { listOperatorInstallations } from '@/lib/operator-installations';

export function operatorUrl(installationId: string, status?: string) {
  const params = new URLSearchParams({ clinica: installationId });
  if (status) params.set('estado', status);
  return `/admin?${params}`;
}

export function operatorClinics() {
  try {
    return listOperatorInstallations();
  } catch {
    return null;
  }
}
