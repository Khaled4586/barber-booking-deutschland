# Barber Booking Deutschland — Live Database Audit Addendum

Audit date: 2026-12-25
Project ref: `advksouzekcckotivbzl`
Status: READ-ONLY inspection. No SQL changes were made.

## Verified row counts at audit time

| Table | Rows |
|---|---:|
| public.shops | 0 |
| public.barbers | 0 |
| public.services | 0 |
| public.customers | 0 |
| public.appointments | 0 |
| public.bookings | 0 |
| public.reviews | 0 |
| private.platform_admins | 1 |

Counts are a point-in-time observation and must be checked again before any future migration.

## Security and access observations

- RLS is enabled on all seven public application tables and on private.platform_admins.
- RLS is not forced on these tables.
- The existing private.is_platform_admin() function is SQL, STABLE, SECURITY DEFINER, and uses an empty search_path. It checks the private.platform_admins allowlist using auth.uid().
- Existing policy inventory is recorded in the migration-plan audit. Important gaps remain: customers and appointments have no customer-self access; shops have no shop-member access; there is no shop membership model.
- Table grants exist independently of RLS. In particular, anon has SELECT grants on bookings and barbers, and INSERT on bookings. The current RLS policies still determine which rows/operations are allowed. Do not assume that adding a policy automatically revokes an unnecessary grant.
- authenticated has broad table grants on several public tables; these are constrained by RLS policies, but the final security phase must explicitly review and least-privilege grants.
- service_role has broad privileges as expected for a server-side bypass role; never expose its key to browser clients.

## Existing booking integrity

- Both public.appointments and public.bookings have BEFORE INSERT OR UPDATE triggers.
- Both triggers call private.prevent_barber_booking_overlap().
- That SECURITY DEFINER function uses an empty search_path and advisory transaction locks keyed by barber ID.
- It validates active barber/service compatibility, future appointment time, and overlap against both booking tables.
- Legacy bookings are interpreted in Europe/Berlin local time. Preserve this dual-table overlap behavior during migration and cutover.

## Existing ownership constraint

- public.barbers.owner_user_id references auth.users(id) with ON DELETE SET NULL.
- A partial unique index, barbers_owner_user_id_uidx, enforces at most one barber row per non-null owner_user_id.
- This does not represent a multi-shop owner model. Preserve it during transition; do not drop it until the new shop_members model is live and all old dependencies are removed in a separately approved migration.

## Storage

- No Storage buckets existed at audit time.

## Required implementation consequence

The first schema migration must be additive and must not alter existing RLS policies, grants, triggers, overlap function, indexes, or rows. New marketplace tables should be created with RLS enabled and no client privileges until their specific policies and grants are reviewed and tested. Existing public-table access changes belong in a separate authorization migration with explicit tests.

This addendum is evidence for planning, not permission to apply a migration.
