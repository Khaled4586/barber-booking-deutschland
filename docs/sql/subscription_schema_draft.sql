-- DRAFT ONLY — Barber Booking Deutschland subscription schema
-- Review before execution. This file has NOT been applied to Supabase.
-- Initial pricing below reflects the proposed €19 / €29 monthly tiers and 14-day trial.
-- Prices and trial duration remain configurable business decisions.

begin;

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

create table if not exists public.barber_subscriptions (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null
    references public.barbers(id) on delete restrict,
  plan_id text not null
    references public.subscription_plans(id) on delete restrict,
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
  constraint barber_subscriptions_trial_dates_check
    check (trial_ends_at is null or trial_started_at is null or trial_ends_at > trial_started_at),
  constraint barber_subscriptions_period_dates_check
    check (
      current_period_ends_at is null
      or current_period_started_at is null
      or current_period_ends_at > current_period_started_at
    )
);

-- A barber can have history, but only one current/trial/past-due subscription.
create unique index if not exists barber_subscriptions_one_current_per_barber
  on public.barber_subscriptions (barber_id)
  where status in ('trial', 'active', 'past_due');

create unique index if not exists barber_subscriptions_provider_subscription_uidx
  on public.barber_subscriptions (payment_provider, provider_subscription_id)
  where provider_subscription_id is not null;

create index if not exists barber_subscriptions_plan_id_idx
  on public.barber_subscriptions (plan_id);

alter table public.subscription_plans enable row level security;
alter table public.barber_subscriptions enable row level security;

drop policy if exists "Anyone can view active subscription plans"
  on public.subscription_plans;
create policy "Anyone can view active subscription plans"
  on public.subscription_plans
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Barber owners can view their subscription"
  on public.barber_subscriptions;
create policy "Barber owners can view their subscription"
  on public.barber_subscriptions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.barbers b
      where b.id = barber_subscriptions.barber_id
        and b.owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "Platform admins can view all barber subscriptions"
  on public.barber_subscriptions;
create policy "Platform admins can view all barber subscriptions"
  on public.barber_subscriptions
  for select
  to authenticated
  using ((select public.is_platform_admin()));

-- Explicitly keep all client-side writes disabled. Trusted server-side code
-- (using the service role only on the server) manages trials and billing state.
-- Server-side update operations must set updated_at = now(); no client can write it.
revoke all on table public.subscription_plans from public, anon, authenticated;
grant select on table public.subscription_plans to anon, authenticated;

revoke all on table public.barber_subscriptions from public, anon, authenticated;
grant select on table public.barber_subscriptions to authenticated;

grant all on table public.subscription_plans to service_role;
grant all on table public.barber_subscriptions to service_role;

comment on table public.subscription_plans is
  'Public catalogue of subscription tiers; client roles have read-only access.';
comment on table public.barber_subscriptions is
  'Subscription history for barber profiles; client roles can read only their own row. Writes are server-side only.';

commit;
