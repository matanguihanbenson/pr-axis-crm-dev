# Security video check: four holes

Date: 2026-12-13. Branch: `main`. Tree: 96 modified, 53 untracked, 2 deleted paths (session work in progress by another chat).

Method: read only. I read the tree, the git history and the migrations. I ran `npm run test:rls`. I did not edit app code, commit app code or install anything. I did not run a production build, so the source map answer rests on the config and the Next.js default, not on a built bundle. The dev server was not running during this check.

## Verdicts

| Hole in the video | Verdict |
| --- | --- |
| Exposed `.env` | No |
| Source maps shipped to the browser | No |
| Open `.git` folder | No |
| No row-level security | No |

## 1. Exposed `.env`

### Files that exist

| Path | In the tree | Tracked by git | Notes |
| --- | --- | --- | --- |
| `.env.example` | yes | yes | Placeholder values only, for example `your-anon-key`, `your-service-role-key`. |
| `.env.local` | yes | no | Ignored by `.gitignore:16`. Holds the real dev values. |

No other env file exists in the tree. `find` found no `.env` at any depth.

`git ls-files | grep -i "\.env"` returns `.env.example` only.

### History

`git log --all --name-only --format="" | grep -E "(^|/)\.env"` returns `.env.example` only. `.env.local` was never committed on any branch. The file was added once in `9deeb22 initial` and touched later, always the template.

### Secrets in the tree and history

I searched every tracked file for JWT bodies (`eyJhbGci`), Stripe live and test keys, Resend keys (`re_`), webhook secrets (`whsec_`), private key blocks and `postgres://user:password@host` URLs.

| Pattern | Result |
| --- | --- |
| JWT body | Two hits, both in `.agents/skills/modern-web-guidance/guides/js/js.md:281`, a URL parsing example with the header only, no payload and no signature. |
| `sk_live_` / `sk_test_` | One hit, the detector regex itself in `scripts/check-prohibited.mjs:70`. |
| `re_...` | None. |
| `whsec_...` | None. |
| Private key block | None. |
| Database URL with password | One hit, `tests/support/database.mjs:30`, the error text `DATABASE_URL must be postgres://user:password@host`. No real URL. |

Reports, specs, `agents/`, `plans/` and docs hold no key, token or password. The only password-like strings in tracked tests are fixtures such as `password = "wrong"` in `tests/login-lockout-pair.test.mjs:90`.

### `NEXT_PUBLIC_` names

Code uses four such names, all safe to ship:

| Name | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public API key. RLS limits it. |
| `NEXT_PUBLIC_APP_URL` | Site origin. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key, public by design. |

`.env.local` has the same three public names plus the server-only names. The secret names (`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `RESEND_API_KEY`, `CREDENTIALS_ENCRYPTION_KEY`, `PLATFORM_EMAIL_FROM`) carry no `NEXT_PUBLIC_` prefix, so Next.js does not inline them into a browser bundle.

### Service-role key in browser code

`lib/supabase/admin.ts:1` is `import "server-only"`. `getAdminSupabase` at `:14` reads `process.env.SUPABASE_SERVICE_ROLE_KEY`. A client component that imports it fails the build, because `server-only` throws in a browser bundle.

The two files under `components/` that import it do not carry `"use client"`:
- `components/admin/system/ModulesPanel.tsx:14`
- `components/admin/clients/ModulesCard.tsx:10`

Both are server components. All other 60 imports are in `lib/`, `app/` server files, route handlers or `proxy.ts`.

`lib/supabase/config.ts` exports only the URL and the anon key, and no secret.

Verdict: No. Nothing is exposed. The only copy of the real key sits in the ignored `.env.local` on the dev machine, which is how a local run works.

## 2. Source maps

- `next.config.ts` does not set `productionBrowserSourceMaps`. The key does not appear in the file, in `package.json`, in a `vercel.json` (there is none) or anywhere in the repo.
- `package.json` builds with `next build` and starts with `next start`, with no flag that enables maps.
- Next.js defaults to no browser source maps in a production build. A visitor can fetch `/_next/static/chunks/*.js`, but not a `.map` for it, and the chunk carries no `sourceMappingURL` comment.
- Server side maps exist only in `.next/server`, and `.next` is not a served folder. `.gitignore:8` ignores `.next/`.
- `public/` holds 116 files, all PNG screenshots under `public/help/`. None is a map.
- Maps do appear in `.next/dev/build/chunks/*.map`. Those are dev-mode artifacts of the running dev server, not of a production build, and they live outside `public/`.

What a map would give away if it were on: full source text of every client component, comments, internal route names, error copy and any string constant in the bundle. It would not give server code or env values, because those never enter a browser chunk.

Verdict: No, on the evidence of the config and the Next.js default. I did not inspect a production bundle because that needs a build.

## 3. Open `.git`

- `public/` holds one folder, `public/help/`, with 116 PNG files and nothing else. `find public -type f -not -name "*.png"` returns nothing.
- No `.git` directory or file exists under `public/`. The repository's `.git` sits at the project root, one level above `public/`, and Next.js serves only `public/` as static files.
- `git ls-files | grep -E "(^|/)\.(git|env|vercel|npmrc)"` returns `.env.example` and `.gitignore` only. No `.git/HEAD`, no packed refs, no hooks.
- `next.config.ts` has no `rewrites`, no `output: "export"` and no header or redirect rule for a dotfile. Its only headers are HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`.
- `proxy.ts:190` sends every path that is not a static image or `_next` asset through the session gate. A request for `/.git/config` would not find a file and would not reach a directory index.

Verdict: No. A visitor cannot read the repository over the site.

## 4. No row-level security

### What `npm run test:rls` proves

`tests/rls-isolation.mjs` signs in as two real users of two real tenants and uses the public anon key plus their sessions. Result: `RESULT PASS`, exit 0, every check a PASS. Samples:

- `tenant A cannot select tenant B's contact: rows returned: 0`
- `tenant A cannot update tenant B's contact: rows updated: 0`
- `tenant A cannot change tenant B's mail state: permission denied for table mail_messages`
- `a client cannot read tenant_credentials: permission denied for table tenant_credentials`
- `tenant A cannot add a person to tenant B's list: new row violates row-level security policy for table "contacts"`
- `a client sees only their own tenant row: rows returned: 1`

What it proves: a logged-in user of one business cannot read or change another business's contacts, mail, send counter, senders, outbox, domains, companies, sources, credentials, health events or tenant row through the API.

What it does not prove: it covers a subset of tables, not all 53. It does not test the anon role against every object. It does not test views or functions. It runs against the dev database, not production. A pass here is strong evidence, not a proof for every object.

### RLS state

All 53 tables in `public` have `alter table ... enable row level security`. I compared the list of `create table` names with the list of `enable row level security` lines: the difference is empty. There is no table with RLS off.

Policy scan: `grep -E "using \((true|TRUE)\)|with check \((true|TRUE)\)"` over all migrations returns 0 matches. No policy admits every row.

### Reachable with the public (anon) key

| Object | Kind | Policy or grant | Who and what |
| --- | --- | --- | --- |
| `public.public_tenants` | view | `grant select ... to anon`; view is `security_invoker = off` | Anyone with the anon key reads `id, slug, business_name, logo_url, brand_color, timezone, booking_link` for tenants whose status is `active`, `onboarding` or `ready_for_review` and not deleted. This is the booking page lookup. No contact, message, appointment or credential column. |

That is the whole anon surface from the migrations. Every other `public` table has no grant to `anon`. Several migrations say so in words and in SQL, for example `revoke all on public.opportunity_archive from public, anon` (`20261211001100_opportunity_archive.sql:39`).

Note on the view: it is deliberately security definer, so it reads `tenants` past that table's RLS. The column list is fixed and small, so the bypass exposes no tenant-private field.

### Reachable after login (authenticated)

All rows below are tenant scoped by `tenant_id = public.app_current_tenant_id()`, which resolves from `auth.uid()` through an unsuspended membership (`20261129000000_membership_choice_gate.sql:42`). `is_praxis_admin()` is the platform admin.

| Rule | Tables |
| --- | --- |
| Read and write own tenant only | `contacts`, `companies`, `appointments`, `forms`, `opportunities`, `tenant_nav_seen`, `notification_reads` (own user, own tenant) |
| Read own tenant, write own tenant as `client_admin` | `pipeline_stages`, `pipelines`, `lead_sources` |
| Read own tenant, insert own tenant | `messages`, `form_submissions`, `team_messages` (sender must be the caller), `inbox_reads` (own user) |
| Read own tenant | `workflow_runs`, `booking_presence`, `mail_messages`, `mail_send_ledger`, `mail_thread_senders`, `mail_outbox`, `mail_sending_domains`, `opportunity_archive` |
| Own row only | `profiles` (`id = auth.uid()`), `tenant_members` (`user_id = auth.uid()`), `guide_votes`, `guide_views` |
| Published content only | `guides` (`status = 'published'`) |
| Available providers only | `providers` (status `available`, or `beta` enabled for the caller's active tenant) |
| Support, own tenant, no internal notes | `support_tickets`, `support_ticket_messages` |
| Platform admin only | `tenants` (select), `health_events`, `heartbeats`, `audit_log` (select and insert), `tenant_notes`, `onboarding_invites`, `onboarding_progress`, `tenant_invites`, `invoices`, `system_settings`, `providers`, `tenant_modules`, `tenant_module_features` |
| No policy, service role only | `tenant_credentials`, `platform_modules`, `platform_module_features`, `mail_spend_alerts`, `mail_reply_tokens`, `booking_page_views`, `booking_attempts`, `request_attempts`, `login_attempts`, `oauth_states`, `oauth_connect_links` |

Two exceptions worth naming:

- `guides` is global content, readable by any logged-in user of any business. It holds help articles, not customer data. `guides` is also empty in the dev database, because the help text lives in `lib/guides-content.ts`.
- `providers` is a shared catalogue. The policy gates beta providers per tenant, so one business does not see another's beta rows.

### Views and functions

Views:
- `public_tenants`: security definer, covered above.
- `inbox_messages` (`20261209000900_team_inbox.sql:38`): `security_invoker = true`, so the caller's RLS applies to `team_messages` and `messages` underneath. No bypass.

Functions:
- 74 distinct function names are created in `public`. The migrations carry 120 `security definer` lines, so most of them are definer functions.
- 56 have `revoke all ... from public, anon`, so the anon key cannot call them. That includes the dangerous shapes: `reset_tenant_data`, `delete_tenant_customer_data`, `merge_tenant_contacts`, `restore_tenant_record`, `admin_list_tenant_users`, all `revoke_user_session` variants, `save_oauth_credential`, `apply_appointment_template`, `contact_activity_page` and every booking write (`create_capacity_booking`, `booking_queue_*`, `record_booking_attempt`, `record_booking_page_view`).
- 22 have no revoke: `app_current_role`, `app_current_tenant_id`, `archive_opportunity_row`, `contact_card_stats`, `contacts_source_immutable`, `handle_new_user`, `is_praxis_admin`, `list_my_tenants`, `opportunities_refuse_closed_stage`, `opportunities_set_closed_at`, `opportunities_sync_contact_stage`, `opportunities_validate_refs`, `pipeline_stages_default_pipeline`, `pipelines_enforce_limit`, `pipelines_protect_default`, `profiles_active_tenant_must_be_membership`, `seed_tenant_defaults`, `seed_tenant_lead_sources`, `seed_tenant_pipeline`, `set_updated_at`, `stage_rename_sync_contact_stage`, `validate_follow_up_owner`. Most are trigger functions, which take a `record` argument and cannot be called through the REST API. The rest take no argument and return only the caller's own claims: `app_current_tenant_id()` and `app_current_role()` read `auth.uid()`, `is_praxis_admin()` reads the caller's profile, `list_my_tenants()` returns the caller's memberships. `contact_card_stats(uuid[])` is not security definer, so RLS still filters it.
- One function sets `search_path = public` rather than `''`: `archive_opportunity_row` and many older ones. A caller who can create an object in a schema earlier on the path could shadow a table. With no anon or authenticated `create` grants in `public`, this is a hardening item, not an open door.

Verdict: No, with two notes. The anon key reaches one narrow view by design, and 22 functions stay executable by anon because they were never revoked. Neither returns another business's rows today.

## Fixes if a hole were open

| Hole | Fix |
| --- | --- |
| `.env` | Keep `.env.local` ignored. Keep secrets out of `NEXT_PUBLIC_`. Keep every service-role read behind `server-only`. Rotate the key if the file ever leaves the machine. |
| Source maps | Keep `productionBrowserSourceMaps` unset. Never copy `.next` into `public/`. |
| `.git` | Keep the repository root outside `public/`. Never add `output: "export"` with the repo root as the export folder. |
| RLS | Add a test row for every new table. Add `revoke all on function ... from public, anon` to every new function by default, then grant the one role that needs it. Prefer `set search_path = ''` with full names in the body. |

## Priority

All four are closed, so no fix is urgent. If I had to pick one to harden first, it is number 4, and the specific item is the function surface: 22 functions stay executable by the anon key because no revoke was written, and each new migration adds more. The database is protected by policy today, but the default is "callable" and the safety depends on someone remembering the revoke in every migration. A blanket revoke at the end of each migration, plus a test that asserts no anon-executable `security definer` function exists outside a short allow list, turns that habit into a gate.
