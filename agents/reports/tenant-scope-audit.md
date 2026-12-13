# Tenant-scope audit

Written 13 Dec 2026. The check is `scripts/check-tenant-scope.mjs`, run as
`npm run check:tenant-scope`. It exits 1 on any finding.

## How the check decides a read is held

It reads the migrations for the business tables (42, from a `tenant_id` column)
and for the tables whose RLS policy binds a row to `app_current_tenant_id()` (31).
It then reads every server action (`"use server"`), every `app/api/**/route.ts`,
every `lib/db/**/*.ts`, and `lib/n8n/**` because the trigger module writes
`workflow_runs` itself. For each `.from("table")` on a business table it takes
the whole statement chain and answers:

1. **Tenant filter**: `tenant_id` (or `business_id`) with `eq` or `in` in the
   same chain, or `id`/`slug` on the `tenants` row, or an insert or upsert whose
   rows carry a `tenant_id` value. This holds even when the client is the
   service role.
2. **Tenant RLS**: the client is the signed-in user's client (`supabase`,
   `getServerSupabase()`) and the table has a policy bound to
   `app_current_tenant_id()`. A table with only an `is_praxis_admin()` policy
   does not count; the admin policy admits every business.
3. **Stated service role**: the client is the service role (`admin`,
   `getAdminSupabase()`) and a comment within 25 lines says "service role" or
   "service-role". A service-role call with no written reason is a finding.

The check trusts the repo's client names. A receiver it cannot place is a
finding, never a guess. Security-definer RPCs keep their checks in SQL and are
not counted. `profiles` is not business data: it is read by the user's own id.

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

The file was then removed. The check no longer names it.

## The count

```
tenant-scope: 310 read(s) checked: 267 tenant filter, 12 tenant RLS, 0 service-role reason, 31 finding(s).
```

- 267 held by a tenant filter.
- 12 held by a one-business RLS policy.
- 0 held only by a written service-role reason. No call in the scanned set has
  that comment today.
- 31 findings. They are listed below.

## What I fixed

`lib/n8n/client.ts`: three `workflow_runs` statements were held only by the run
id, not by the business. The duplicate lookup, the reclaim of a failed run, and
the failure update now each filter on `tenant_id` as well. The run id is already
unique and app-minted, so this is a second lock, not a behaviour change.

The check reported these three before the fix and does not report them now.

## What waits for the build chat

All of these are in files owned by another chat: `lib/db/**`, the mail set,
`app/api/**` and `app/(admin)/**`. The reasons are the check's own words.

### The mail set (do not fix here)

- `lib/db/mail-outbox.ts:117`, `:138`: `mail_outbox update` from the service
  role by row id. Needs a tenant filter or a written reason.
- `lib/db/mail-tokens.ts:58`, `:111`: `mail_reply_tokens select` by token or
  address, and `:146` `mail_reply_tokens update` by row id. The sender is not
  signed in, so this needs a written reason.
- `lib/db/mail.ts:117`, `:152`: `mail_messages select` by provider message id.

### Admin and platform reads in `lib/db`

- `lib/db/health.ts:11`: `health_events select` with an optional tenant filter.
  With no filter it returns every business. Add a required filter or a reason.
- `lib/db/health.ts:29`: `health_events update` by event id only.
- `lib/db/notes.ts:50`: `tenant_notes delete` by note id only. Add the tenant.
- `lib/db/audit.ts:103`: `audit_log select` with an optional tenant filter.
- `lib/db/admin-nav-badges.ts:40`: `audit_log select` across every tenant for
  the admin badge count.
- `lib/db/admin-nav-badges.ts:102`: `health_events select` across every tenant.
- `lib/db/notification-feed.ts:230`: `health_events select` across every tenant.
- `lib/db/module-health.ts:23`: `workflow_runs select` across every tenant for
  the run chart.
- `lib/db/booking-link-backfill.ts:25`: `tenants select` across every tenant.
- `lib/db/signup.ts:50`: `tenants select` by slug at sign-up.
- `lib/db/onboarding.ts:200`, `:785`, `:1201`, `:1222`, `:1259`, `:1292`,
  `:1568`: `onboarding_invites update` by invite id.
- `lib/db/onboarding.ts:1329`: `tenant_members select` in the owner repair path.

### API routes

- `app/api/n8n/log/route.ts:141`: `workflow_runs update` by run id only. Add
  `tenant_id`.
- `app/api/n8n/log/route.ts:193`: the same update on the reopen path.
- `app/api/webhooks/telephony/route.ts:284`: `tenants select` to resolve the
  called number. Held by the number, not by a business id; needs a reason.

### Admin actions

- `app/(admin)/admin/clients/actions.ts:1165`: `tenant_notes select` by note id.
- `app/(admin)/admin/clients/actions.ts:1821`, `:1974`: `tenant_members select`
  by tenant id through the user client. The admin RLS policy admits every
  business, so the check does not count it as one-business RLS.

## Top five service-role callers

Counted per file, whether or not the call has a written reason:

1. `lib/db/onboarding.ts` 8. Sending and resending onboarding links, marking an
   invite sent, and linking the owner membership. The invitee has no session
   yet, so the service role is the only client that can read the invite.
2. `lib/db/mail-tokens.ts` 3. Minting and checking single-use reply tokens for
   inbound mail. The sender is not signed in.
3. `lib/db/mail-outbox.ts` 2. Claiming and marking an outbound mail row for a
   provider send. The worker has no session.
4. `lib/db/mail.ts` 2. Recording an inbound message and finding its duplicate by
   provider id.
5. `app/api/n8n/log/route.ts` 2. Closing a workflow run and recording the send
   from the n8n write-back key.

## Checks

- `node scripts/check-tenant-scope.mjs`: exit 1, 31 findings, all listed above
  and none in `lib/auth`, `lib/http`, `lib/n8n`, `scripts`, `tests` or
  `agents/rules`.
- `npm run typecheck`: exit 1, and only on another chat's untracked
  `scripts/check-help-labels.ts` (`'clean' is possibly 'undefined'` twice). No
  changed file in this batch has a type error. The file is their half-written
  help check, so it was left alone. The build does not typecheck until that
  line is fixed.
- `npm run test:rls`: `RESULT PASS`.
- `npm run check:prohibited`: exit 0.
