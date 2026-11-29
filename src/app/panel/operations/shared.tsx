import type { ReactNode } from 'react';
import { settingsPages, type SettingsPage } from './operation-action';

export function OperationContext({ date, taskPage, settings }: {
  date: string; taskPage?: number; settings?: Record<SettingsPage, number>;
}) {
  return <>
    <input type="hidden" name="viewDate" value={date} />
    {taskPage && taskPage > 1 ? <input type="hidden" name="taskPage" value={taskPage} /> : null}
    {settings && settingsPages.filter(key => settings[key] > 1).map(key =>
      <input key={key} type="hidden" name={key} value={settings[key]} />)}
  </>;
}

export function OperationFeedback({ feedback, messages }: {
  feedback?: string;
  messages: Record<string, { text: string; error?: boolean }>;
}) {
  if (!feedback) return null;
  const message = feedback === 'error' ? { text: 'Hubo un problema al guardar. Actualiza la página antes de volver a intentarlo.', error: true }
    : Object.hasOwn(messages, feedback) ? messages[feedback] : null;
  return message ? <p role={message.error ? 'alert' : 'status'}
    className={`panel-op-feedback${message.error ? ' panel-notice-error' : ''}`}>{message.text}</p> : null;
}

export function OperationCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="panel-card panel-op">
    <header className="panel-card-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></header>
    <div className="panel-card-content">{children}</div>
  </section>;
}
