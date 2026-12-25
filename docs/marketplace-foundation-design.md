# Barber Booking Deutschland — Marketplace Foundation Design

Status: DESIGN ONLY — reviewed against the current Supabase schema on 2026-12-25.
Target branch: `feature/real-marketplace-foundation`

> This document is a proposed architecture. It is not a database migration and does not change Supabase, production, Vercel settings, or existing data.

## 1. Product model

A Germany-wide, multi-vendor marketplace. One platform can host many independent barbershops. A shop is not the same entity as an individual barber.

Core roles and scopes:

- **Platform administrator:** controlled only by the existing private `private.platform_admins` allowlist. Do not trust a client-editable profile field or `user_metadata` for admin authorization.
- **Shop owner:** owns one or more shops and manages only those shops.
- **Shop staff / barber:** is attached to a shop through an explicit membership or barber profile.
- **Customer:** maintains a customer profile and manages only their own appointments.

A person may be both a customer and a shop owner; avoid a single mutually-exclusive global role as the only source of authorization.

## 2. Proposed domain model

### Identity and access
- `profiles`: one row per `auth.users.id`; display name, contact preferences, timestamps. It is not an authority for platform-admin status.
- Keep `private.platform_admins` as the authoritative platform-admin allowlist.
- `shop_members`: `shop_id`, `user_id`, membership role (`owner`, `manager`, `barber`), status, created/updated timestamps. Enforce one active owner per shop and prevent users from granting themselves elevated membership.

### Shops and staff
- Extend the existing `shops` table rather than replacing it: add `owner_user_id`, German federal state code, postal code, email, description, approval status, publication status, and timestamps as required.
- Shop lifecycle: `pending_review`, `approved`, `rejected`, `suspended`. Only a platform administrator may approve, reject, or suspend. A shop is publicly discoverable only when approved and active.
- Extend `barbers` with `shop_id` and optional `user_id`; retain existing barber profile fields. A shop can have multiple barbers. Do not use `barbers.owner_user_id` as the shop ownership model.
- Preserve the current `barbers_owner_user_id_uidx` during the transition; review and retire it only in a separately reviewed migration after all references are migrated.

### Services and availability
- Keep `services`, but make the ownership model explicit: each service belongs to a shop and may optionally be assigned to a specific barber. Include active/visibility state, price in EUR, duration, and timestamps.
- Add shop opening-hours records by weekday, including closed days and split shifts where needed.
- Add barber availability / time-off records for individual exceptions, holidays, and leave.
- Validate that the selected barber, service, and shop all belong together and are active/approved before a booking can be accepted.

### Customers and appointments
- Extend `customers` with a unique nullable `user_id` reference to `auth.users`; retain the existing customer contact fields for compatibility.
- Use `appointments` as the single authoritative booking table, as previously agreed.
- Appointment records should include customer, shop, barber, service, start and end timestamps (stored as absolute instants), status, notes, and immutable snapshots of service name, duration, and price at booking time.
- Customer access: read/cancel/reschedule only their own eligible appointments.
- Shop access: read and manage appointments only for shops where the user has the appropriate active membership.
- Platform administrators: full operational oversight through the existing admin authorization mechanism.
- Keep the existing overlap-prevention behavior, but revise and test it against the final single-table model, shop approval, service/barber/shop consistency, status transitions, and Europe/Berlin daylight-saving-time boundaries.

### Legacy bookings
- Retain `public.bookings` and its data. Do not drop or rename it.
- After a controlled cutover, stop creating new bookings in this legacy table. Keep it read-only for compatibility/history until a separately approved retirement decision.
- Do not run two independent live booking workflows long-term. During transition, overlap protection must account for both tables to avoid double-booking.

### Shop images
- Add a dedicated Storage bucket and explicit Storage policies.
- Public visitors may read only approved shop images; only authorized shop members may upload or remove files for their own shop.
- Enforce the six-image maximum in trusted server-side logic, not only in the browser.
- Current inspection found no Storage buckets, so this capability is not configured yet.

### Subscription billing
- Add provider-neutral `subscription_plans` and `shop_subscriptions` records.
- Proposed launch tiers: Basic €19/month and Professional €29/month, with a free trial. These are product proposals, not validated legal/payment terms and not yet implemented.
- Store provider customer/subscription identifiers, billing period, trial end, status, and webhook event IDs. Do not store card numbers or CVC.
- A verified payment-provider webhook, not a browser redirect, is the source of truth for subscription status.
- Select and validate a payment provider and merchant eligibility before implementing checkout or payouts. Customer payments for appointments are a separate product decision from shop subscription billing.

## 3. RLS and security rules

- Enable RLS on every exposed application table.
- Public reads are limited to approved, active shops, active public barber profiles, and active services belonging to those shops.
- Shop-owner/staff policies must scope through active `shop_members` membership and `shop_id`; never rely on a submitted shop ID alone.
- Customer policies must scope through the authenticated customer's own `user_id`.
- Writes to approval status, membership role, subscription status, and admin membership must be restricted to trusted server-side/admin paths.
- Every UPDATE policy needs both `USING` and `WITH CHECK` ownership predicates.
- Keep privileged `SECURITY DEFINER` functions in the non-exposed `private` schema, use a fixed safe search path, and grant execution only where required.
- Do not expose service-role or secret keys in browser code.
- Add tests for anonymous access, customer A vs customer B, shop A vs shop B, staff vs owner, suspended shops, and platform-admin-only actions.

## 4. Findings from the current read-only audit

- The GitHub branch currently contains only `index.html` and `README.md`; the website is still a static preview and its form does not send a real booking.
- Existing application tables currently contain zero rows; `private.platform_admins` contains one row. Preserve this admin entry.
- Existing `shops` has no owner field; `barbers` has `owner_user_id` but no `shop_id`; therefore ownership needs a normalized shop-level model.
- Existing RLS policies do not yet provide complete customer and shop-scoped access for `appointments` or shop-owner access for `shops`.
- The current overlap trigger checks both `appointments` and legacy `bookings`; it needs targeted review before changing the booking architecture.
- Supabase advisors reported leaked-password protection disabled, one private table with RLS but no policies, six unindexed foreign keys, and several overlapping permissive policies. Review these individually; do not blindly add policies to the private admin allowlist.
- No Storage buckets currently exist.
- Vercel reports a READY deployment, but the project is not marked live and SSO protection is enabled for deployments other than custom domains. Review launch access settings separately; do not weaken protection as part of a schema change.

## 5. Safe implementation sequence — not yet executed

1. Finalize and approve this domain model and status vocabulary.
2. Prepare a reversible migration plan with preflight checks and explicit preservation of `platform_admins`, `appointments`, and `bookings`.
3. Add normalized shop ownership, membership, profiles, shop approval, availability, and image metadata structures.
4. Add and test RLS policies and Storage policies with separate customer, shop-owner, staff, anonymous, and admin scenarios.
5. Make `appointments` the only live booking write path; verify overlap and DST behavior before cutover.
6. Implement the German marketplace UI and owner/admin dashboards against the approved schema.
7. Implement subscription billing only after provider and merchant eligibility decisions; verify signed webhooks.
8. Run Supabase security/performance advisors and end-to-end tests before any production release.

## 6. Explicit non-goals for this design commit

- No SQL is executed.
- No tables, policies, users, or data are changed.
- No deployment is triggered or promoted.
- No payment provider is connected.
- No sample/fake shops or bookings are inserted.
