# pr-axis CRM — Audit grant and booking-link backfill button spec

Status: DRAFT, split out of the self-serve restructure spec (D-212). Awaiting the product owner's approval.
Date: 7 December 2026.
Repo: matanguihanbenson/pr-axis-crm-dev, branch main.
Scope: this repo only. This spec covers the service-role audit read and the admin surface for the existing booking-link backfill and nothing else.
Supersedes: Target 7 of `pr-axis-crm-self-serve-restructure-spec.md`. The parent spec keeps its history; this file is the shippable instruction.

## 1. Problem

`20261129000400_audit_append_only.sql` revoked every privilege on `audit_log` from every application role and re-granted SELECT only to `authenticated`. The admin audit reader runs as the service role, so it fails with 42501 and the System audit view cannot show a tenant's history. Separately, the booking-link backfill exists only as `scripts/backfill-booking-links.ts`, so an admin cannot run it from the app.

## 2. What this spec changes

Files:

- One new timestamped migration.
- `lib/db/booking-link-backfill.ts`: the existing helper. Wire a caller; do not rewrite it.
- `app/(admin)/admin/system/actions.ts`: one admin-gated server action.
- The System page's Settings surface (`components/admin/system/SettingsPanel.tsx`) and one client button component: the button.

No route is added, renamed or removed. No table or column is added. No secret is read, written or re-encrypted by this spec.

## 3. Requirements

1. Add `grant select on table public.audit_log to service_role`. SELECT only. The table stays append-only: no insert, update or delete is granted, no policy is changed, and the existing revoke from every other application role stays.
2. Add an admin-only server action that calls the existing `backfillBookingLinks()` helper with the app origin. Do not reimplement the fill, and do not change the helper's rule that an empty check is repeated on the write.
3. The action requires the admin context before any work, calls the service-role client server-side only, records an audit entry naming the filled and skipped counts, and revalidates the System page.
4. Expose the action as a button on the System page, not as an automatic migration and not as a scheduled job. The button shows a pending state, a success toast only after the server confirms, and an error message on failure.
5. The helper fills only tenants whose stored `booking_link` is null or empty. A custom link an admin pasted is never replaced, and a second run fills nothing.
6. Do not include secret re-encryption in the migration. Legacy plaintext secrets are handled by their own read-path fix, not by a bulk rewrite.
7. `scripts/backfill-booking-links.ts` already exists and already calls the helper. Record that check as "exists"; the CLI script is not the admin surface.

## 4. Hard rules

- Additive only. The grant adds permission; nothing is removed or tightened.
- No existing tenant row is updated except a `booking_link` that was empty, which is the helper's defined behavior.
- No new dependency, table, column, route or module id.
- The service-role client never leaves the server, and no secret is rendered to the client.
- The admin action and the button are both gated; a non-admin request must fail before any read or write.

## 5. Out of scope

| Item | Where it belongs |
| --- | --- |
| Niche catalogue, signup contract, template resolution | Deferred (D-213) |
| Billing and trial foundation | Deferred (D-214) |
| Custom roles | Deferred (D-215) |
| Dashboard corrections | `pr-axis-crm-dashboard-correctness-spec.md` |
| Booking confirmation, notes, calendar file | `pr-axis-crm-booking-confirmation-spec.md` |
| Re-encrypting legacy plaintext secrets | Its own fix spec |
| Any other audit finding (FOR ALL soft-delete policies, exactly-one-owner, the in-process rate limiter) | Their own fix specs |

## 6. Gates

Run in dev on test tenants. Report each gate as pass, fail, or not run, with the command and the output.

- A-1 `npm run typecheck` and `npm run test:all` both exit 0 with no new failures. Record the file count `test:all` reports.
- A-2 Apply the migration to dev and read it back: `service_role` holds SELECT on `audit_log` and no other privilege, and a read through the service-role client returns no error.
- A-3 Run the backfill action twice. The first run fills only empty links, a custom link survives unchanged, and the second run fills nothing. Report the number of rows filled in each run.
- A-4 Confirm the audit reader succeeds on the test tenant set: read one audit row through `listTenantAuditLog` and report the row count. This is the failure the grant exists to remove.
- A-5 A non-admin request to the action is refused before any read or write. Report how the refusal was exercised.

## 7. Build report

List: the HEAD the build started from; each gate above with pass, fail, or not run and the command output; the migration file and its read-back; the rows filled by each backfill run; the new DECISIONS.md entry id; and every copy string added (button label, card description, toast, error), flagged for riv if no spec sources it.
