import 'server-only';

// Keeping these lookups out of the ordinary WhatsApp path also lets the bot
// continue operating while an installation is waiting for its migration.
export async function getClinicModules() {
  try {
    const { clinicModules, getClinicMode } = await import('@/lib/clinic-modules');
    return clinicModules(await getClinicMode());
  } catch {
    return { publicPage: false, receptionPanel: false };
  }
}
