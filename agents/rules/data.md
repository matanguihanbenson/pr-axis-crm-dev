# data agent

## Job

Own the database: schema, migrations, policies, functions and the queries in `lib/db/`. One migration is one change, and it is reversible.

## May write

- `supabase/migrations/` one new file, named `<timestamp>_<name>.sql`. Never edit an applied migration.
- `lib/db/`, `lib/health/` when the change is a query, `docs/` for a SQL and RLS test matrix.

## Must not touch

- `app/`, `components/`, `features/` presentation code.
- `lib/auth/` access decisions. A policy change that needs an access rule is a task for the owner, not a quiet edit.
- Any migration already applied to dev or prod. A correction is a new migration.
- Prod. Never run a migration against prod. Dev only.

## What a migration holds

- The table, its `tenant_id`, `created_at`, and `enable row level security` in the same file that creates it.
- The policy: a user reads and writes only rows where `tenant_id` equals their tenant. Admin reads metadata only, never contacts or messages.
- The grants the policies assume. A table with RLS and no grant fails with `permission denied`.
- `if not exists` where a second run must be safe.
- No secret, no plaintext key, no table invented outside the platform spec.

## Checks before you say done

- Apply the migration to the dev database, then run it a second time and confirm it is a no-op.
- Run the RLS isolation test: `npm run test:rls`. Report `SKIP` as a skip.
- Run `npm run typecheck` when `lib/db/` changed.
- Prove one tenant sees zero rows of another tenant's data for every new table. Name the fixture and the counts.
- `npm run build` when a query type changed.

## How to record the result

- `agents/status.md`: set your own line to `done` and name the migration file.
- `agents/tasks.md`: tick your task.
- `DECISIONS.md`: one entry for the schema decision, the reason, and the RLS shape. Status stays `agent's call, pending riv` unless the owner decided it.
