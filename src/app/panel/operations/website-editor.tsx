'use client';

import { useActionState, useState } from 'react';
import {
  clinicWebsiteLimits, clinicWebsiteThemes, maxClinicWebsiteSections, type ClinicWebsiteSection, type ClinicWebsiteSettings,
} from '@/lib/clinic-website-model';
import { publishClinicWebsite } from './website-actions';

const themes = {
  olivo: { title: 'Olivo', description: 'Calma editorial, verde y tonos naturales.' },
  brisa: { title: 'Brisa', description: 'Luminosa y limpia, con azules y tipografía moderna.' },
  atelier: { title: 'Atelier', description: 'Editorial y cálida, con rosa, ciruela y fotografía amplia.' },
};

export function WebsiteEditor({ settings, revision }: { settings: ClinicWebsiteSettings; revision: string | null }) {
  const [draft, setDraft] = useState(settings);
  const [newSection, setNewSection] = useState<string>();
  const [state, publish, pending] = useActionState(publishClinicWebsite, { status: 'ready', revision });

  function patchSection(id: string, fields: Partial<ClinicWebsiteSection>) {
    setDraft(current => ({ ...current, sections: current.sections.map(section => section.id === id ? { ...section, ...fields } : section) }));
  }

  function moveSection(index: number, direction: -1 | 1) {
    setDraft(current => {
      const sections = [...current.sections];
      const destination = index + direction;
      if (destination < 0 || destination >= sections.length) return current;
      [sections[index], sections[destination]] = [sections[destination], sections[index]];
      return { ...current, sections };
    });
  }

  function addSection() {
    const section: ClinicWebsiteSection = {
      id: crypto.randomUUID(), title: '', body: '', imageUrl: '', ctaLabel: '', ctaUrl: '', enabled: true, position: 'beforeBooking',
    };
    setNewSection(section.id);
    setDraft(current => current.sections.length >= maxClinicWebsiteSections ? current : { ...current, sections: [...current.sections, section] });
  }

  const feedback = state.status === 'saved' ? 'Cambios publicados en la página de la clínica.' : 'message' in state ? state.message : null;

  return <form className="panel-op-form website-editor" action={publish}>
    <input type="hidden" name="website" value={JSON.stringify(draft)} />
    <fieldset disabled={pending}>
      <legend>Tema del sitio</legend>
      <div className="website-theme-options">{clinicWebsiteThemes.map(option => <div className="website-theme-option" data-theme={option} key={option}>
        <label><input type="radio" name="tema" checked={draft.theme === option} onChange={() => setDraft(current => ({ ...current, theme: option }))} />
          <span><strong>{themes[option].title}</strong><small>{themes[option].description}</small></span></label>
        <a href={`/clinica/demo?tema=${option}`} target="_blank" rel="noreferrer" aria-label={`Vista previa de ${themes[option].title}`}>Vista previa ↗</a>
      </div>)}</div>
    </fieldset>
    <fieldset className="website-fields" disabled={pending}>
      <legend>Acerca de la clínica</legend>
      <label className="panel-op-field">Título
        <input value={draft.about.title} maxLength={clinicWebsiteLimits.title} onChange={event => setDraft({ ...draft, about: { ...draft.about, title: event.target.value } })} />
      </label>
      <label className="panel-op-field">Presentación de la clínica y del equipo dental
        <textarea value={draft.about.body} rows={4} maxLength={clinicWebsiteLimits.aboutBody} onChange={event => setDraft({ ...draft, about: { ...draft.about, body: event.target.value } })} />
      </label>
      <label className="panel-op-field">Enlace de la foto (opcional)
        <input inputMode="url" value={draft.about.imageUrl} maxLength={clinicWebsiteLimits.url} onChange={event => setDraft({ ...draft, about: { ...draft.about, imageUrl: event.target.value } })} />
      </label>
    </fieldset>
    <fieldset className="website-fields" disabled={pending}>
      <legend>Secciones adicionales</legend>
      <p>Puedes mostrar cada sección antes de la reserva o al final de la página.</p>
      {draft.sections.map((section, index) => <details className="website-section-editor" key={section.id} open={section.id === newSection ? true : undefined}>
        <summary>{section.title || `Sección ${index + 1}`}{section.enabled ? '' : ' · Oculta'}</summary>
        <div className="website-fields">
          <label className="panel-op-inline"><input type="checkbox" checked={section.enabled} onChange={event => patchSection(section.id, { enabled: event.target.checked })} /> Mostrar esta sección</label>
          <label className="panel-op-field">Ubicación en la página
            <select value={section.position} onChange={event => patchSection(section.id, { position: event.target.value === 'afterVisit' ? 'afterVisit' : 'beforeBooking' })}>
              <option value="beforeBooking">Antes de agendar</option><option value="afterVisit">Después de ubicación y contacto</option>
            </select>
          </label>
          <label className="panel-op-field">Título
            <input value={section.title} maxLength={clinicWebsiteLimits.title} onChange={event => patchSection(section.id, { title: event.target.value })} />
          </label>
          <label className="panel-op-field">Contenido
            <textarea value={section.body} rows={4} maxLength={clinicWebsiteLimits.sectionBody} onChange={event => patchSection(section.id, { body: event.target.value })} />
          </label>
          <label className="panel-op-field">Enlace de la imagen (opcional)
            <input inputMode="url" value={section.imageUrl} maxLength={clinicWebsiteLimits.url} onChange={event => patchSection(section.id, { imageUrl: event.target.value })} />
          </label>
          <label className="panel-op-field">Texto del botón (opcional)
            <input value={section.ctaLabel} maxLength={clinicWebsiteLimits.ctaLabel} onChange={event => patchSection(section.id, { ctaLabel: event.target.value })} />
          </label>
          <label className="panel-op-field">Destino del botón
            <input inputMode="url" value={section.ctaUrl} maxLength={clinicWebsiteLimits.url} placeholder="#agendar o https://…" onChange={event => patchSection(section.id, { ctaUrl: event.target.value })} />
          </label>
          <div className="panel-op-inline">
            <button className="panel-button" type="button" disabled={index === 0} onClick={() => moveSection(index, -1)}>Subir</button>
            <button className="panel-button" type="button" disabled={index === draft.sections.length - 1} onClick={() => moveSection(index, 1)}>Bajar</button>
            <button className="panel-button" type="button" onClick={() => setDraft(current => ({ ...current, sections: current.sections.filter(item => item.id !== section.id) }))}>Quitar sección</button>
          </div>
        </div>
      </details>)}
      <div className="panel-op-inline">
        <button className="panel-button" type="button" onClick={addSection} disabled={draft.sections.length >= maxClinicWebsiteSections}>Agregar sección</button>
        <small>{draft.sections.length} de {maxClinicWebsiteSections} secciones</small>
      </div>
    </fieldset>
    <fieldset className="website-fields" disabled={pending}>
      <legend>Ubicación y enlaces</legend>
      <label className="panel-op-field">Enlace de inserción de Google Maps
        <input inputMode="url" value={draft.mapEmbedUrl} maxLength={clinicWebsiteLimits.mapEmbedUrl} placeholder="https://www.google.com/maps/embed?…"
          onChange={event => setDraft({ ...draft, mapEmbedUrl: event.target.value })} />
      </label>
      <label className="panel-op-field">Términos y condiciones
        <input inputMode="url" value={draft.termsUrl} maxLength={clinicWebsiteLimits.url} onChange={event => setDraft({ ...draft, termsUrl: event.target.value })} />
      </label>
      <label className="panel-op-field">Política de cancelación
        <input inputMode="url" value={draft.cancellationUrl} maxLength={clinicWebsiteLimits.url} onChange={event => setDraft({ ...draft, cancellationUrl: event.target.value })} />
      </label>
    </fieldset>
    <div className="panel-op-inline">
      <button className="panel-button panel-primary" disabled={pending || state.status === 'stale'} type="submit">{pending ? 'Publicando…' : 'Publicar cambios'}</button>
      {state.status === 'stale' && <a href="/panel?vista=sitio-web" className="panel-button">Recargar editor</a>}
    </div>
    {feedback && <p className={`panel-op-feedback${state.status === 'saved' ? '' : ' panel-notice-error'}`} role={state.status === 'saved' ? 'status' : 'alert'}>{feedback}</p>}
  </form>;
}
