import { clinicInstant, nextDate } from '@/lib/clinic-time';
import type { PanelAppointment, PanelData, PanelSection } from '@/lib/panel/data';
import { Dashboard } from '../dashboard';
import { panelSelection, type PanelSearch } from '../panel-navigation';

const available = <T,>(data: T): PanelSection<T> => ({ data, error: false });

function demoData(today: string, date: string): PanelData {
  const at = (day: string, time: string) => clinicInstant(day, time).toISOString();
  const appointment = (id: string, patientName: string, service: string, start: string, end: string,
    status: PanelAppointment['status']): PanelAppointment => ({
    id, patientName, service, startAt: at(date, start), endAt: at(date, end), status,
  });
  const appointments: PanelAppointment[] = date === today ? [
    appointment('demo-1', 'María González', 'Limpieza dental', '09:00', '09:45', 'confirmed'),
    appointment('demo-2', 'Ricardo Pérez', 'Consulta de valoración', '10:30', '11:15', 'scheduled'),
    appointment('demo-3', 'Laura Castillo', 'Control de ortodoncia', '12:00', '12:45', 'confirmed'),
    appointment('demo-4', 'Fernando Vargas', 'Extracción dental', '16:00', '16:45', 'scheduled'),
  ] : date === nextDate(today) ? [
    appointment('demo-5', 'Ana Sánchez', 'Consulta general', '11:00', '11:45', 'scheduled'),
  ] : [];

  return {
    identity: available({ clinic: 'Clínica dental', bot: 'Benson' }),
    appointments: available(appointments),
    reminders: available({ 'demo-1': 'delivered', 'demo-2': 'accepted', 'demo-3': 'delivered' }),
    waitlist: available({ total: 2, items: [
      { id: 'demo-wait-1', patientName: 'Ana Sánchez', status: 'waiting',
        originalStart: at(nextDate(today, 3), '11:00'), requestedAt: at(today, '08:00') },
      { id: 'demo-wait-2', patientName: 'Daniel López', status: 'waiting',
        originalStart: at(nextDate(today, 4), '16:00'), requestedAt: at(today, '08:10') },
    ] }),
    tasks: available({ total: 2, items: [
      { id: 2, title: 'Confirmar cita', status: 'pending', reminderAt: at(today, '10:30') },
      { id: 1, title: 'Revisar inventario de guantes', status: 'pending', reminderAt: null },
    ] }),
  };
}

export default async function PanelDemo({ searchParams }: { searchParams: Promise<PanelSearch> }) {
  const selection = panelSelection(await searchParams, true);
  return <Dashboard {...selection} listPage={1} data={demoData(selection.today, selection.date)} demo />;
}
