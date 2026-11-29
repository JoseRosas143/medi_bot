import type { CSSProperties } from 'react';
import { CLINIC_TIMEZONE, clinicInstant, nextDate } from '@/lib/clinic-time';
import { clinicOnlineBookingEnabled, publicBookingDate, publicBookingRange, publicClinicProfile, type PublicService } from '@/lib/clinic-public';
import { BookingForm } from './booking-form';

type Search = Record<string, string | string[] | undefined>;
type Hours = { weekday: number; opens_at: string | null; closes_at: string | null }[];
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const time = new Intl.DateTimeFormat('es-MX', { timeZone: CLINIC_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const demoServices: PublicService[] = [
  { id: 1, name: 'Limpieza dental', description: 'Una visita para revisar y limpiar los dientes con el equipo de la clínica.', duration_minutes: 45 },
  { id: 2, name: 'Consulta de seguimiento', description: 'Revisa con tu dentista cómo va tu tratamiento en curso.', duration_minutes: 30 },
  { id: 3, name: 'Revisión dental', description: 'Habla con el equipo sobre tus dudas y el cuidado de tu salud bucal.', duration_minutes: 45 },
];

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

function Directions({ address, map, hours, whatsapp }: { address: string; map: string | null; hours: Hours; whatsapp: string | null }) {
  return <section id="visitanos" className="clinic-section clinic-visits">
    <div><h2>Visítanos</h2>
      {address && <p>{address}</p>}
      <div className="clinic-links">
        {map && <a href={map} target="_blank" rel="noopener noreferrer">Cómo llegar <span aria-hidden="true">↗</span></a>}
        {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">Escribir a recepción <span aria-hidden="true">↗</span></a>}
      </div>
    </div>
    {hours.length > 0 && <div><h3>Horario de atención</h3><dl className="clinic-hours">
      {[...hours].sort((left, right) => ((left.weekday + 6) % 7) - ((right.weekday + 6) % 7)).map(day => <div key={day.weekday}>
        <dt>{days[day.weekday]}</dt><dd>{day.opens_at && day.closes_at ? `${day.opens_at.slice(0, 5)}–${day.closes_at.slice(0, 5)}` : 'Cerrado'}</dd>
      </div>)}
    </dl></div>}
  </section>;
}

export async function ClinicSite({ search, demo = false }: { search: Search; demo?: boolean }) {
  const { profile, services, hours } = demo ? { profile: publicClinicProfile(true), services: demoServices, hours: [] } : await liveProfile();
  const base = demo ? '/clinica/demo' : '/clinica';
  const enabled = demo || clinicOnlineBookingEnabled();
  const hasVisit = Boolean(profile.address || profile.whatsapp || profile.map || hours.length);
  const { today, last } = publicBookingRange();
  const date = (typeof search.fecha === 'string' && publicBookingDate(search.fecha)) || (demo ? nextDate(today) : today);
  const selected = typeof search.servicio === 'string' ? services.find(service => String(service.id) === search.servicio) : undefined;
  const service = selected ? String(selected.id) : 'valoracion';
  const { starts, error } = enabled ? await readSlots(date, selected?.duration_minutes, demo) : { starts: [], error: false };
  return <div className="clinic-site" style={{ '--clinic-accent': profile.accent } as CSSProperties}>
    <a className="clinic-skip" href="#contenido-clinica">Ir al contenido</a>
    <header className="clinic-header">
      <div className="clinic-container clinic-header-inner">
        <a href={base} className="clinic-brand">
          {profile.logo ? <img src={profile.logo} alt="" width="44" height="44" referrerPolicy="no-referrer" /> : <span aria-hidden="true" className="clinic-mark">✳</span>}
          <strong>{profile.name}</strong>
        </a>
        <nav aria-label="Menú principal">
          {services.length > 0 && <a href="#servicios">Servicios</a>}
          {hasVisit && <a href="#visitanos">Visítanos</a>}
          <a className="clinic-button" href="#agendar">Agendar cita</a>
        </nav>
      </div>
    </header>
    <main id="contenido-clinica" className="clinic-container">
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
      {services.length > 0 && <section id="servicios" className="clinic-section">
        <h2>Servicios dentales</h2>
        <ul className="clinic-services">{services.map(item => <li key={item.id}>
          <h3>{item.name}</h3>{item.description && <p>{item.description}</p>}
          <a href={`${base}?servicio=${item.id}#agendar`} aria-label={`Ver horarios para ${item.name}`}>Ver horarios <span aria-hidden="true">↗</span></a>
        </li>)}</ul>
      </section>}
      <section id="agendar" className="clinic-section clinic-booking">
        <div>
          <h2>Agenda tu cita</h2>
          <p>{enabled ? 'Elige un servicio y un horario. Confirma los datos de tu cita con el asistente por WhatsApp.'
            : 'Por ahora, consulta la disponibilidad con el equipo de recepción.'}</p>
        </div>
        {enabled ? <div className="clinic-selection">
          <form action={`${base}#agendar`} method="get" className="clinic-date-form">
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
      {hasVisit && <Directions address={profile.address} map={profile.map} hours={hours} whatsapp={profile.whatsapp} />}
    </main>
    <footer className="clinic-container clinic-footer"><strong>{profile.name}</strong>
      {profile.privacy && <a href={profile.privacy} target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>}
    </footer>
  </div>;
}
