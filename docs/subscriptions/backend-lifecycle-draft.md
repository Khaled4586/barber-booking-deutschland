# Subscription lifecycle and backend integration (DRAFT)

**Status:** Design specification only. No backend functions, payment provider, scheduled job, or database migration has been deployed by this document.

## 1. Scope and commercial rules

- A subscription belongs to a **shop**, not an individual barber. It covers barbers linked to that shop through `barbers.shop_id`.
- Proposed plans: Basic €19/month and Professional €29/month. Proposed trial: 14 days. These values remain proposals until confirmed and legally/payment-provider validated.
- Customers book for free. The barber/shop collects the appointment payment directly at the shop; the platform does not take a booking commission in this initial model.
- Subscription lifecycle states: `trial`, `active`, `past_due`, `expired`, `cancelled`.
- No provider is selected. Do not assume Stripe or any other provider is available to an owner resident in Algeria. Confirm merchant eligibility, KYC, settlement country/currency, fees, refunds, and tax obligations first.

## 2. Trust boundaries

1. Browser clients may read only the plan information and the current shop subscription permitted by RLS.
2. Browser clients must never write subscription status, price snapshots, provider references, payment timestamps, billing events, or shop ownership.
3. Only authenticated server-side code may create trials, start checkout, process verified provider events, renew subscriptions, or change billing state.
4. Keep the Supabase service-role key and provider secrets exclusively in server-side secret storage. Never return them to the browser or log them.
5. Verify that the authenticated actor owns the shop before creating or viewing a shop-scoped billing session. Verify barber-to-shop association server-side; do not trust a client-supplied shop ID by itself.
6. Keep the billing event inbox schema private and inaccessible through the public client API. Confirm schema exposure and grants in the target Supabase project before deployment.

## 3. Suggested server-side interfaces

These are logical contracts, not deployed endpoints. Names and transport (Edge Functions, server routes, or another trusted worker) are implementation choices.

### Create or start a trial

Input: authenticated user context, shop ID, plan ID.

Server must:
- Confirm the user owns the shop using trusted database state.
- Confirm the plan exists and is active.
- Confirm the shop has no current `trial`, `active`, or `past_due` subscription.
- Create one trial using a database transaction and store immutable plan/price/currency/interval snapshots.
- Set `trial_ends_at` from server time and the configured trial duration; never accept the end date from the browser.
- Make retries safe: a repeated request must not create a second current subscription.
- Return only the subscription summary needed by the owner UI.

### Create a checkout session

Input: authenticated owner context, shop ID, subscription ID (or approved plan change).

Server must:
- Re-check ownership and subscription eligibility.
- Create the provider checkout session using server-held credentials.
- Store only the provider customer/subscription references and non-sensitive metadata needed for reconciliation.
- Return the provider's hosted checkout URL. Do not accept client-supplied price amounts.

### Receive a provider webhook

The webhook handler must perform these steps in order:

1. Read the exact raw request body required by the provider's signature scheme.
2. Verify the signature and timestamp using the provider's official SDK/specification and server-held webhook secret. Reject invalid signatures before making billing changes.
3. Validate provider account/environment and required event fields. Do not trust metadata as proof of shop ownership.
4. Insert the event into `private.shop_billing_events` using the unique pair `(payment_provider, provider_event_id)`. A duplicate event is acknowledged as already received and must not be applied twice.
5. Claim/process the event atomically. Use a transaction and row lock or an equivalent single-worker claim strategy so two concurrent deliveries cannot both apply the same event. A unique event ID alone does not make the entire processing workflow atomic.
6. Resolve the subscription using a trusted provider reference already associated with the local subscription. Reject or quarantine events that cannot be mapped safely.
7. Apply only allowed, validated state transitions in the same transaction as marking the event processed. Record a concise error code on failure; do not store raw card data, secrets, or full unfiltered webhook payloads.
8. Return a success response only after durable receipt. For transient processing failures, use a retryable response according to the provider's delivery contract; preserve the event for safe retry.

Webhook processing must be idempotent for both duplicate deliveries and out-of-order events. Where the provider supplies event creation time, compare it with the last applied provider event/version and do not let an older event overwrite newer subscription state. Prefer provider API reconciliation for ambiguous sequences.

## 4. State transition rules

| Current state | Verified condition | Result |
|---|---|---|
| trial | Trial deadline reached and no paid activation | expired |
| trial | Verified first successful subscription/payment activation | active |
| active | Verified renewal succeeds | active; advance paid-through period and set last_payment_at |
| active | Renewal payment fails | past_due, subject to an explicitly approved grace policy |
| past_due | Verified payment recovery | active; clear/resolve grace deadline |
| past_due | Grace deadline passes without recovery | expired |
| active | Owner requests cancellation | cancelled or scheduled cancellation, according to provider semantics |
| cancelled | Provider confirms cancellation effective | cancelled |
| expired | New valid checkout/subscription is completed | active |

Do not treat a checkout-session-created event as proof of payment. Use the provider's authoritative subscription/invoice/payment event and reconcile with the provider API where necessary.

Cancellation semantics must be explicit before implementation: immediate cancellation versus end-of-paid-period cancellation. If cancellation is scheduled for period end, preserve access until the paid-through date and represent the scheduled end separately rather than prematurely setting the subscription to `cancelled`.

## 5. Trial expiry and renewal worker

A trusted scheduled worker should periodically:
- Find trial subscriptions whose `trial_ends_at <= now()` and that have not been activated.
- Transition them to `expired` transactionally, with a concurrency-safe condition so repeated worker runs are harmless.
- Reconcile subscriptions marked `past_due` against verified provider state and the approved grace-period policy.
- Record operational outcomes without exposing customer/payment secrets.

The worker must be safe to run more than once. Use bounded batches, database transactions, observability, and retry handling. Choose Supabase Scheduled Edge Functions, another scheduler, or a queue only after deployment architecture and costs are reviewed. This document does not create a cron job or enable an extension.

## 6. Grace period policy — decision required before launch

The schema has a nullable `grace_period_ends_at` field, but no duration is approved. Do not silently assume a 7-day or other grace period. Before launch, decide:
- Whether a grace period exists;
- Its exact duration;
- Whether shop booking pages remain visible during it;
- Whether new bookings can be created during it;
- What happens to already confirmed appointments;
- Whether cancellation is immediate or at paid-through date.

Until that policy is approved, do not automate a grace-period expiry transition.

## 7. Data integrity and operational safeguards

- Enforce one current subscription per shop with the draft's partial unique index; still handle uniqueness conflicts cleanly in application code.
- Snapshot plan name, amount, currency, and interval at subscription creation. Plan edits must not rewrite historical invoices/subscription terms.
- Store provider event IDs uniquely and process each event exactly once logically, even when delivery is at least once.
- Do not store full payment-card data. Store only provider references and minimal audit metadata.
- Keep all timestamps in UTC (`timestamptz`); render local time in the UI.
- Update `updated_at` explicitly in trusted backend writes unless a verified database trigger is added later.
- Add audit logs for owner-initiated cancellation and administrative overrides.
- Provide a reconciliation process for webhook outages and mismatches between provider state and local state.
- Define retention, privacy, refund, invoice, and tax handling with the selected provider and applicable German/EU and Algerian requirements.

## 8. Required tests before production

1. Two simultaneous trial-creation requests for one shop: only one current subscription exists.
2. A user who does not own a shop cannot create checkout or read its subscription.
3. Forged or invalid webhook signature: no event changes subscription state.
4. Duplicate webhook delivery: no duplicate payment/period extension.
5. Two concurrent deliveries of the same event: only one state transition is applied.
6. Out-of-order renewal/failure/cancellation events: older events do not overwrite newer verified state.
7. Trial expiry worker run repeatedly: no harmful duplicate effects.
8. Failed renewal, recovery, grace expiry, and cancellation boundary cases.
9. Provider API unavailable: retry/reconciliation works without falsely activating a subscription.
10. Browser/network inspection confirms no service-role key or provider secret is exposed.

## 9. Deployment checklist

- [ ] Confirm merchant/provider eligibility for the platform owner and settlement destination.
- [ ] Confirm final plan prices, trial length, grace policy, and cancellation semantics.
- [ ] Review the existing Supabase schema, grants, RLS, and private-schema exposure against the live project.
- [ ] Implement server-side endpoints and webhook verification.
- [ ] Implement atomic event claiming and state transitions.
- [ ] Implement the scheduled lifecycle worker and monitoring.
- [ ] Test against provider sandbox and an isolated database.
- [ ] Review legal, tax, privacy, invoice, refund, and consumer terms.
- [ ] Obtain explicit approval before applying any SQL to production or merging the schema PR.

**Important:** The companion SQL file is a draft only. Static inspection of SQL/documentation is not a PostgreSQL execution test. Nothing in this specification has been deployed.
