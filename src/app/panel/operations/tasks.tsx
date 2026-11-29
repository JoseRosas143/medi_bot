import { randomUUID } from 'node:crypto';
import type { ReactNode } from 'react';
import { CLINIC_TIMEZONE, clinicDate, formatAppointment } from '@/lib/clinic-time';
import { clinicTaskRemindersEnabled, type TaskReminderState } from '@/lib/clinic-tasks';
import type { PanelData } from '@/lib/panel/data';
import { changePanelTaskReminder, closePanelTask, createPanelTask } from './task-actions';
import { OperationCard, OperationContext, OperationFeedback } from './shared';

const messages = {
  'task-created': { text: 'Pendiente guardado.' },
  'task-completed': { text: 'Pendiente completado.' },
  'task-withdrawn': { text: 'Pendiente retirado de la lista.' },
  'reminder-saved': { text: 'Se guardó el horario del recordatorio.' },
  'confirm-task': { text: 'Confirma que deseas retirar el pendiente.', error: true },
  invalid_description: { text: 'Escribe una descripción de hasta 1,500 caracteres.', error: true },
  invalid_schedule: { text: 'Elige una fecha y hora futuras para el recordatorio.', error: true },
  invalid_task: { text: 'El pendiente seleccionado no es válido.', error: true },
  unavailable: { text: 'El pendiente cambió, se cerró o su aviso está en curso. Revisa la lista actual.', error: true },
};

const states: Record<TaskReminderState, string> = {
  scheduled: 'Programado', sending: 'Enviando', accepted: 'Aceptado por WhatsApp', delivered: 'Entregado',
  rejected: 'Rechazado por WhatsApp', failed: 'Entrega fallida', uncertain: 'Sin confirmación de envío',
};

const localHour = new Intl.DateTimeFormat('es-MX', {
  timeZone: CLINIC_TIMEZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});

function ReminderInput({ value, required = false }: { value?: string | null; required?: boolean }) {
  const now = new Date();
  const minimum = `${clinicDate(now)}T${localHour.format(now)}`;
  const initial = value && Date.parse(value) > now.getTime() ? `${clinicDate(new Date(value))}T${localHour.format(new Date(value))}` : '';
  return <label className="panel-op-field">
    <span>{required ? 'Fecha y hora del aviso' : 'Recordatorio (opcional)'}</span>
    <input type="datetime-local" name="reminder" min={minimum} defaultValue={initial} required={required} />
  </label>;
}

export async function TasksOperations({ date, taskPage = 1, data, feedback, children }: {
  date: string;
  taskPage?: number;
  data: PanelData['tasks'];
  feedback?: string;
  children?: ReactNode;
}) {
  const remindersEnabled = await clinicTaskRemindersEnabled().catch(() => null);
  return <div className="panel-op-grid">
    <OperationFeedback feedback={feedback} messages={messages} />
    <OperationCard title="Anotar pendiente" description="Los avisos se programan con la hora local de la clínica.">
      {remindersEnabled === false && <p className="panel-notice">Puedes programar avisos. El envío por WhatsApp está pendiente de activación.</p>}
      {remindersEnabled === null && <p className="panel-notice">No se pudo comprobar si está activo el envío de avisos por WhatsApp.</p>}
      <form className="panel-op-form" action={createPanelTask.bind(null, randomUUID())}>
        <OperationContext date={date} />
        <label className="panel-op-field"><span>Descripción</span>
          <textarea name="description" rows={3} maxLength={1500} required />
        </label>
        <ReminderInput />
        <div className="panel-op-inline"><button className="panel-button panel-primary">Guardar pendiente</button></div>
      </form>
    </OperationCard>
    <OperationCard title="Pendientes abiertos">
      {data.error ? <p className="panel-notice panel-notice-error">No se pudo cargar la lista de pendientes.</p>
        : !data.data.items.length ? <p className="panel-notice">No hay pendientes en esta página.</p>
          : <ul className="panel-op-list">{data.data.items.map(task => <li className="panel-op-row" key={task.id}>
            <div><strong>#{task.id} · {task.title}</strong>
              <p>{task.reminderAt ? `${task.reminderState ? states[task.reminderState] : 'Aviso'} · ${formatAppointment(task.reminderAt)}` : 'Sin recordatorio'}</p>
            </div>
            <div className="panel-op-inline">
              <form action={closePanelTask.bind(null, task.id, false)}>
                <OperationContext date={date} taskPage={taskPage} />
                <button className="panel-button" disabled={task.reminderState === 'sending'}>Completar</button>
              </form>
              <details>
                <summary className="panel-button">{task.reminderAt ? 'Cambiar aviso' : 'Programar aviso'}</summary>
                <form className="panel-op-form" action={changePanelTaskReminder.bind(null, task.id, task.reminderAt)}>
                  <OperationContext date={date} taskPage={taskPage} />
                  <ReminderInput value={task.reminderAt} required />
                  <button className="panel-button panel-primary" disabled={task.reminderState === 'sending'}>Guardar aviso</button>
                </form>
              </details>
              <details>
                <summary className="panel-button">Retirar</summary>
                <form className="panel-op-form" action={closePanelTask.bind(null, task.id, true)}>
                  <OperationContext date={date} taskPage={taskPage} />
                  <label><input name="confirmWithdraw" type="checkbox" value="yes" required /> Confirmo retirar el pendiente y cancelar el aviso pendiente de envío.</label>
                  <button className="panel-button" disabled={task.reminderState === 'sending'}>Retirar pendiente #{task.id}</button>
                </form>
              </details>
            </div>
          </li>)}</ul>}
      {children}
    </OperationCard>
  </div>;
}
