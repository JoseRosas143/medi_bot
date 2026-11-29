import type { CSSProperties } from 'react';
import { CLINIC_TIMEZONE, clinicInstant, nextDate } from '@/lib/clinic-time';
import { clinicOnlineBookingEnabled, publicBookingDate, publicBookingRange, publicClinicProfile, type PublicService } from '@/lib/clinic-public';
import { clinicWebsiteThemes, defaultClinicWebsiteSettings, type ClinicWebsiteSection, type ClinicWebsiteSettings } from '@/lib/clinic-website-model';
import { BookingForm } from './booking-form';

type Search = Record<string, string | string[] | undefined>;
type Hours = { weekday: number; opens_at: string | null; closes_at: string | null }[];
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const themeLabels = { olivo: 'Olivo', brisa: 'Brisa', atelier: 'Atelier' };
const time = new Intl.DateTimeFormat('es-MX', { timeZone: CLINIC_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const demoServices: PublicService[] = [
  { id: 1, name: 'Limpieza dental', description: 'Una visita para revisar y limpiar los dientes con el equipo de la clínica.', duration_minutes: 45 },
  { id: 2, name: 'Consulta de seguimiento', description: 'Revisa con tu dentista cómo va tu tratamiento en curso.', duration_minutes: 30 },
  { id: 3, name: 'Revisión dental', description: 'Habla con el equipo sobre tus dudas y el cuidado de tu salud bucal.', duration_minutes: 45 },
];

const demoWebsite: ClinicWebsiteSettings = {
  ...defaultClinicWebsiteSettings(),
  about: {
    title: 'Conoce nuestra clínica',
    body: 'En Clínica Olivo, la primera visita empieza con una conversación. El equipo dental escucha tus dudas, revisa tu salud bucal y te explica las opciones antes de que decidas cómo continuar.',
    imageUrl: '',
  },
  sections: [{
    id: '27d79354-540f-4e67-8bea-4c869e71799b', title: 'Prepara tu primera visita',
    body: 'Si ya tienes radiografías recientes o un plan de tratamiento, puedes llevarlos a tu consulta. Reserva un horario para conversar con el equipo sobre tus dudas.',
    imageUrl: '', ctaLabel: 'Ver horarios', ctaUrl: '#agendar', enabled: true, position: 'beforeBooking',
  }, {
    id: '6b001daf-9ed2-4bf1-a06a-c51c0cb04d30', title: '¿Necesitas cambiar tu cita?',
    body: 'Abre la conversación de confirmación en WhatsApp y elige «Mis citas» para consultar tus opciones.',
    imageUrl: '', ctaLabel: '', ctaUrl: '', enabled: true, position: 'afterVisit',
  }],
};

const demoHours = days.map((_, weekday) => ({ weekday, opens_at: weekday > 0 && weekday < 6 ? '09:00' : null,
  closes_at: weekday > 0 && weekday < 6 ? '18:00' : null }));

function siteHref(base: string, search: { tema?: string; servicio?: string; fecha?: string }, anchor?: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) params.set(key, value);
  return `${base}${params.size ? `?${params}` : ''}${anchor ? `#${anchor}` : ''}`;
}

function SiteIcon({ name }: { name: 'chat' | 'treatment' | 'map' }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {name === 'chat' ? <><path d="M20.7 11.3a8.7 8.7 0 0 1-8.7 8.7c-1.4 0-2.8-.4-4-.9L3 20.5l1.3-4.9A8.7 8.7 0 1 1 20.7 11.3Z" /><path d="M8 10c1 2.5 2.7 4.2 5 5l1.5-1.4 2 .9" /></>
      : name === 'map' ? <><path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></>
      : <path d="M12 5.4c-1.5-1.6-6.5-3-7.1 1.8-.4 3.4 1.9 5 2.2 8.1.3 2.6.9 4.2 2 4.2 1.2 0 1.1-5.4 2.9-5.4s1.7 5.4 2.9 5.4c1.1 0 1.7-1.6 2-4.2.3-3.1 2.6-4.7 2.2-8.1-.6-4.8-5.6-3.4-7.1-1.8Zm0 0 2.4 1.3" />}
  </svg>;
}

async function liveProfile() {
  const base = publicClinicProfile();
  try {
    const [{ clinicIdentity, weeklyHours }, { supabaseAdmin }] = await Promise.all([
      import('@/lib/clinic-configuration'), import('@/lib/supabase'),
    ]);
    const [identity, hours, services] = await Promise.allSettled([
      clinicIdentity(), weeklyHours(), supabaseAdmin.from('treatments').select('id,name,description,duration_minutes')
        .eq('is_active', true).order('name').limit(50).throwOnError(),
    ]);
    return {
      profile: { ...base, name: process.env.CLINIC_PUBLIC_NAME?.trim() || (identity.status === 'fulfilled' ? identity.value.clinic : base.name) },
      services: (services.status === 'fulfilled' ? services.value.data ?? [] : []) as PublicService[],
      hours: hours.status === 'fulfilled' ? hours.value : [],
    };
  } catch {
    return { profile: base, services: [], hours: [] };
  }
}

async function readSlots(date: string, duration: number | undefined, demo: boolean): Promise<{ starts: string[]; error: boolean }> {
  if (demo) {
    const starts = ['09:00', '10:30', '12:15', '16:00'].map(hour => clinicInstant(date, hour).toISOString())
      .filter(start => Date.parse(start) > Date.now());
    return { starts, error: false };
  }
  try {
    const [{ getAvailableSlots }, { DEFAULT_APPOINTMENT_MINUTES }] = await Promise.all([
      import('@/lib/calendar'), import('@/lib/treatment-duration'),
    ]);
    const result = await getAvailableSlots(date, (duration ?? DEFAULT_APPOINTMENT_MINUTES) * 60_000);
    return { starts: result.slots.map(slot => slot.start), error: false };
  } catch {
    return { starts: [], error: true };
  }
}

function Directions({ address, map, embed, hours, whatsapp, demo }: {
  address: string; map: string | null; embed: string; hours: Hours; whatsapp: string | null; demo: boolean;
}) {
  return <section id="visitanos" className="clinic-section clinic-visits">
    <div><h2>Visítanos</h2>
      {address && <p>{address}</p>}
      <div className="clinic-links">
        {map && <a href={map} target="_blank" rel="noopener noreferrer">Cómo llegar <span aria-hidden="true">↗</span></a>}
        {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">Escribir a recepción <span aria-hidden="true">↗</span></a>}
      </div>
      {hours.length > 0 && <><h3>Horario de atención</h3><dl className="clinic-hours">
      {[...hours].sort((left, right) => ((left.weekday + 6) % 7) - ((right.weekday + 6) % 7)).map(day => <div key={day.weekday}>
        <dt>{days[day.weekday]}</dt><dd>{day.opens_at && day.closes_at ? `${day.opens_at.slice(0, 5)}–${day.closes_at.slice(0, 5)}` : 'Cerrado'}</dd>
      </div>)}
      </dl></>}
    </div>
    {embed ? <div className="clinic-map"><iframe src={embed} title="Ubicación de la clínica en Google Maps" loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></div> : demo && <div className="clinic-map clinic-map-demo">
      <SiteIcon name="map" /><p>Mapa de ubicación</p><small>Vista de ejemplo</small>
    </div>}
  </section>;
}

function ClinicChat({ whatsapp, demo }: { whatsapp: string | null; demo: boolean }) {
  if (!whatsapp && !demo) return null;
  return <details className="clinic-chat">
    <summary aria-label="Hablar con la clínica por WhatsApp" title="WhatsApp de la clínica"><SiteIcon name="chat" /></summary>
    <div className="clinic-chat-panel">
      <strong>WhatsApp de la clínica</strong>
      <p>{demo ? 'En la página publicada, aquí abre el chat de la clínica.' : 'Pregunta por servicios, disponibilidad o tu próxima cita.'}</p>
      {whatsapp && <a className="clinic-button" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent('Hola, quisiera información sobre la clínica.')}`}
        target="_blank" rel="noopener noreferrer">Abrir WhatsApp <span aria-hidden="true">↗</span></a>}
    </div>
  </details>;
}

function ExtraSection({ section }: { section: ClinicWebsiteSection }) {
  return <section className="clinic-section clinic-extra" id={`seccion-${section.id}`}>
    <div className="clinic-feature">
      <div><h2>{section.title}</h2><p>{section.body}</p>{section.ctaLabel && section.ctaUrl &&
        <a className="clinic-button clinic-button-outline" href={section.ctaUrl}>{section.ctaLabel}</a>}</div>
      {section.imageUrl && <img src={section.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </div>
  </section>;
}

export async function ClinicSite({ search, demo = false }: { search: Search; demo?: boolean }) {
  const [{ profile, services, hours }, website] = demo
    ? [{ profile: publicClinicProfile(true), services: demoServices, hours: demoHours }, demoWebsite] as const
    : await Promise.all([liveProfile(), import('@/lib/clinic-website').then(async module => (await module.loadClinicWebsite()).settings)]);
  const base = demo ? '/clinica/demo' : '/clinica';
  const theme = (demo && clinicWebsiteThemes.find(value => value === search.tema)) || website.theme;
  const enabled = demo || clinicOnlineBookingEnabled();
  const hasAbout = Boolean(website.about.title && website.about.body);
  const sections = website.sections.filter(section => section.enabled);
  const hasVisit = Boolean(profile.address || profile.whatsapp || profile.map || hours.length || website.mapEmbedUrl);
  const { today, last } = publicBookingRange();
  const date = (typeof search.fecha === 'string' && publicBookingDate(search.fecha)) || (demo ? nextDate(today) : today);
  const selected = typeof search.servicio === 'string' ? services.find(service => String(service.id) === search.servicio) : undefined;
  const service = selected ? String(selected.id) : 'valoracion';
  const siteSearch = { tema: demo ? theme : undefined, fecha: date, servicio: service };
  const { starts, error } = enabled ? await readSlots(date, selected?.duration_minutes, demo) : { starts: [], error: false };
  const customStyle = profile.accent ? { '--clinic-custom-accent': profile.accent } as CSSProperties : undefined;
  return <div className="clinic-site" data-theme={theme} style={customStyle}>
    <a className="clinic-skip" href="#contenido-clinica">Ir al contenido</a>
    <header className="clinic-header">
      <div className="clinic-container clinic-header-inner">
        <a href={siteHref(base, { tema: siteSearch.tema })} className="clinic-brand">
          {profile.logo ? <img src={profile.logo} alt="" width="44" height="44" referrerPolicy="no-referrer" /> : <span aria-hidden="true" className="clinic-mark">✳</span>}
          <strong>{profile.name}</strong>
        </a>
        <nav aria-label="Menú principal">
          {hasAbout && <a href="#acerca-de">Acerca de</a>}
          {services.length > 0 && <a href="#servicios">Servicios</a>}
          {hasVisit && <a href="#visitanos">Visítanos</a>}
          <a className="clinic-button" href="#agendar">Agendar cita</a>
        </nav>
      </div>
    </header>
    <main id="contenido-clinica" className="clinic-container">
      {demo && <nav className="clinic-theme-picker" aria-label="Temas de demostración">
        <span>Probar tema</span>{clinicWebsiteThemes.map(option => <a key={option} href={siteHref(base, { ...siteSearch, tema: option })}
          aria-current={option === theme ? 'page' : undefined}>{themeLabels[option]}</a>)}
      </nav>}
      <section className="clinic-hero" aria-labelledby="clinic-title">
        <div className="clinic-hero-copy">
          {demo && <p className="clinic-demo">Demostración · Clínica ficticia</p>}
          <h1 id="clinic-title">{profile.headline}</h1>
          <p>{profile.description}</p>
          <a href="#agendar" className="clinic-button">Ver horarios <span aria-hidden="true">↗</span></a>
        </div>
        <figure>
          <img src={profile.hero || '/clinica/consultorio.webp'} alt={profile.hero ? `Instalaciones de ${profile.name}` : 'Ilustración de un consultorio dental'}
            width="1320" height="880" fetchPriority="high" referrerPolicy="no-referrer" />
          {!profile.hero && <figcaption>Imagen ilustrativa</figcaption>}
        </figure>
      </section>
      {hasAbout && <section className="clinic-section clinic-about" id="acerca-de" aria-labelledby="clinic-about-title">
        <div className="clinic-feature">
          <div><h2 id="clinic-about-title">{website.about.title}</h2><p>{website.about.body}</p></div>
          {website.about.imageUrl && <img src={website.about.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        </div>
      </section>}
      {services.length > 0 && <section id="servicios" className="clinic-section">
        <h2>Servicios dentales</h2>
        <ul className="clinic-services">{services.map(item => <li key={item.id}>
          <span className="clinic-service-icon"><SiteIcon name="treatment" /></span>
          <h3>{item.name}</h3>{item.description && <p>{item.description}</p>}
          <a href={siteHref(base, { ...siteSearch, servicio: String(item.id) }, 'agendar')} aria-label={`Ver horarios para ${item.name}`}>Ver horarios <span aria-hidden="true">↗</span></a>
        </li>)}</ul>
      </section>}
      {sections.filter(section => section.position === 'beforeBooking').map(section => <ExtraSection key={section.id} section={section} />)}
      <section id="agendar" className="clinic-section clinic-booking">
        <div>
          <h2>Agenda tu cita</h2>
          <p>{enabled ? 'Elige un servicio y un horario. Confirma los datos de tu cita con el asistente por WhatsApp.'
            : 'Por ahora, consulta la disponibilidad con el equipo de recepción.'}</p>
        </div>
        {enabled ? <div className="clinic-selection">
          <form action={`${base}#agendar`} method="get" className="clinic-date-form">
            {demo && <input type="hidden" name="tema" value={theme} />}
            <label>Servicio<select name="servicio" defaultValue={service}>
              <option value="valoracion">Consulta de valoración</option>
              {services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <label>Fecha<input type="date" name="fecha" min={today} max={last} defaultValue={date} required /></label>
            <button className="clinic-button clinic-button-outline" type="submit">Consultar</button>
          </form>
          {starts.length > 0 ? <BookingForm key={`${service}-${date}`} demo={demo} date={date} service={service}
            slots={starts.map(value => ({ value, label: time.format(new Date(value)) }))} />
            : <p className="clinic-empty" role="status">{error ? 'No se pudo consultar la agenda. Intenta nuevamente.' : 'No hay horarios disponibles para esta fecha.'}</p>}
        </div> : profile.whatsapp && <a className="clinic-button" href={`https://wa.me/${profile.whatsapp}`} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>}
      </section>
      {hasVisit && <Directions address={profile.address} map={profile.map} embed={website.mapEmbedUrl} hours={hours} whatsapp={profile.whatsapp} demo={demo} />}
      {sections.filter(section => section.position === 'afterVisit').map(section => <ExtraSection key={section.id} section={section} />)}
    </main>
    <footer className="clinic-container clinic-footer"><strong>{profile.name}</strong>
      {(profile.privacy || website.termsUrl || website.cancellationUrl) && <nav aria-label="Información legal">
        {profile.privacy && <a href={profile.privacy} target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>}
        {website.termsUrl && <a href={website.termsUrl} target="_blank" rel="noopener noreferrer">Términos y condiciones</a>}
        {website.cancellationUrl && <a href={website.cancellationUrl} target="_blank" rel="noopener noreferrer">Política de cancelación</a>}
      </nav>}
    </footer>
    <ClinicChat whatsapp={profile.whatsapp} demo={demo} />
  </div>;
}
