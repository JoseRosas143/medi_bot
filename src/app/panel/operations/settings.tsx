import { randomUUID } from 'node:crypto';
import { weekdays, weeklyHours } from '@/lib/clinic-configuration';
import { clinicDate, formatAppointment } from '@/lib/clinic-time';
import {
  panelSettingsBlocks, panelSettingsFaqs, panelSettingsIdentity, panelSettingsTreatments, settingsPageSize,
  type SettingsFaq, type SettingsTreatment,
} from '@/lib/panel/settings';
import { DEFAULT_APPOINTMENT_MINUTES } from '@/lib/treatment-duration';
import type { PanelSearch } from '../panel-navigation';
import { settingsPage, settingsPages, type SettingsPage } from './operation-action';
import { createScheduleBlock, deleteScheduleBlock, updateClinicHours, updateClinicIdentity, updateFaq, updateTreatment } from './settings-actions';
import { OperationCard, OperationContext, OperationFeedback } from './shared';

const messages = {
  'identity-saved': { text: 'Se guardaron los nombres de la clínica y el asistente.' },
  'identity-invalid': { text: 'Escribe un nombre de hasta 60 caracteres en cada campo.', error: true },
  'hours-saved': { text: 'Horario semanal actualizado.' },
  'hours-invalid': { text: 'Indica una hora de cierre posterior a la apertura, o marca el día como cerrado.', error: true },
  'block-saved': { text: 'Bloqueo guardado para nuevas reservas y cambios de horario.' },
  'block-removed': { text: 'Se retiró el bloqueo de la agenda.' },
  'block-invalid': { text: 'Revisa el intervalo. El fin debe ser posterior al inicio y el bloqueo debe seguir vigente.', error: true },
  'treatment-saved': { text: 'Tratamiento guardado en el catálogo.' },
  'treatment-invalid': { text: 'Revisa el nombre, la descripción, el precio en MXN y la duración entre 15 y 480 minutos.', error: true },
  'treatment-duplicate': { text: 'Ya existe un tratamiento visible con ese nombre.', error: true },
  'faq-saved': { text: 'Pregunta frecuente guardada.' },
  'faq-invalid': { text: 'Escribe una pregunta de hasta 250 caracteres y una respuesta de hasta 650.', error: true },
  'faq-duplicate': { text: 'Ya existe una pregunta visible con ese texto.', error: true },
  changed: { text: 'El registro cambió o ya no está disponible. Revisa la versión actual.', error: true },
  busy: { text: 'La agenda está procesando otro cambio. Intenta de nuevo en unos segundos.', error: true },
};

type SettingsContext = { date: string; settings: Record<SettingsPage, number> };

function SettingsPager({ group, total, context }: { group: SettingsPage; total: number; context: SettingsContext }) {
  const current = context.settings[group];
  const last = Math.ceil(total / settingsPageSize);
  if (current === 1 && last <= 1) return null;
  const previous = Math.min(current - 1, Math.max(last, 1));
  const href = (page: number) => {
    const params = new URLSearchParams({ vista: 'configuracion', fecha: context.date });
    const pages = { ...context.settings, [group]: page };
    for (const key of settingsPages) if (pages[key] > 1) params.set(key, String(pages[key]));
    return `/panel?${params}#ajustes-${group}`;
  };
  return <nav className="panel-op-inline" aria-label={`Páginas de ${group}`}>
    {current > 1 && <a className="panel-button" href={href(previous)}>Anterior</a>}
    {current < last && <a className="panel-button" href={href(current + 1)}>Siguiente</a>}
    <span>{total} {group} · Página {current}</span>
  </nav>;
}

function SettingsUnavailable() {
  return <p className="panel-notice panel-notice-error">No se pudo cargar esta sección. Actualiza la página para volver a intentarlo.</p>;
}

function Visibility({ visible }: { visible?: boolean }) {
  return <label className="panel-op-field"><span>Visibilidad en WhatsApp</span>
    <select name="visibility" defaultValue={visible ? 'visible' : 'hidden'}>
      <option value="visible">Visible</option><option value="hidden">Oculto</option>
    </select>
  </label>;
}

function TreatmentEditor({ item, context }: { item?: SettingsTreatment; context: SettingsContext }) {
  return <form className="panel-op-form" action={updateTreatment.bind(null, item ?? null)}>
    <OperationContext {...context} />
    <label className="panel-op-field"><span>Nombre del tratamiento</span>
      <input name="name" defaultValue={item?.name} maxLength={250} required />
    </label>
    <label className="panel-op-field"><span>Descripción</span>
      <textarea name="description" rows={3} maxLength={600} defaultValue={item?.description ?? ''} />
    </label>
    <div className="panel-op-inline">
      <label className="panel-op-field"><span>Precio en MXN</span>
        <input type="number" name="price" min="0" step="0.01" defaultValue={item?.price} required />
      </label>
      <label className="panel-op-field"><span>Duración en minutos</span>
        <input type="number" name="duration" min="15" max="480" defaultValue={item?.duration_minutes ?? DEFAULT_APPOINTMENT_MINUTES} required />
      </label>
      {item && <Visibility visible={item.is_active} />}
    </div>
    <div className="panel-op-inline"><button className="panel-button panel-primary">Guardar tratamiento</button></div>
  </form>;
}

function FaqEditor({ item, context }: { item?: SettingsFaq; context: SettingsContext }) {
  return <form className="panel-op-form" action={updateFaq.bind(null, item ?? null)}>
    <OperationContext {...context} />
    <label className="panel-op-field"><span>Pregunta</span>
      <input name="question" maxLength={250} defaultValue={item?.question} required />
    </label>
    <label className="panel-op-field"><span>Respuesta</span>
      <textarea name="answer" rows={4} maxLength={650} defaultValue={item?.answer} required />
    </label>
    {item && <Visibility visible={item.is_active} />}
    <div className="panel-op-inline"><button className="panel-button panel-primary">Guardar pregunta</button></div>
  </form>;
}

function BlockEditor({ mode, context }: { mode: 'days' | 'hours'; context: SettingsContext }) {
  const today = clinicDate();
  return <details className="panel-op-row">
    <summary className="panel-button">{mode === 'days' ? 'Bloquear días' : 'Bloquear horas'}</summary>
    <form className="panel-op-form" action={createScheduleBlock.bind(null, randomUUID(), mode)}>
      <OperationContext {...context} />
      <div className="panel-op-inline">
        <label className="panel-op-field"><span>{mode === 'days' ? 'Primer día' : 'Fecha'}</span>
          <input name="date" type="date" min={today} required />
        </label>
        {mode === 'days' ? <label className="panel-op-field"><span>Último día (opcional)</span>
          <input name="endDate" type="date" min={today} />
        </label> : <>
          <label className="panel-op-field"><span>Desde</span><input name="opens" type="time" required /></label>
          <label className="panel-op-field"><span>Hasta</span><input name="closes" type="time" required /></label>
        </>}
      </div>
      <div className="panel-op-inline"><button className="panel-button panel-primary">Guardar bloqueo</button></div>
    </form>
  </details>;
}

export async function SettingsOperations({ date, feedback, query = {} }: { date: string; feedback?: string; query?: PanelSearch }) {
  const settings = { bloqueos: settingsPage(query.bloqueos), tratamientos: settingsPage(query.tratamientos), preguntas: settingsPage(query.preguntas) };
  const context = { date, settings };
  const [identity, hours, blocks, treatments, faqs] = await Promise.allSettled([
    panelSettingsIdentity(), weeklyHours(), panelSettingsBlocks(settings.bloqueos),
    panelSettingsTreatments(settings.tratamientos), panelSettingsFaqs(settings.preguntas),
  ]);

  return <div className="panel-op-grid">
    <OperationFeedback feedback={feedback} messages={messages} />
    <OperationCard title="Clínica y asistente" description="Estos nombres se usan en los mensajes de WhatsApp.">
      {identity.status === 'fulfilled' ? <form className="panel-op-form" action={updateClinicIdentity.bind(null, identity.value)}>
        <OperationContext {...context} />
        <div className="panel-op-inline">
          <label className="panel-op-field"><span>Nombre de la clínica</span>
            <input name="clinic" defaultValue={identity.value.clinic_name?.trim() || process.env.CLINIC_NAME || 'J R Dental'} maxLength={60} required />
          </label>
          <label className="panel-op-field"><span>Nombre del asistente</span>
            <input name="bot" defaultValue={identity.value.bot_name?.trim() || process.env.CLINIC_BOT_NAME || 'Benson'} maxLength={60} required />
          </label>
        </div>
        <div className="panel-op-inline"><button className="panel-button panel-primary">Guardar nombres</button></div>
      </form> : <SettingsUnavailable />}
    </OperationCard>
    <OperationCard title="Horario semanal" description="Los horarios se guardan por día en la zona horaria de la clínica.">
      {hours.status === 'fulfilled' ? <ul className="panel-op-list">{hours.value.map(day => <li key={day.weekday} className="panel-op-row">
        <strong>{weekdays[day.weekday]}</strong>
        <form className="panel-op-inline" aria-label={`Horario del ${weekdays[day.weekday]}`} action={updateClinicHours.bind(null, day)}>
          <OperationContext {...context} />
          <label className="panel-op-field"><span>Estado</span>
            <select name="mode" defaultValue={day.opens_at ? 'open' : 'closed'}><option value="open">Abierto</option>
              <option value="closed">Cerrado</option></select>
          </label>
          <label className="panel-op-field"><span>Apertura</span><input type="time" name="opens" defaultValue={day.opens_at?.slice(0, 5)} /></label>
          <label className="panel-op-field"><span>Cierre</span><input type="time" name="closes" defaultValue={day.closes_at?.slice(0, 5)} /></label>
          <button className="panel-button">Guardar {weekdays[day.weekday].toLocaleLowerCase('es-MX')}</button>
        </form>
      </li>)}</ul> : <SettingsUnavailable />}
    </OperationCard>
    <div id="ajustes-bloqueos">
      <OperationCard title="Bloqueos de agenda" description="Benson excluye estos horarios de nuevas reservas y cambios de cita. Al bloquear días, el último día se incluye completo.">
        <BlockEditor mode="days" context={context} />
        <BlockEditor mode="hours" context={context} />
        {blocks.status === 'fulfilled' ? <>
          {blocks.value.items.length === 0 ? <p className="panel-notice">No hay bloqueos en esta página.</p> :
            <ul className="panel-op-list">{blocks.value.items.map(block => <li className="panel-op-row" key={block.id}>
              <div><strong>{formatAppointment(block.starts_at)}</strong><p>Hasta {formatAppointment(block.ends_at)}</p></div>
              <form action={deleteScheduleBlock.bind(null, block.id)}>
                <OperationContext {...context} /><button className="panel-button">Quitar bloqueo</button>
              </form>
            </li>)}</ul>}
          <SettingsPager group="bloqueos" total={blocks.value.total} context={context} />
        </> : <SettingsUnavailable />}
      </OperationCard>
    </div>
    <div id="ajustes-tratamientos">
      <OperationCard title="Tratamientos" description="Los tratamientos visibles aparecen en el catálogo de Benson.">
        <details className="panel-op-row"><summary className="panel-button">Agregar tratamiento visible</summary><TreatmentEditor context={context} /></details>
        {treatments.status === 'fulfilled' ? <>
          {treatments.value.items.length === 0 ? <p className="panel-notice">No hay tratamientos en esta página.</p> :
            <div className="panel-op-list">{treatments.value.items.map(treatment => <details className="panel-op-row" key={treatment.id}>
              <summary><strong>{treatment.name}</strong> · {treatment.is_active ? 'Visible' : 'Oculto'}</summary>
              <TreatmentEditor item={treatment} context={context} />
            </details>)}</div>}
          <SettingsPager group="tratamientos" total={treatments.value.total} context={context} />
        </> : <SettingsUnavailable />}
      </OperationCard>
    </div>
    <div id="ajustes-preguntas">
      <OperationCard title="Preguntas frecuentes" description="Las preguntas visibles se muestran a los pacientes en WhatsApp.">
        <details className="panel-op-row"><summary className="panel-button">Agregar pregunta visible</summary><FaqEditor context={context} /></details>
        {faqs.status === 'fulfilled' ? <>
          {faqs.value.items.length === 0 ? <p className="panel-notice">No hay preguntas en esta página.</p> :
            <div className="panel-op-list">{faqs.value.items.map(faq => <details className="panel-op-row" key={faq.id}>
              <summary><strong>{faq.question}</strong> · {faq.is_active ? 'Visible' : 'Oculta'}</summary>
              <FaqEditor item={faq} context={context} />
            </details>)}</div>}
          <SettingsPager group="preguntas" total={faqs.value.total} context={context} />
        </> : <SettingsUnavailable />}
      </OperationCard>
    </div>
  </div>;
}
