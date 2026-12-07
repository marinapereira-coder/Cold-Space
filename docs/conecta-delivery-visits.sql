-- Apply only in an authorized environment after isolated validation.
begin;
create table public.conecta_delivery_visits (
  id uuid primary key default gen_random_uuid(),
  visit_date date,
  visit_year integer not null check (visit_year between 2000 and 2099),
  check (visit_date is null or extract(year from visit_date) = visit_year),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  import_key text unique,
  revision integer not null default 1 check (revision > 0),
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conecta_delivery_visits_year_date_idx on public.conecta_delivery_visits (visit_year, visit_date, id);
alter table public.conecta_delivery_visits enable row level security;
revoke all on table public.conecta_delivery_visits from public, anon, authenticated, service_role;
grant select, insert, update on table public.conecta_delivery_visits to service_role;
commit;

