# Barber Booking Deutschland — Database Migration Plan

Status: PLAN ONLY — no SQL executed and no database objects changed.
Target branch: `feature/real-marketplace-foundation`
Audit basis: live Supabase catalog inspection on 2026-12-25, plus the marketplace foundation design.

## 1. Safety boundary

This plan is not an authorization to modify Supabase or production. It deliberately contains no executable migration SQL.

Preserve without exception:
- Existing `public.appointments`, `public.bookings`, all other existing tables, constraints, and data.
- The single existing row in `private.platform_admins` and the current `private.is_platform_admin()` authorization mechanism.
- Existing overlap triggers and their shared `private.prevent_barber_booking_overlap()` function until a replacement is fully reviewed and tested.
- Existing `barbers_owner_user_id_uidx` until a separately approved migration proves it is safe to retire.
- Existing Vercel deployment protection and production branch configuration.

Do not insert demo shops, customers, barbers, services, bookings, or appointments.

## 2. Verified current database baseline

The live catalog currently contains seven application tables in `public` and one private admin table:
- `public.shops`: id, name, address, city, phone, created_at. No owner or approval fields.
- `public.barbers`: id, name, shop_name, city, address, phone, description, created_at, is_active, owner_user_id. No `shop_id` or staff user field.
- `public.services`: id, nullable barber_id, name, price, duration_minutes.
- `public.customers`: id, name, phone, email, created_at. No auth user link.
- `public.appointments`: customer_id, barber_id, service_id, appointment_time, status, notes, created_at.
- `public.bookings`: legacy date/time booking structure with barber_id, service_id, customer contact, status, created_at.
- `public.reviews`: customer_id, barber_id, rating, comment, created_at.
- `private.platform_admins`: one user_id row, primary key, FK to auth.users.

The seven public tables and the private admin table have RLS enabled. Application tables were reported as empty at the time of this audit; the admin allowlist contains one row. Recheck counts immediately before any future migration rather than relying on this historical observation.

Existing policies are incomplete for the intended marketplace:
- `shops` currently has only platform-admin management.
- `appointments` currently has only platform-admin SELECT.
- `customers` and `reviews` currently have platform-admin SELECT only.
- `barbers` has public active-barber SELECT, owner self-view, and admin management.
- `services` has public SELECT and admin management.
- `bookings` has public INSERT, owner SELECT/UPDATE, and admin SELECT/UPDATE.

Existing overlap protection:
- BEFORE INSERT OR UPDATE triggers exist on both `appointments` and `bookings`.
- Both call `private.prevent_barber_booking_overlap()`, a SECURITY DEFINER function with an empty search_path.
- The function checks the other booking table as well as its own table, serializes on a barber-specific advisory transaction lock, checks active barber/service compatibility, and interprets legacy `bookings` date/time in `Europe/Berlin`.
- Keep this cross-table protection during the transition. Do not change the trigger until tests cover both tables, simultaneous requests, slot edits, cancellation/reopening, and DST boundaries.

Existing indexes include:
- `appointments_barber_idx`, `appointments_time_idx`
- `bookings_barber_date_time_idx`, `idx_bookings_date`
- `idx_barbers_city`
- partial unique `barbers_owner_user_id_uidx` on non-null owner_user_id
- primary-key indexes.

Several foreign-key columns have no dedicated supporting indexes. Add only after confirming query plans and avoiding duplicate/composite-index overlap.

## 3. Key design decisions to lock before SQL

1. **Membership is the authorization source for shop staff.** Use `shop_members` with user_id, shop_id, membership role, status, and timestamps. A person can own multiple shops and can also be a customer.
2. **Do not use a single global role field as the sole authorization model.** Platform-admin status remains exclusively in `private.platform_admins`.
3. **Avoid two competing ownership sources.** If `shops.owner_user_id` is retained as a convenient canonical owner pointer, define how it is kept consistent with the active owner membership and enforce that invariant in trusted database logic. Otherwise make `shop_members` the sole source of shop ownership. Do not leave these fields independently editable.
4. **Approval status is privileged.** Shop owners may submit and edit their application details, but only a platform admin can approve, reject, or suspend a shop.
5. **Appointments become the sole live booking write path only at an explicit cutover.** Keep `bookings` intact and read-only after the cutover; retain cross-table overlap checks until there are no active legacy bookings and a separately approved trigger revision is tested.
6. **Appointment duration and price must be historically stable.** Snapshot service name, duration, and price at booking time; changes to a service later must not alter old appointment calculations.
7. **Store appointment instants as timestamptz.** Convert Germany-local wall-clock choices using `Europe/Berlin` at the boundary; explicitly test both DST gap and repeated-hour cases.
8. **Separate subscription billing from customer booking payments.** Do not implement either payment flow in this database foundation. Basic €19/month and Professional €29/month remain proposed prices only.

## 4. Migration sequence

### Phase 0 — preflight and recovery readiness
- Confirm project ref, production/staging target, current migration history, database version, and deployment branch.
- Take and verify a recoverable database backup/snapshot using the project's available backup capability.
- Re-run row counts, table/column/constraint/index/policy/trigger/function inventory, Storage bucket inventory, and Supabase advisors.
- Export the current definitions of all policies, triggers, functions, and grants into the change record.
- Abort if unexpected rows, schema drift, missing backup, or migration-history mismatch is found.

### Phase 1 — additive identity and marketplace structures
- Add profile and shop-membership structures with foreign keys to auth.users and shops.
- Add shop application fields: German state code, postal code, email, description, approval state, publication/active state, and timestamps.
- Add barber-to-shop association and optional staff-user association.
- Add customer-to-auth-user nullable unique association.
- Add service shop association and explicit active/public state; preserve existing barber association during transition.
- Add opening-hours and barber-availability/time-off structures.
- Add appointment shop_id, explicit end time or duration snapshot, and immutable service snapshots as selected in the final schema.
- Use nullable columns or safe defaults first. Do not make existing columns NOT NULL until a verified backfill and validation proves every row satisfies the constraint.
- Do not drop or rename any existing column, table, index, policy, trigger, or function in this phase.

### Phase 2 — integrity and indexing
- Add check constraints for valid German state codes, membership roles/statuses, shop approval states, nonnegative prices, and positive durations.
- Add foreign keys with deliberate ON DELETE behavior; prefer restrictive behavior for business records where cascade could erase history.
- Add supporting indexes for foreign keys and expected filters, after checking existing indexes and EXPLAIN plans.
- Do not remove `barbers_owner_user_id_uidx` in this phase. It conflicts with the long-term concept of multiple shops per owner, but first migrate every dependency and verify no uniqueness rule is still required by the transitional barber-owner model.

### Phase 3 — authorization and RLS
- Define helper predicates around active `shop_members` membership and the existing private platform-admin allowlist.
- Keep privileged helper functions in `private`, with fixed safe search_path and narrowly granted EXECUTE permissions.
- Enable RLS on every exposed application table and define explicit table grants as well as policies; grants and RLS policies are separate controls.
- For every UPDATE policy, use both USING and WITH CHECK so a user cannot move a row outside their authorized scope.
- Public SELECT must expose only approved/active shops, active public barbers, and active services belonging to public shops.
- Customer access must be limited to the signed-in user's own customer profile and appointments.
- Shop owner/manager/staff access must be scoped to active membership and the relevant shop; distinguish which roles may edit services, staff, and appointment status.
- Only platform admins may change approval state or manage the admin allowlist.
- Do not add public access to `private.platform_admins`; its existing RLS/no-policy posture is intentional for a private authorization table.
- Test anonymous, customer A/B, owner A/B, manager, barber/staff, suspended shop, and platform-admin paths before broadening any policy.

### Phase 4 — booking cutover
- Keep current dual-table overlap protection active while both write paths exist.
- Implement and test the new appointment validation against shop/barber/service ownership, approval and active states, duration snapshots, status transitions, concurrency, and Europe/Berlin DST.
- Add the new RLS policies and UI/API support before disabling any old path.
- Perform a controlled cutover: application writes only to `appointments`; `bookings` becomes read-only for application roles.
- Verify that the overlap function still sees active legacy bookings during the transition.
- Only after a measured quiet period and explicit review may a separate change simplify the overlap function. Never drop `bookings` as part of this work.

### Phase 5 — Storage and media
- Create a dedicated shop-image bucket only after ownership and approval policies are tested.
- Define read policy for public approved images and upload/delete policies scoped to active shop membership.
- Enforce file type, size, path ownership, and six-image limit in trusted server-side logic; client-side checks are only usability controls.
- Do not make private or pending-review images publicly readable.

### Phase 6 — verification and release gate
- Run schema tests, RLS tests, overlap/concurrency tests, DST tests, and Supabase advisors.
- Verify existing admin access and all preservation invariants.
- Deploy UI/backend only after the database and authorization tests pass.
- Keep Vercel deployment protection unchanged unless a separate launch-access decision is made.

## 5. Rollback and recovery policy

Database DDL is not automatically reversible in every case. The plan must not promise a universal one-click rollback.

- Prefer additive changes and feature flags so the application can continue using the old schema while new structures are tested.
- For a failed additive phase, stop application rollout and use a reviewed forward-fix or restore the verified pre-change backup. Do not automatically drop newly added objects if any data may have been written to them.
- For RLS changes, retain the previous policy definitions in the change record and restore them only after confirming the intended access behavior; never temporarily disable RLS as a shortcut.
- For booking cutover, switch the application write path back only if doing so cannot create duplicate or overlapping bookings; reconcile both tables first.
- Do not delete, truncate, cascade-drop, or rewrite existing booking/customer/admin data as a rollback method.

## 6. Required acceptance checks

A migration is not approved until all are true:
- The existing platform-admin row and admin RPC/function behavior are unchanged and verified.
- Existing tables and records remain present; no legacy booking rows are lost.
- Owners can manage only shops with active membership; one owner can manage multiple shops.
- A user cannot self-assign owner/admin membership or approve their own shop.
- Public users cannot see pending/rejected/suspended shops or their private images.
- Customers cannot read or alter another customer's profile or appointments.
- Staff cannot access shops outside their active membership or perform owner/admin-only actions.
- A barber cannot receive overlapping active appointments, including concurrent requests and overlaps against legacy bookings.
- Cancelled appointments release slots; reopening or rescheduling revalidates availability.
- Europe/Berlin daylight-saving transitions are tested explicitly.
- Public clients never receive service-role or secret keys.
- Supabase advisors and end-to-end tests show no unresolved critical security issue.

## 7. Explicitly not included

- No SQL execution or migration application.
- No database or Storage changes.
- No data insertion, deletion, or backfill.
- No payment-provider selection, checkout, payouts, or subscription activation.
- No Vercel deployment, promotion, or protection changes.
