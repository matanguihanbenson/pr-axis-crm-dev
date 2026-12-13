# Function surface and table coverage

Date: 2026-12-13. All of this runs on the **dev** database, never production.
The function test is read-only and can run against production; the table test
writes throwaway fixtures and must stay on dev.

## What a visitor could call before

The `anon` key (a visitor) could execute **20** functions in `public` because
they had no `revoke` and the default `PUBLIC` grant applied:

```
app_current_role()                         app_current_tenant_id()
archive_opportunity_row()                  contact_card_stats(uuid[])
contacts_source_immutable()                handle_new_user()
is_praxis_admin()                          label_team_message()
list_my_tenants()                          opportunities_refuse_closed_stage()
opportunities_validate_refs()              pipeline_stages_default_pipeline()
pipelines_enforce_limit()                  pipelines_protect_default()
profiles_active_tenant_must_be_membership() seed_tenant_defaults()
seed_tenant_lead_sources()                 seed_tenant_pipeline()
set_updated_at()                           validate_follow_up_owner()
```

Most are trigger functions, and `contact_card_stats` is security invoker, so
none returned another business's rows today. The hole was the default: every
new function was callable until someone remembered a `revoke`.

## What a visitor can call after

**None.** The migration
`supabase/migrations/20261213000000_close_function_surface.sql` runs:

```sql
revoke execute on all functions in schema public from public, anon;
```

and grants back only what a signed-in request needs, not a visitor:

| Function | Granted to | Why |
| --- | --- | --- |
| `app_current_tenant_id()` | `authenticated`, `service_role` | Every tenant policy calls it. |
| `app_current_role()` | `authenticated`, `service_role` | The owner-only write policies call it. |
| `is_praxis_admin()` | `authenticated`, `service_role` | The staff policies call it. |
| `contact_card_stats(uuid[])` | `authenticated` | A signed-in client calls this RPC on the opportunities card. It is security invoker, so RLS still filters it. |

`handle_new_user()` needs no grant: it is an auth trigger, and a trigger fires
without an EXECUTE check. The widened rules test creates users after the
revoke, so this is proven, not assumed.

**Visitor allowlist: empty.** The booking page reads the `public_tenants` view
and writes through a server route with the service role. No public function is
on that path. The view grant is unchanged.

## The allowlist test

`tests/function-surface.mjs`, run as `npm run test:function-surface`:

- Reads `pg_proc` in `public` and asks `has_function_privilege('anon', …)`.
- Compares the callable set with `ALLOWLIST` (empty).
- Fails with the signature for a new callable function (`NEW`), a listed
  function that no longer exists (`GONE`), or one that is no longer callable
  (`CLOSED`).
- It changes nothing, so it is safe against production.

### Proof that it fails when it should

```
grant execute on function public.contact_card_stats(uuid[]) to anon;
npm run test:function-surface
  function surface: 75 public function(s), 1 a visitor can call, 0 allowlisted.
  NEW contact_card_stats(p_contact_ids uuid[]): a visitor can call it, and it is not allowlisted
  RESULT FAIL (1)          exit 1

revoke execute on function public.contact_card_stats(uuid[]) from anon;
npm run test:function-surface
  function surface: 75 public function(s), 0 a visitor can call, 0 allowlisted.
  RESULT PASS             exit 0
```

## Table coverage

`npm run test:rls` now covers **53 of 53 tables** in `public`:

- Reads the catalog for every table: RLS flag, columns, `authenticated` grants
  and policies.
- Picks the ownership column: `tenant_id`, else `user_id`, else the row id for
  `tenants`.
- As a client of business A, reads B's rows through the API and expects 0 rows
  or a permission error.
- As the same client, runs a no-op write on B's rows (`tenant_id = B`, or the
  same owner value) and expects 0 rows or an error. It never deletes.
- Checks every client write policy has an owner rule
  (`app_current_tenant_id`, `auth.uid` or `is_praxis_admin`).
- Prints one line per table with the reason, and fails if any table fails.
  It also fails if fewer than 53 tables are seen.

Result: **53 of 53 pass**.

- **14** tables had a real B row in dev: `companies`, `contacts`,
  `lead_sources`, the five `mail_*` tables the test creates, `pipeline_stages`,
  `pipelines`, `profiles`, `tenant_members`, `tenant_modules`, `tenants`.
  Each returned 0 cross-tenant rows and 0 written rows.
- **30** tables had no B row in dev. Their line says `0 B row(s)` and the
  policy-shape check is the proof: RLS on, and every write policy names an
  owner. No line is skipped.
- **9** tables have no ownership column or no client grant
  (`booking_page_views`, `login_attempts`, `platform_*`, `request_attempts`,
  `support_ticket_messages`, `system_settings`, and the global `guides` and
  `providers`). Their line names the reason.

## Dev and production

- Both tests use `DATABASE_URL` from `.env.local` and point at the dev project.
- The function test reads only. Against production, run:

  ```
  DATABASE_URL='postgres://…' bun tests/function-surface.mjs
  ```

  It grants and revokes nothing and writes no row.
- The table test creates two tenants, two users and fixtures, then deletes them.
  It must not run against production.

## Checks

- `node scripts/check-tenant-scope.mjs`: 2 findings, both in the mail set
  (`lib/db/mail-tokens.ts:153`, `lib/db/mail.ts:122`). The mail build chat is
  working in those files now, so they were left alone as instructed. The check
  itself is green on every other read.
- `npm run test:function-surface`: pass, 75 functions, 0 anon-callable.
- `npm run test:rls`: pass, 53 of 53 tables.
- `npm run check:prohibited`: pass, 50 copy files, 0 findings.
