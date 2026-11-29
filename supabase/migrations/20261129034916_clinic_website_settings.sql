create table public.clinic_website_settings (
  id smallint primary key check (id = 1),
  settings jsonb not null,
  revision uuid not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 100000),
  check (settings ? 'theme' and coalesce(settings->>'theme', '') in ('olivo', 'brisa', 'atelier')),
  check (case when jsonb_typeof(settings->'sections') = 'array'
    then jsonb_array_length(settings->'sections') <= 8 else false end)
);

alter table public.clinic_website_settings enable row level security;
revoke all on public.clinic_website_settings from public, anon, authenticated, service_role;
grant select, insert, update on public.clinic_website_settings to service_role;
