# Tenant-scope audit

Written 13 Dec 2026. The check is `scripts/check-tenant-scope.mjs`, run as
`npm run check:tenant-scope`. It exits 1 on any finding, on a new unheld read,
and on an allowlist entry that no longer matches. It is green now.

## How the check decides a read is held

It reads the migrations for the business tables (42, from a `tenant_id` column)
and for the tables whose RLS policy binds a row to `app_current_tenant_id()` (31).
It then reads every server action (`"use server"`), every `app/api/**/route.ts`,
every `lib/db/**/*.ts`, and `lib/n8n/**` because the trigger module writes
`workflow_runs` itself. For each `.from("table")` on a business table it takes
the whole statement chain and answers:

1. **Tenant filter**: `tenant_id` (or `business_id`) with `eq` or `in` in the
   same chain, or `id`/`slug`/`phone_number` on the `tenants` row, or an insert
   or upsert whose rows carry a `tenant_id` value. This holds even when the
   client is the service role.
2. **Tenant RLS**: the client is the signed-in user's client (`supabase`,
   `getServerSupabase()`) and the table has a policy bound to
   `app_current_tenant_id()`.
3. **Written reason**: a comment within 25 lines says why the read crosses
   businesses. For the service role (`admin`, `getAdminSupabase()`) it says
   "service role". For an admin-only table (`is_praxis_admin()` and no tenant
   policy) it names the Praxis admin staff screen. In both cases a client
   request still reads nothing: the service role is used only behind an admin
   gate, and RLS admits only a praxis_admin.

A new read with none of these is a finding. The check trusts the repo's client
names; a receiver it cannot place is a finding, never a guess. Security-definer
RPCs keep their checks in SQL and are not counted. `profiles` is not business
data: it is read by the user's own id.

## The probe

Added `lib/db/tmp-scope-probe.ts` with one function reading `contacts` and no
filter:

```ts
export async function probeUnheldContacts(admin: SupabaseClient) {
  return admin.from("contacts").select("id, tenant_id");
}
```

The check printed exactly this line and exited 1:

```
lib/db/tmp-scope-probe.ts:5: contacts select: service-role read with no written reason
```

The file was then removed.

## The count now

```
tenant-scope: 311 read(s) checked: 280 tenant filter, 12 tenant RLS, 12 written reason, 7 allowlisted, 0 finding(s).
allowlist: 4 of 4 entry(s) used.
```

- 280 held by a tenant filter.
- 12 held by a one-business RLS policy.
- 12 held by a written reason: 6 admin-only staff reads and 6 service-role
  calls that must cross businesses.
- 7 allowlisted for the mail build chat.
- 0 findings.
- 311 is one more than last time because the telephony lookup now writes its
  two business keys as two chains instead of one shared builder, so the same
  work is two counted reads instead of one.

## Closed, by filter (12)

| Where | What | How |
| --- | --- | --- |
| `lib/db/notes.ts` | `tenant_notes delete` by note id | The delete now takes `tenantId` and filters on it. The admin note action passes the client's tenant, so a note id from another business matches nothing. |
| `app/(admin)/admin/clients/actions.ts` | `tenant_notes select` by note id | The same `tenantId` filter is on the read. |
| `lib/db/onboarding.ts` (7 lines) | `onboarding_invites update` for sent, used, failed, reset and submit | Each update now filters on the invite's `tenant_id`, taken from the invite row or the tenant in scope. |
| `app/api/n8n/log/route.ts` (2 lines) | `workflow_runs update` by run id | Both the claim and the reopen now filter on `payload.tenantId`. The run is already looked up by tenant; this is a second lock. |
| `app/api/webhooks/telephony/route.ts` | `tenants select` by slug or called number | The lookup now puts `.eq("slug", ...)` or `.eq("phone_number", ...)` in the same chain. Both are one-business keys. |

## Closed, by written reason (12)

| Where | What | Why a filter cannot do it |
| --- | --- | --- |
| `lib/db/health.ts` | `health_events select` | The admin dashboard lists open events for every business. RLS admits only a praxis_admin; the client detail still passes one tenant. |
| `lib/db/health.ts` | `health_events update` | One event id from the admin health screen. RLS admits only a praxis_admin. |
| `lib/db/audit.ts` | `audit_log select` | The admin audit screen shows every business. RLS admits only a praxis_admin. |
| `lib/db/admin-nav-badges.ts` (2 lines) | `audit_log select` and `health_events select` | The admin nav badge counts every business waiting on the platform team. RLS admits only a praxis_admin. |
| `lib/db/notification-feed.ts` | `health_events select` | The admin notification feed lists open issues across every business. RLS admits only a praxis_admin. |
| `lib/db/module-health.ts` | `workflow_runs select` | The System, Modules run chart counts runs for every business. The admin route is gated by `requireAdminRequest`. |
| `lib/db/booking-link-backfill.ts` | `tenants select` | A one-time operator backfill must find every business with an empty link. |
| `lib/db/signup.ts` | `tenants select` | A new signup has no tenant yet, and the slug must be free across the platform. |
| `lib/db/onboarding.ts` | `tenant_members select` by user id | An owner reads their own memberships before a business is active. The user's own id is the key. |
| `app/(admin)/admin/clients/actions.ts` (2 lines) | `tenant_members select` by user id | An admin action counts the login's remaining businesses before an account ban. Every business must be read. |

## Left for the build chat (7, allowlisted)

These are in the mail set and were not opened. The allowlist is counted, so a
new read of the same kind in the same file fails the check, and a fix that
removes one keeps the check red until the entry is deleted.

- `lib/db/mail-outbox.ts`: `mail_outbox update` 2 (`:117`, `:138`).
- `lib/db/mail-tokens.ts`: `mail_reply_tokens select` 2 (`:58`, `:111`) and
  `mail_reply_tokens update` 1 (`:146`).
- `lib/db/mail.ts`: `mail_messages select` 2 (`:120`, `:155`).

## The pre-push set

`npm run check:tenant-scope` is its own npm command. There is no pre-push hook,
no husky directory and no script that runs on push in this repo, so it was not
added to one. A hook would live in `.git/hooks` and would not be committed.

## The test that keeps it honest

`tests/tenant-scope.test.mjs` runs the check on
`tests/fixtures/tenant-scope`, a small fixture with one held read and one bare
read. It asserts exit 1, that the bare read is named as
`lib/db/fixture.ts:8: contacts select: service-role read with no written reason`,
and that the held read is not named. A change that stops reporting a bare read
fails this test.

## Checks

- `node scripts/check-tenant-scope.mjs`: exit 0, 311 reads, 0 findings, 7
  allowlisted.
- `node --test tests/tenant-scope.test.mjs`: 1 of 1 pass.
- `npm run typecheck`: fails only on another chat's untracked
  `scripts/check-help-labels.ts` (`'clean' is possibly 'undefined'` twice). No
  changed file in this batch has a type error. That file was left alone as
  instructed.
- `npm run test:rls`: `RESULT PASS`.
- `npm run check:prohibited`: exit 0, 50 copy files, 0 findings.
