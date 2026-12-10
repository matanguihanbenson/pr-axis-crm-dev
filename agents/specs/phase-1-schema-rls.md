# Phase 1, schema, RLS, roles, login and session

Phase: 1. Agent: `data`, with `test` for the RLS run. State today: code and migration done, it
needs a Supabase project to run.

## Goal

Apply every migration to a dev Supabase project and prove the isolation: a signed-in user reads
and writes only their own tenant's rows, and the admin reads health metadata only.

## Steps

1. Create or point at the dev Supabase project, and set `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
2. Apply `supabase/migrations/` in order, up to the newest file, including
   `20261128001100_tenant_membership.sql` and `20261128001200_membership_suspension.sql`.
3. Seed two test tenants with one member each.
4. Run `tests/rls-isolation.mjs` against the dev project and record the result.
5. Sign in on `/login` as each test user and confirm each sees only its own data.
6. Confirm the login rate limit with `tests/login-rate-limit.test.mjs`.

## Files it touches

`supabase/migrations/`, `.env.local` (not committed), `tests/support/database.mjs`,
`tests/rls-isolation.mjs`, `lib/auth/`, `lib/db/types.ts`.

## Checks

- `npm run typecheck`
- `npm run build`
- `tests/rls-isolation.mjs` passes with two tenants.
- One sign-in per test tenant, with its tenant name and its own contact count.

## Out of scope

- Prod. No migration runs on prod in this phase.
- A schema change that is not in the platform spec.
- Disabling RLS on any table, for any reason.
