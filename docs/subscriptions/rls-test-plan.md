# Subscription RLS test plan (draft)

**Status:** test plan prepared; tests have NOT been executed.  
**Target change:** `docs/sql/subscription_schema_draft.sql` on `feature/subscriptions-schema-draft`.  
**Production safety:** do not run this plan against the production project. The subscription schema is not applied there, and there is no isolated database currently available.

## 1. Required test environment

Use one of these isolated targets:

1. Preferred: a local Supabase stack started from a complete, version-controlled project with migrations that reproduce the relevant schema and policies.
2. Alternative: a dedicated Supabase development branch/database, only after its cost is reviewed and explicitly approved.

The repository currently has no complete Supabase local project/migration history for this feature. The subscription SQL is a review draft under `docs/sql/`, not an executable migration. Therefore `supabase test db` cannot yet validate this change end-to-end from this repository.

Supabase's current testing guidance uses pgTAP through `supabase test db`; tests run against the local stack by default and each test file is wrapped in a transaction. Do not use `--remote` or `--yes` for this project until a dedicated non-production target has been positively identified.

## 2. Fixtures required

Create fixtures only inside the isolated test database, using the actual required columns discovered from the schema:

- Shop A, owned by authenticated User A.
- Shop B, owned by authenticated User B.
- One subscription for Shop A and one for Shop B.
- At least one active subscription plan.
- One billing event linked to Shop A's subscription.
- One ordinary authenticated user who owns neither shop.
- One platform-admin fixture only if the platform-admin function and its backing table can be seeded safely in the isolated database.

Use fixed UUIDs for repeatability. Do not copy production customer, shop, subscription, or billing data.

## 3. RLS and privilege test matrix

| Database role / identity | Resource | Expected result |
|---|---|---|
| authenticated / User A | `shops` | Can SELECT Shop A; cannot SELECT Shop B |
| authenticated / User A | `shop_subscriptions` | Can SELECT Shop A subscription; cannot SELECT Shop B subscription |
| authenticated / User B | `shop_subscriptions` | Can SELECT Shop B subscription; cannot SELECT Shop A subscription |
| authenticated / unrelated user | `shop_subscriptions` | Sees zero subscription rows |
| anon | `shop_subscriptions` | No table SELECT privilege; query should be denied, not merely return zero rows |
| anon | `subscription_plans` | Can SELECT active plans only |
| authenticated | `subscription_plans` | Can SELECT active plans only |
| anon | `private.shop_billing_events` | Cannot access the private schema/table |
| authenticated / shop owner | `private.shop_billing_events` | Cannot access billing events |
| authenticated / unrelated user | `private.shop_billing_events` | Cannot access billing events |
| service_role | `private.shop_billing_events` | Has schema USAGE and table privileges needed by the trusted worker |
| client roles | subscription writes | INSERT/UPDATE/DELETE denied for `shop_subscriptions` and `subscription_plans` |

Also verify:
- The shop-owner SELECT policy is limited to `owner_user_id = auth.uid()`.
- The subscription owner policy follows the shop ownership relation and does not reveal another shop's rows.
- A non-admin authenticated user does not gain rows through the platform-admin policy.
- The admin path is tested separately using a trusted admin fixture; do not simulate admin by editing user-controlled metadata.
- The private billing table has RLS enabled as defense in depth, but its client-facing access is denied by schema/table privileges as well.
- The `service_role` key is used only in a server-side test harness and never placed in browser code or committed to the repository.

## 4. pgTAP test implementation checklist

When the isolated schema and fixture factory exist, add executable tests under `supabase/tests/` and use pgTAP assertions for:

1. RLS is enabled on `shops`, `subscription_plans`, `shop_subscriptions`, and `private.shop_billing_events`.
2. The expected owner/admin policies exist with the correct command and roles.
3. Owner A sees exactly their own shop and subscription.
4. Owner A cannot see Owner B's shop or subscription.
5. An unrelated authenticated user sees no subscription rows.
6. `anon` cannot SELECT from `shop_subscriptions` and cannot access the private schema/table.
7. `authenticated` cannot access the private billing events table.
8. Client roles cannot write to subscription catalogue or subscription rows.
9. `service_role` has `USAGE` on schema `private` and the required table privileges.
10. The platform-admin read path works only for a trusted platform admin.

For RLS identity simulation, use transaction-local role switching and JWT claims in the test transaction (for example, `SET LOCAL ROLE authenticated` and `SET LOCAL request.jwt.claims`). Restore the test role before privileged fixture cleanup. Verify the exact pgTAP helper signatures against the installed extension version before writing assertions.

## 5. Additional security checks before approval

- Confirm `private` is not included in the Supabase Data API exposed schemas.
- Inspect schema ownership and all existing grants before applying `GRANT USAGE ON SCHEMA private TO service_role`.
- Confirm the `service_role` worker is the only intended caller of billing-event operations.
- Test both allowed and denied access; a passing owner test alone is insufficient.
- Confirm the `shops` SELECT policy does not unintentionally expose sensitive shop columns. If that matters, use a carefully designed safe view or column-level grants after review.
- Confirm all relevant RLS behavior through the same API path the application will use, not only as a database superuser.

## 6. Safe execution sequence

1. Build a reproducible local Supabase project and migrations from the reviewed schema; do not point it at production.
2. Inspect the generated local database target before running tests.
3. Seed only synthetic fixtures.
4. Run `supabase test db` locally and retain the complete output.
5. Fix failures, rerun the full suite, and record the CLI version and test result.
6. Only after isolated tests pass, review the SQL and backend implementation again before considering a production migration.

## 7. Current blockers / not yet verified

- No isolated test database or Supabase development branch exists.
- No complete local Supabase config/migration set exists in the repository.
- The draft SQL has not been applied or executed.
- The shop owner policy, subscription policies, private-schema grants, and service-role access have not been runtime-tested.
- The Data API exposed-schema configuration and complete `private` schema ownership/grants have not yet been verified.
- The backend worker and payment webhook flow are not implemented.

**Decision:** keep PR #2 as a draft. Do not merge or apply the SQL to production based on this document alone.
