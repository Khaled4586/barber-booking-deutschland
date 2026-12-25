-- DRAFT ONLY — Barber Booking Deutschland shop subscription schema
-- Review before execution. This file has NOT been applied to Supabase.
-- Business decision: one subscription per shop, covering all barbers linked to that shop.
-- Initial tier prices (€19 / €29 monthly) and 14-day trial are proposals, not final legal/payment setup.
--
-- IMPORTANT:
-- 1) Existing shops/barbers are preserved. New ownership/link columns are nullable for migration safety.
-- 2) Link each shop to its owner_user_id and each barber to shop_id through a trusted server-side/admin workflow.
-- 3) Create trials, snapshot prices, expire trials, and process billing only in trusted server-side code.
-- 4) Never expose the Supabase service-role key in browser/client code.

begin;

-- Minimal relationship additions needed for shop-level billing.
alter table public.shops
  add column if not exists owner_user_id uuid references auth.users(id) on delete restrict;

alter table public.barbers
  add column if not exists shop_id uuid references public.shops(id) on delete restrict;

create index if not exists shops_owner_user_id_idx
  on public.shops (owner_user_id);

create index if not exists barbers_shop_id_idx
  on public.barbers (shop_id);

-- Allow an authenticated shop owner to read only their own shop row.
-- This is also required by the shop_subscriptions owner-read policy below,
-- which checks ownership through a SELECT on public.shops.
alter table public.shops enable row level security;

drop policy if exists "Shop owners can view their own shop"
  on public.shops;
create policy "Shop owners can view their own shop"
  on public.shops
  for select
  to authenticated
  using (owner_user_id = (select auth.uid()));

create table if not exists public.subscription_plans (
  id text primary key,
  name text not null,
  price_cents integer not null check (price_cents >= 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  billing_interval text not null default 'month'
    check (billing_interval in ('month')),
  trial_days integer not null default 14 check (trial_days between 0 and 90),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.subscription_plans
  (id, name, price_cents, currency, billing_interval, trial_days, is_active)
values
  ('basic', 'Basic', 1900, 'EUR', 'month', 14, true),
  ('professional', 'Professional', 2900, 'EUR', 'month', 14, true)
on conflict (id) do nothing;

-- One subscription per shop; it covers every barber whose barbers.shop_id matches.
create table if not exists public.shop_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null
    references public.shops(id) on delete restrict,
  plan_id text not null
    references public.subscription_plans(id) on delete restrict,
  -- Immutable commercial snapshot: later plan edits do not rewrite an existing subscription price.
  plan_name_snapshot text not null,
  price_cents_snapshot integer not null check (price_cents_snapshot >= 0),
  currency_snapshot text not null default 'EUR' check (currency_snapshot = 'EUR'),
  billing_interval_snapshot text not null default 'month'
    check (billing_interval_snapshot in ('month')),
  status text not null default 'trial'
    check (status in ('trial', 'active', 'expired', 'cancelled', 'past_due')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_started_at timestamptz,
  current_period_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  payment_provider text,
  provider_customer_id text,
  provider_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_subscriptions_trial_dates_check
    check (trial_ends_at is null or trial_started_at is null or trial_ends_at > trial_started_at),
  constraint shop_subscriptions_period_dates_check
    check (
      current_period_ends_at is null
      or current_period_started_at is null
      or current_period_ends_at > current_period_started_at
    )
);

-- A shop may retain subscription history, but only one current/trial/past-due row.
create unique index if not exists shop_subscriptions_one_current_per_shop
  on public.shop_subscriptions (shop_id)
  where status in ('trial', 'active', 'past_due');

create unique index if not exists shop_subscriptions_provider_subscription_uidx
  on public.shop_subscriptions (payment_provider, provider_subscription_id)
  where provider_subscription_id is not null;

create index if not exists shop_subscriptions_plan_id_idx
  on public.shop_subscriptions (plan_id);

alter table public.subscription_plans enable row level security;
alter table public.shop_subscriptions enable row level security;

drop policy if exists "Anyone can view active subscription plans"
  on public.subscription_plans;
create policy "Anyone can view active subscription plans"
  on public.subscription_plans
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Shop owners can view their shop subscription"
  on public.shop_subscriptions;
create policy "Shop owners can view their shop subscription"
  on public.shop_subscriptions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.shops s
      where s.id = shop_subscriptions.shop_id
        and s.owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "Platform admins can view all shop subscriptions"
  on public.shop_subscriptions;
create policy "Platform admins can view all shop subscriptions"
  on public.shop_subscriptions
  for select
  to authenticated
  using ((select private.is_platform_admin()));


-- Payment lifecycle metadata. These fields are maintained only by trusted server code.
alter table public.shop_subscriptions
  add column if not exists last_payment_at timestamptz,
  add column if not exists grace_period_ends_at timestamptz,
  add column if not exists cancelled_at timestamptz;

-- Private webhook inbox: records provider event IDs for idempotent processing.
-- Do not store full webhook payloads, card data, or provider secrets here.
create table if not exists private.shop_billing_events (
  id uuid primary key default gen_random_uuid(),
  payment_provider text not null,
  provider_event_id text not null,
  event_type text not null,
  shop_subscription_id uuid
    references public.shop_subscriptions(id) on delete restrict,
  provider_created_at timestamptz,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processed', 'ignored', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  payload_sha256 text,
  last_error_code text,
  constraint shop_billing_events_provider_event_uidx
    unique (payment_provider, provider_event_id)
);

create index if not exists shop_billing_events_pending_idx
  on private.shop_billing_events (received_at)
  where processing_status in ('received', 'failed');

create index if not exists shop_billing_events_subscription_idx
  on private.shop_billing_events (shop_subscription_id)
  where shop_subscription_id is not null;

alter table private.shop_billing_events enable row level security;
-- The trusted service role needs schema USAGE as well as table privileges.
grant usage on schema private to service_role;
revoke all on table private.shop_billing_events from public, anon, authenticated;
grant all on table private.shop_billing_events to service_role;

comment on table private.shop_billing_events is
  'Private idempotency inbox for verified billing-provider webhooks. Never stores raw payment payloads; service-side processing only.';
comment on column private.shop_billing_events.provider_event_id is
  'Provider-issued immutable event ID; unique with payment_provider to prevent duplicate processing.';
comment on column private.shop_billing_events.payload_sha256 is
  'Optional SHA-256 digest of the verified raw webhook body for diagnostics; not the payload itself.';
comment on column public.shop_subscriptions.grace_period_ends_at is
  'Optional server-managed payment grace deadline; grace duration must be explicitly configured before launch.';

-- Explicitly keep all client-side writes disabled.
revoke all on table public.subscription_plans from public, anon, authenticated;
grant select on table public.subscription_plans to anon, authenticated;

revoke all on table public.shop_subscriptions from public, anon, authenticated;
grant select on table public.shop_subscriptions to authenticated;

grant all on table public.subscription_plans to service_role;
grant all on table public.shop_subscriptions to service_role;

comment on table public.subscription_plans is
  'Catalogue of shop subscription tiers; client roles have read-only access.';
comment on table public.shop_subscriptions is
  'One subscription per shop, covering all linked barbers. Price fields are immutable subscription snapshots; writes are server-side only.';
comment on column public.shops.owner_user_id is
  'Authenticated account that owns the shop for shop-level subscription billing.';
comment on column public.barbers.shop_id is
  'Shop membership used to include this barber in the shop subscription.';

commit;
