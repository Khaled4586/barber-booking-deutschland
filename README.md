# Barber Booking Deutschland

Responsive German-first barber booking web app foundation (Next.js App Router, TypeScript, Supabase).

## Implemented
- Responsive black-and-gold landing page.
- Booking request page connected to the primary `appointments` table and authenticated customer profiles.
- Barber shop applications are created atomically through a restricted database RPC; failed submissions cannot leave an orphan shop record.
- Requests are inserted with `pending` status; the interface does not claim that a time slot is confirmed.
- Supabase browser client configured with public environment variables.
- PWA manifest.
- Legal information page placeholders (must be completed before public launch).

## Database migrations

The SQL files in `supabase/migrations/` record the three shop-registration changes applied to the existing Barber Booking Supabase schema. They are not a complete fresh-project bootstrap: the earlier marketplace, RLS, and admin migrations must already be present. The shop-registration RPC is implemented as a `SECURITY DEFINER` function in the non-exposed `private` schema, with a `SECURITY INVOKER` public wrapper and execution restricted to authenticated users.

## Local setup
1. Install Node.js 20.9 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` using the Supabase project URL and anon/publishable key. Never put a service-role key in browser variables.
5. Run `npm run dev` and open http://localhost:3000.
6. Run `npm run build` before deployment.

## Supabase schema expected by booking form
- `barbers(id, name, shop_name, city, is_active)`
- `services(id, barber_id, name, price, duration_minutes)`
- `bookings(barber_id, service_id, customer_name, customer_phone, booking_date, booking_time, status)`

The form uses the public client and existing RLS permissions. If RLS blocks reads or inserts, review the policies deliberately; do not disable RLS or expose service-role credentials.

## Required next engineering steps before production
- Validate the actual Supabase schema and production environment.
- Implement server-side validation and an atomic availability/overlap check. The current form creates a pending request only and does not guarantee availability.
- Customer authentication and role-based customer access remain future work.
- Barber login at `/barber/login` and a barber dashboard at `/barber/dashboard` are implemented. A barber can see and update only booking status for the barber record linked to their Supabase Auth user.
- The `barbers.owner_user_id` column links one Auth user to one barber record. Create/invite the Auth user first, then assign its UUID to the intended barber row using a trusted admin process; never expose a service-role key in the browser.
- The dashboard supports reviewing requests, confirming, rejecting, and marking confirmed appointments as completed.
- Define shop ownership and tenant isolation before adding shop administration.
- Add email/SMS notifications, rate limiting, abuse protection, audit logging, monitoring and backups.
- Complete and review Impressum and GDPR privacy information; placeholders are not publishable legal documents.
- Add tests for validation, authorization, time zones, concurrent booking attempts and mobile accessibility.

## Status
This is a functional MVP foundation, not yet a complete production booking marketplace. Confirmed availability, accounts, dashboards, payment processing and legal launch readiness are not implemented.
