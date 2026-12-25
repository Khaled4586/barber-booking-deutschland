# Local Supabase test environment — setup guide

**Purpose:** run the subscription RLS tests against a disposable local PostgreSQL/Supabase stack, never against production.

## Current repository state (checked 2026-12-25)

- The repository currently contains `index.html`, `README.md`, and subscription review documents only.
- There is no `supabase/config.toml`, no `supabase/migrations/` directory, and no `supabase/tests/` directory on the feature branch.
- The hosted project has six migration-history entries, but their SQL source files are not present in this repository.
- The subscription schema remains a draft in `docs/sql/subscription_schema_draft.sql`; it is not a migration and has not been applied.
- The working environment used for this review does not have the Supabase CLI or Docker installed.

Consequently, the local stack cannot safely reproduce the current hosted schema yet. Do not run the subscription draft as a substitute for the missing base schema.

## Requirements

A computer running Windows, macOS, or Linux with:
- Docker Desktop / Docker Engine running.
- Supabase CLI installed and version recorded.
- Git installed.
- The repository cloned locally.

A phone alone is not sufficient to run the complete local Supabase stack with Docker. No paid Supabase branch is required for the local approach.

## Safe setup sequence

1. Clone the repository and check out `feature/subscriptions-schema-draft`.
2. Install Docker and the Supabase CLI using the official current Supabase CLI instructions for the computer's operating system.
3. Run `supabase --version`, `docker --version`, and `docker info`. Stop if Docker is not running.
4. Initialize Supabase local configuration only after checking that the repository still has no `supabase/config.toml`. Use `supabase init`; inspect the generated configuration before committing it.
5. Obtain a reviewed schema-only baseline for the existing app database using the Supabase CLI's documented schema-pull workflow. This is a read-only schema export from the hosted project, but it still requires authorized CLI access. Do not pull data, secrets, auth users, storage objects, or production records.
6. Review every generated migration. Ensure it contains schema definitions, policies, grants, functions and triggers needed for local behavior, but no production data or secrets. The six migration-history names alone are not enough to reconstruct the schema.
7. Add the subscription draft as a separate, clearly named local migration only after the baseline is complete and reviewed. Do not apply it to the hosted project.
8. Start the local stack with `supabase start`. Confirm the CLI reports a local database target.
9. Add synthetic fixtures and pgTAP tests under `supabase/tests/`.
10. Run `supabase test db` without `--remote`. Confirm the reported target is local before executing. Never add `--yes` to a command that could target a hosted database.
11. Save test output and fix all failures. Only a passing isolated suite can support a later production review.

## Important guardrails

- Never run `supabase test db --remote` for this work.
- Never use production data as test fixtures.
- Never commit database passwords, access tokens, API keys, or service-role secrets.
- Never expose the service-role key to browser code.
- Do not create a paid Supabase branch without explicit cost approval.
- Do not merge PR #2 or apply the subscription SQL to production as part of local setup.
- If the schema-only baseline cannot be exported and reviewed, stop rather than guessing missing tables, policies, or function definitions.

## Current decision

**Blocked pending a computer with Docker and a reviewed local baseline.** This document is setup guidance only; no local database has been created and no RLS tests have run.
