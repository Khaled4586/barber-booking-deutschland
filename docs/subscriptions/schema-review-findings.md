# Subscription schema review — findings and blockers

**Reviewed ref:** `feature/subscriptions-schema-draft`  
**Review type:** Static source review only. No SQL was executed against PostgreSQL or Supabase.  
**Deployment status:** Not deployed. Do not merge or apply this draft until the blockers below are resolved and tested.

## Summary

The draft has a sound high-level shape for shop-level subscriptions: immutable commercial snapshots, one current subscription per shop, a separate billing-event inbox, and no client-side write grants. The companion lifecycle document correctly keeps provider webhooks and lifecycle mutations on trusted server-side code.

However, the current SQL should **not** be applied yet. The owner-read policy has a likely RLS interaction that prevents shop owners from seeing their subscription, and the private schema permissions need explicit verification.

## Findings

### Blocker 1 — shop-owner subscription SELECT may be denied by RLS

The policy `Shop owners can view their shop subscription` checks ownership with a subquery against `public.shops`:

```sql
exists (
  select 1
  from public.shops s
  where s.id = shop_subscriptions.shop_id
    and s.owner_user_id = (select auth.uid())
)
```

The previously inspected live policy set for `public.shops` contained only `Platform admins manage shops`; no shop-owner SELECT policy was present. RLS on `shops` also applies to this subquery. Consequently, an ordinary shop owner may not see the matching shop row, causing the subscription policy to evaluate false.

**Required resolution:** choose and test one safe design before applying:
- Add a narrowly scoped `shops` SELECT policy allowing an authenticated owner to select only their own shop, after reviewing the existing policy set; or
- Use a carefully designed, schema-qualified `SECURITY DEFINER` ownership-check helper with a fixed safe `search_path`, minimal grants, and tests against RLS bypass/escalation.

Do not solve this by granting broad shop-table access or exposing private billing data.

### Blocker 2 — private schema and service-role access must be verified

The SQL creates `private.shop_billing_events` and grants table privileges to `service_role`, but does not explicitly grant `USAGE` on schema `private`. The existing project was previously observed to contain a `private` schema, but its current schema privileges and API exposure have not been rechecked.

**Required resolution:** inspect `has_schema_privilege('service_role', 'private', 'USAGE')`, table privileges, schema ownership, and Supabase exposed-schema configuration in the target project. Add only the minimum required schema grant if needed. Confirm `anon` and `authenticated` cannot access the schema/table through SQL or PostgREST.

### Blocker 3 — lifecycle invariants are partly application-enforced

The table has useful date checks and a partial unique index, but the following rules are not enforced by the SQL draft itself:
- A `trial` row must have valid trial start/end timestamps.
- An `active` row should have a valid paid-through period or a documented provider-specific exception.
- A `past_due` row's grace deadline semantics must match the approved grace policy.
- A scheduled cancellation (`cancel_at_period_end = true`) must not be confused with an already effective `cancelled` state.

**Required resolution:** define exact transition semantics first, then enforce suitable constraints where possible and validate all state transitions transactionally in server-side code. Do not add arbitrary grace durations or constraints that reject legitimate provider states.

### Blocker 4 — `updated_at` has no automatic maintenance mechanism

The column defaults to `now()`, but the draft does not define an update trigger. Server-side code must set it on every mutation, or a reviewed trigger should be added. A default alone does not update the timestamp.

### Blocker 5 — webhook event uniqueness is necessary but not sufficient

The unique provider/event ID constraint prevents duplicate inbox rows, but it does not by itself provide atomic event claiming or exactly-once state changes.

**Required resolution:** implement a transaction/locking strategy (for example, claim a pending row with `FOR UPDATE SKIP LOCKED`, then update the subscription and mark the event processed in the same transaction). Verify signatures before applying state changes, and protect against out-of-order provider events.

### Blocker 6 — shop ownership and barber linkage are nullable and not managed here

The new `shops.owner_user_id` and `barbers.shop_id` columns are nullable for migration compatibility. The draft intentionally does not provide client-side update policies. This is safe as a draft, but onboarding cannot work until a trusted server-side/admin process assigns shop ownership and links barbers to the correct shop.

## Positive checks

- The migration is wrapped in `BEGIN` / `COMMIT`.
- Plan and subscription rows have explicit client-side write revokes; client roles receive read-only access.
- The current-subscription partial unique index covers `trial`, `active`, and `past_due`.
- Historical price/name/currency/interval snapshots are stored on each subscription.
- Billing events have a unique `(payment_provider, provider_event_id)` constraint.
- The event table has RLS enabled and no client-role table grants in this draft.
- The SQL does not define webhook handlers, cron jobs, or provider secrets.

## Required verification before approval

1. Re-read the live `shops` RLS policies and schema/table grants.
2. Test owner subscription visibility using a real authenticated non-admin test user.
3. Test that a different authenticated user and `anon` cannot read the subscription or billing event inbox.
4. Verify `private` schema usage and API exposure.
5. Run the migration in an isolated disposable database matching the current schema, not production.
6. Test concurrent trial creation, duplicate/concurrent webhook delivery, out-of-order events, cancellation boundaries, and repeated expiry-worker runs.
7. Re-run Supabase security/performance advisors and review all resulting changes.

**Decision:** keep the PR in draft. Resolve the blockers and run isolated tests before any production approval. No production SQL or payment integration has been performed.
