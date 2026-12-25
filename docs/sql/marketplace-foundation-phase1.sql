-- Barber Booking Deutschland
-- Phase 1: additive marketplace foundation (REVIEW DRAFT ONLY)
-- Target: Supabase PostgreSQL 17 / project advksouzekcckotivbzl
-- This file has NOT been executed. Do not run until backup, preflight and explicit approval.
--
-- Safety contract:
--   * No DROP, DELETE, TRUNCATE, RENAME, or data backfill.
--   * Does not alter existing policies, grants, triggers, functions, or indexes.
--   * Does not modify private.platform_admins or the overlap-prevention system.
--   * Existing public tables retain their current RLS/grants. New tables are RLS-enabled
--     and inaccessible to anon/authenticated until a separately reviewed policy phase.
--   * shop_members is the sole source of shop ownership/membership.
--   * barbers.user_id is intentionally deferred: the existing public barber SELECT grant
--     could expose every selected column; add that link only with a reviewed column/API plan.

begin;

-- 0. Fail closed if the live schema is not the one this additive draft was reviewed against.
do $preflight$
declare
  v_missing text;
begin
  if to_regclass('public.shops') is null
     or to_regclass('public.barbers') is null
     or to_regclass('public.services') is null
     or to_regclass('public.customers') is null
     or to_regclass('public.appointments') is null
     or to_regclass('auth.users') is null then
    raise exception 'Preflight failed: one or more required tables are missing.';
  end if;

  -- This is a one-time foundation migration. Stop rather than silently reusing
  -- pre-existing objects whose structure and ownership have not been reviewed.
  if to_regclass('public.profiles') is not null
     or to_regclass('public.shop_members') is not null
     or to_regclass('public.shop_opening_hours') is not null
     or to_regclass('public.barber_availability') is not null then
    raise exception 'Preflight failed: one or more Phase 1 tables already exist; inspect them before proceeding.';
  end if;

  select string_agg(required.column_name, ', ')
    into v_missing
  from (values
    ('shops','id'), ('shops','name'), ('shops','address'), ('shops','city'),
    ('barbers','id'), ('barbers','is_active'),
    ('services','id'), ('services','barber_id'), ('services','price'), ('services','duration_minutes'),
    ('customers','id'),
    ('appointments','id'), ('appointments','customer_id'), ('appointments','barber_id'),
    ('appointments','service_id'), ('appointments','appointment_time')
  ) as required(table_name, column_name)
  where not exists (
    select 1
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = required.table_name
      and c.column_name = required.column_name
  );

  if v_missing is not null then
    raise exception 'Preflight failed: required columns missing: %', v_missing;
  end if;

  -- Validate the exact source-column types used by the new foreign keys,
  -- checks and timestamp calculations. Any drift aborts the transaction.
  if exists (
    select 1
    from (values
      ('shops','id','uuid'),
      ('shops','name','text'),
      ('shops','address','text'),
      ('shops','city','text'),
      ('barbers','id','uuid'),
      ('barbers','is_active','boolean'),
      ('services','id','uuid'),
      ('services','barber_id','uuid'),
      ('services','price','numeric'),
      ('services','duration_minutes','integer'),
      ('customers','id','uuid'),
      ('appointments','id','uuid'),
      ('appointments','customer_id','uuid'),
      ('appointments','barber_id','uuid'),
      ('appointments','service_id','uuid'),
      ('appointments','appointment_time','timestamp with time zone')
    ) as expected(table_name, column_name, data_type)
    left join information_schema.columns actual
      on actual.table_schema = 'public'
     and actual.table_name = expected.table_name
     and actual.column_name = expected.column_name
    where actual.data_type is distinct from expected.data_type
  ) then
    raise exception 'Preflight failed: one or more required source-column types differ from the reviewed schema.';
  end if;

  -- If a target column was added manually or by a partial earlier attempt,
  -- require its type to match exactly before ADD COLUMN IF NOT EXISTS can skip it.
  if exists (
    select 1
    from (values
      ('shops','state_code','text'),
      ('shops','postal_code','text'),
      ('shops','email','text'),
      ('shops','description','text'),
      ('shops','approval_status','text'),
      ('shops','is_active','boolean'),
      ('shops','updated_at','timestamp with time zone'),
      ('barbers','shop_id','uuid'),
      ('services','shop_id','uuid'),
      ('services','is_active','boolean'),
      ('customers','user_id','uuid'),
      ('appointments','shop_id','uuid'),
      ('appointments','ends_at','timestamp with time zone'),
      ('appointments','service_name_snapshot','text'),
      ('appointments','service_price_snapshot','numeric'),
      ('appointments','service_duration_minutes_snapshot','integer')
    ) as expected(table_name, column_name, data_type)
    join information_schema.columns actual
      on actual.table_schema = 'public'
     and actual.table_name = expected.table_name
     and actual.column_name = expected.column_name
    where actual.data_type is distinct from expected.data_type
  ) then
    raise exception 'Preflight failed: an existing Phase 1 target column has an unexpected type.';
  end if;
end
$preflight$;

-- 0A. Add supporting indexes for the six foreign-key columns confirmed
-- missing from the live catalog audit. Existing leading-column coverage is preserved:
-- appointments.barber_id is already indexed; bookings.barber_id is covered by its
-- existing (barber_id, booking_date, booking_time) index.
create index if not exists appointments_customer_id_idx
  on public.appointments (customer_id);
create index if not exists appointments_service_id_idx
  on public.appointments (service_id);
create index if not exists bookings_service_id_idx
  on public.bookings (service_id);
create index if not exists reviews_barber_id_idx
  on public.reviews (barber_id);
create index if not exists reviews_customer_id_idx
  on public.reviews (customer_id);
create index if not exists services_barber_id_idx
  on public.services (barber_id);

-- IMPORTANT integrity boundary:
-- These additive shop_id columns do not yet prove that an appointment's barber
-- and service belong to the same shop, or that a service's barber belongs to
-- services.shop_id. Enforce those cross-table invariants in the separately
-- reviewed booking-integrity phase, after legacy relationships are mapped.
-- Do not change the existing dual-table overlap triggers/function in Phase 1.
-- Leaked-password protection is an Auth dashboard setting, not a SQL migration;
-- enable and verify it separately before public account registration.

-- 1. Identity profile. This is descriptive profile data, never an admin/authorization role.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  preferred_locale text not null default 'de',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Descriptive user profile only. Platform-admin authorization remains in private.platform_admins.';

-- 2. Membership is the single source of shop ownership and staff scope.
create table if not exists public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_members_role_check check (role in ('owner','manager','barber')),
  constraint shop_members_status_check check (status in ('invited','active','suspended','removed')),
  constraint shop_members_shop_user_unique unique (shop_id, user_id)
);

create unique index if not exists shop_members_one_active_owner_per_shop_uidx
  on public.shop_members (shop_id)
  where role = 'owner' and status = 'active';

create index if not exists shop_members_user_status_idx
  on public.shop_members (user_id, status);

create index if not exists shop_members_shop_status_idx
  on public.shop_members (shop_id, status);

comment on table public.shop_members is
  'Canonical shop ownership and staff membership. A user may own multiple shops.';

-- 3. Additive shop application and German directory fields.
alter table public.shops
  add column if not exists state_code text,
  add column if not exists postal_code text,
  add column if not exists email text,
  add column if not exists description text,
  add column if not exists approval_status text not null default 'pending_review',
  add column if not exists is_active boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

do $constraints$
begin
  if not exists (select 1 from pg_constraint where conname='shops_state_code_check'
                 and conrelid='public.shops'::regclass) then
    alter table public.shops add constraint shops_state_code_check
      check (state_code is null or state_code in
        ('BW','BY','BE','BB','HB','HH','HE','MV','NI','NW','RP','SL','SN','ST','SH','TH'));
  end if;

  if not exists (select 1 from pg_constraint where conname='shops_postal_code_check'
                 and conrelid='public.shops'::regclass) then
    alter table public.shops add constraint shops_postal_code_check
      check (postal_code is null or postal_code ~ '^[0-9]{5}$');
  end if;

  if not exists (select 1 from pg_constraint where conname='shops_approval_status_check'
                 and conrelid='public.shops'::regclass) then
    alter table public.shops add constraint shops_approval_status_check
      check (approval_status in ('pending_review','approved','rejected','suspended'));
  end if;
end
$constraints$;

create index if not exists shops_directory_state_city_idx
  on public.shops (state_code, city)
  where approval_status = 'approved' and is_active = true;

-- 4. Link existing barber and service records to a shop without deleting legacy fields.
alter table public.barbers
  add column if not exists shop_id uuid;

do $barber_fk$
begin
  if not exists (select 1 from pg_constraint where conname='barbers_shop_id_fkey'
                 and conrelid='public.barbers'::regclass) then
    alter table public.barbers
      add constraint barbers_shop_id_fkey
      foreign key (shop_id) references public.shops(id) on delete restrict;
  end if;
end
$barber_fk$;

create index if not exists barbers_shop_id_idx
  on public.barbers (shop_id)
  where shop_id is not null;

alter table public.services
  add column if not exists shop_id uuid,
  add column if not exists is_active boolean not null default true;

do $service_fk$
begin
  if not exists (select 1 from pg_constraint where conname='services_shop_id_fkey'
                 and conrelid='public.services'::regclass) then
    alter table public.services
      add constraint services_shop_id_fkey
      foreign key (shop_id) references public.shops(id) on delete restrict;
  end if;
end
$service_fk$;

create index if not exists services_shop_active_idx
  on public.services (shop_id, is_active)
  where shop_id is not null;

-- 5. Link customer accounts without changing existing customer records.
alter table public.customers
  add column if not exists user_id uuid;

do $customer_fk$
begin
  if not exists (select 1 from pg_constraint where conname='customers_user_id_fkey'
                 and conrelid='public.customers'::regclass) then
    alter table public.customers
      add constraint customers_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete set null;
  end if;
end
$customer_fk$;

create unique index if not exists customers_user_id_uidx
  on public.customers (user_id)
  where user_id is not null;

-- 6. Extend appointments for the future canonical shop-scoped booking flow.
-- appointment_time is already timestamptz and remains the start instant.
alter table public.appointments
  add column if not exists shop_id uuid,
  add column if not exists ends_at timestamptz,
  add column if not exists service_name_snapshot text,
  add column if not exists service_price_snapshot numeric(10,2),
  add column if not exists service_duration_minutes_snapshot integer;

do $appointment_fk$
begin
  if not exists (select 1 from pg_constraint where conname='appointments_shop_id_fkey'
                 and conrelid='public.appointments'::regclass) then
    alter table public.appointments
      add constraint appointments_shop_id_fkey
      foreign key (shop_id) references public.shops(id) on delete restrict;
  end if;

  if not exists (select 1 from pg_constraint where conname='appointments_snapshot_price_check'
                 and conrelid='public.appointments'::regclass) then
    alter table public.appointments
      add constraint appointments_snapshot_price_check
      check (service_price_snapshot is null or service_price_snapshot >= 0);
  end if;

  if not exists (select 1 from pg_constraint where conname='appointments_snapshot_duration_check'
                 and conrelid='public.appointments'::regclass) then
    alter table public.appointments
      add constraint appointments_snapshot_duration_check
      check (service_duration_minutes_snapshot is null or service_duration_minutes_snapshot > 0);
  end if;

  if not exists (select 1 from pg_constraint where conname='appointments_end_after_start_check'
                 and conrelid='public.appointments'::regclass) then
    alter table public.appointments
      add constraint appointments_end_after_start_check
      check (ends_at is null or ends_at > appointment_time);
  end if;
end
$appointment_fk$;

create index if not exists appointments_shop_start_idx
  on public.appointments (shop_id, appointment_time)
  where shop_id is not null;

-- 7. Shop opening hours. Multiple rows per weekday support split shifts.
create table if not exists public.shop_opening_hours (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  weekday smallint not null,
  opens_at time,
  closes_at time,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_opening_hours_weekday_check check (weekday between 0 and 6),
  constraint shop_opening_hours_interval_check check (
    (is_closed = true and opens_at is null and closes_at is null)
    or
    (is_closed = false and opens_at is not null and closes_at is not null and closes_at > opens_at)
  )
);

create index if not exists shop_opening_hours_shop_weekday_idx
  on public.shop_opening_hours (shop_id, weekday);

-- 8. Barber availability exceptions and time off. All instants are absolute timestamptz.
create table if not exists public.barber_availability (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  availability_type text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint barber_availability_interval_check check (ends_at > starts_at),
  constraint barber_availability_type_check check (availability_type in ('available','time_off'))
);

create index if not exists barber_availability_barber_start_idx
  on public.barber_availability (barber_id, starts_at, ends_at);

-- 9. Lock down only the newly created tables. No policies or client grants are added here.
alter table public.profiles enable row level security;
alter table public.shop_members enable row level security;
alter table public.shop_opening_hours enable row level security;
alter table public.barber_availability enable row level security;

revoke all privileges on table public.profiles from public, anon, authenticated;
revoke all privileges on table public.shop_members from public, anon, authenticated;
revoke all privileges on table public.shop_opening_hours from public, anon, authenticated;
revoke all privileges on table public.barber_availability from public, anon, authenticated;

comment on table public.shop_opening_hours is
  'Shop opening intervals by Germany-local weekday; timezone conversion belongs in the application/service layer.';
comment on table public.barber_availability is
  'Barber-specific availability and time-off intervals stored as absolute timestamptz instants.';

commit;

-- Post-apply verification (run separately after an approved execution):
-- 1) Confirm the new tables exist and RLS is enabled.
-- 2) Confirm anon/authenticated have no table privileges on the four new tables.
-- 3) Confirm all existing policies, grants, triggers, functions, indexes and row counts
--    match the preflight export, except for the explicitly added columns, constraints,
--    indexes and new tables above.
-- 4) Run Supabase advisors and security tests before writing any client policies.
