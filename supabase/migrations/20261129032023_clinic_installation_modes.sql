create table public.clinic_installation (
  id smallint primary key check (id = 1),
  mode text not null default 'bot' check (mode in ('bot', 'bot_page', 'complete')),
  revision integer not null default 0 check (revision >= 0),
  changed_at timestamptz
);

insert into public.clinic_installation (id) values (1);

create table public.clinic_installation_mode_changes (
  revision integer primary key check (revision > 0),
  previous_mode text not null check (previous_mode in ('bot', 'bot_page', 'complete')),
  mode text not null check (mode in ('bot', 'bot_page', 'complete') and mode <> previous_mode),
  operator_id uuid not null,
  changed_at timestamptz not null
);

alter table public.clinic_installation enable row level security;
alter table public.clinic_installation_mode_changes enable row level security;
revoke all on public.clinic_installation, public.clinic_installation_mode_changes
  from public, anon, authenticated, service_role;
grant select, update on public.clinic_installation to service_role;
grant select, insert on public.clinic_installation_mode_changes to service_role;

create function public.set_clinic_installation_mode(
  requested_mode text,
  expected_revision integer,
  operator_id uuid
)
returns table (mode text, revision integer, changed_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  installation public.clinic_installation%rowtype;
  changed_on timestamptz;
begin
  if requested_mode is null or requested_mode not in ('bot', 'bot_page', 'complete')
    or expected_revision is null or expected_revision < 0 or operator_id is null then
    raise exception using errcode = '22023', message = 'Invalid clinic installation change';
  end if;

  select current_installation.* into installation
    from public.clinic_installation as current_installation
    where current_installation.id = 1
    for update;
  if not found then
    raise exception 'Clinic installation settings are missing';
  end if;

  if installation.revision <> expected_revision then
    return;
  end if;

  if installation.mode = requested_mode then
    return query select installation.mode, installation.revision, installation.changed_at;
    return;
  end if;

  changed_on := pg_catalog.clock_timestamp();
  update public.clinic_installation as current_installation
    set mode = requested_mode, revision = installation.revision + 1, changed_at = changed_on
    where current_installation.id = 1;

  insert into public.clinic_installation_mode_changes (revision, previous_mode, mode, operator_id, changed_at)
    values (installation.revision + 1, installation.mode, requested_mode, operator_id, changed_on);

  return query select requested_mode, installation.revision + 1, changed_on;
end;
$$;

revoke all on function public.set_clinic_installation_mode(text, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.set_clinic_installation_mode(text, integer, uuid) to service_role;
