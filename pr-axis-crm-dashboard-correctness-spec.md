# pr-axis CRM — Dashboard correctness spec

Status: DRAFT, split out of the self-serve restructure spec (D-212). Awaiting the product owner's approval.
Date: 7 December 2026.
Repo: matanguihanbenson/pr-axis-crm-dev, branch main.
Scope: this repo only. This spec covers the dashboard read path and the dashboard page and nothing else.
Supersedes: Target 4 and gate G-8 of `pr-axis-crm-self-serve-restructure-spec.md`. The parent spec keeps its history; this file is the shippable instruction.

## 1. Problem

The dashboard is one read that fails as a whole. A single failing query blanks every card, and the page runs queries and shows numbers for modules the tenant has off. Test bookings inflate today's count, and the calendar checklist line reads the stored booking link instead of the Google Calendar connection it claims to check.

## 2. What this spec changes

Files:

- `lib/db/dashboard.ts`: the snapshot reader.
- `app/(client)/dashboard/page.tsx`: the checklist line and the section error states.

No other file changes. No route is added, renamed or removed. No table, column or migration is added.

## 3. Requirements

1. Keep one snapshot reader and one snapshot type. Do not add a second dashboard reader and do not change the shape of any section's data.
2. `getDashboardSnapshot` returns the sections as separate results (`stats`, `leadsBySource`, `needsAttention`), each carrying its own `{ data, error }`, so the page can render the sections that loaded and an inline failure for the one that did not. Awaiting every section must not turn one failure into a page failure.
3. With reporting off, `leadsBySource` returns no rows and runs none of its six count queries. The section already renders gated; stop paying for the queries.
4. Gate `needsAttention` on the tenant's enabled modules: the reply branch runs only when `instant_reply` is on, the quiet branch only when `nurture` is on, and with neither on the section runs no query. Reuse the `enabledModuleIds` value the function already loads.
5. Add `is_test = false` to the `bookingsToday` count, using the predicate the capacity counts in `lib/db/booking.ts` already use.
6. The checklist line reads the real Google Calendar connection with `getConnectionTokens({ kind: "tenant", tenantId }, "google") !== null`, the same call the calendar page makes. The stored `booking_link` is not a calendar connection.
7. Do not add a `job_done` writer. Appointment completion setting `job_done` is a separate behaviour decision and is not part of dashboard correctness.

## 4. Hard rules

- Additive and display-only. No existing tenant's data, modules, status or billing changes, and no migration runs.
- No RLS, auth, role, module or rate-limit check is weakened or skipped.
- No new dependency, module id, price field or route.
- Existing callers observe zero change other than the corrections above. A section that loaded before still returns the same fields with the same meaning.

## 5. Out of scope

| Item | Where it belongs |
| --- | --- |
| Niche catalogue, signup contract, template resolution | Deferred (D-213) |
| Billing and trial foundation | Deferred (D-214) |
| Custom roles | Deferred (D-215) |
| Booking confirmation, notes, calendar file | `pr-axis-crm-booking-confirmation-spec.md` |
| Audit grant and backfill button | `pr-axis-crm-audit-grant-backfill-spec.md` |
| Appointment completion writing `job_done` | Its own fix spec |
| A shared or database-backed rate limiter, the Gmail OAuth mismatch, the other open audit findings | Their own fix specs |

## 6. Gates

Run in dev on test tenants. Report each gate as pass, fail, or not run, with the command and the output.

- D-1 `npm run typecheck` and `npm run test:all` both exit 0 with no new failures. Record the file count `test:all` reports. `npm test` is not a script in this repo.
- D-2 With a tenant that has reporting off, "Leads by source" runs zero count queries. A test asserts the count, not the rendered empty state.
- D-3 Fail one section's query and confirm the other sections still render their data, with the failed section showing its own inline error. A test asserts the section results independently.
- D-4 `bookingsToday` excludes a test booking and includes a real one on the same day. A test asserts both directions.
- D-5 The checklist line reflects a connected Google Calendar and an unconnected one. Report which of the two states was exercised and how.
- D-6 No route, table, column, dependency or section data shape changed. The report states this explicitly and names the diff.

## 7. Build report

List: the HEAD the build started from; each gate above with pass, fail, or not run and the command output; the new DECISIONS.md entry id; every fix that was not made because it belongs to another spec; and every copy string added or changed, flagged for riv if no spec sources it.
