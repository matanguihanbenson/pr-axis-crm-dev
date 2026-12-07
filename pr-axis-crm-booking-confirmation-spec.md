# pr-axis CRM — Booking confirmation spec

Status: DRAFT, split out of the self-serve restructure spec (D-212). Awaiting the product owner's approval.
Date: 7 December 2026.
Repo: matanguihanbenson/pr-axis-crm-dev, branch main.
Scope: this repo only. This spec covers the public booking confirmation, its notes field and its calendar file, and nothing else.
Supersedes: Target 5 and gate G-9 of `pr-axis-crm-self-serve-restructure-spec.md`. The parent spec keeps its history; this file is the shippable instruction.

## 1. Problem

The visitor books and sees "You are booked" with a time. The meeting method the visitor chose is never shown back, there is no way to add the booking to a calendar, and a note the visitor wants to leave has nowhere to go. The booking already stores `booking_meeting_methods`, so this is a display and capture gap, not a new booking flow.

## 2. What this spec changes

Files:

- `components/booking/BookingForm.tsx`: the drawer, the confirmation and the notes field.
- `app/booking/[slug]/actions.ts`: `createBookingAction` and the queue-status action.
- `lib/db/booking.ts`: `createPublicBooking`.
- `lib/booking-ics.ts`: new, the calendar text builder.
- One new timestamped migration: the appointments notes column and the capacity RPC argument.
- `app/booking/[slug]/page.tsx`: only if the confirmation needs a value the page already has.
- `lib/booking-settings.ts`: `parseMeetingMethods`, read-only.
- `components/client/AppointmentRow.tsx`: reference only. It already shows `meeting_method.label`.

No route is added, renamed or removed. Capacity, queue, slot and window rules are unchanged.

## 3. Requirements

1. In the drawer, under the meeting-method choice, render the chosen method's details from the already-stored `booking_meeting_methods`: a Meet or Zoom link as a link, an in-person address as text, and for phone the sentence "We'll call you at the number you give". Display only; no new data is collected at this step.
2. On the confirmation, render the full summary: business name, date, time, duration, and the meeting method with its details, plus a "What happens next" line. Keep "You are booked" as the heading. Do not invent a promise about a link, a call or a time the stored data does not support.
3. "What happens next" reuses the existing registry sentence from `getModule("appointment")?.description`. Do not write new prose. If that sentence is admin-facing, flag the reuse for riv rather than authoring a second one.
4. Extend `createBookingAction`'s return from `{ error, when }` to `{ error, when, meetingMethod?, ics? }`. Additive optional fields only; existing callers reading `error` and `when` are unaffected.
5. `meetingMethod` is the `MeetingMethod` the booking stored. `ics` is a server-built `text/calendar` payload with one VEVENT for the appointment just written (business name, start, end), built in `lib/booking-ics.ts` from that row. No `manageUrl`: `manage_token` exists in SQL but no application code reads or writes it, so a manage link would need new token plumbing and a new public route. Record the manage link as a follow-up.
6. Add an optional notes field, plain text, maximum 500 characters, to the booking form. Store it in a new nullable `appointments.notes` column added by an additive migration, and pass it through `create_capacity_booking` as `p_notes text default null` so the note lands in the same transaction as the booking. Enforce 500 in the Zod schema and in the form; reject 501 with a plain-language message and write no appointment.
7. Add the module pre-check inside `createPublicBooking` using the same gate the caller already uses. Both existing call sites are already gated, so no current flow changes; this protects future callers. Return the existing error shape.
8. Rate-limit the queue-status action with the existing `createRateLimiter` at 30 requests per minute, the same limit `monthDaysAction` uses. The client keeps polling every 4 seconds, so a normal poll must not be throttled.

## 4. Hard rules

- Additive only. The notes column is nullable with no default, and no existing appointment row is altered.
- No renamed or removed route; no new public route; no new dependency; no new module id.
- Capacity, queue, slot, window and signature rules are untouched. This spec changes what the visitor sees and what one new booking stores.
- Existing callers observe zero change: the action still returns `error` and `when` with the same meaning, and `createPublicBooking` keeps `{ contactId, appointmentId }`.
- No secret or token reaches the client. The calendar file is built on the server.

## 5. Out of scope

| Item | Where it belongs |
| --- | --- |
| A manage link for the visitor's booking (`manage_token` plumbing and a public route) | Follow-up; own spec |
| Gating the public booking page by tenant status | Its own fix spec |
| Capacity, queue or slot rule changes | Not in this refactor |
| Niche catalogue, signup contract, template resolution | Deferred (D-213) |
| Billing and trial foundation | Deferred (D-214) |
| Custom roles | Deferred (D-215) |
| Dashboard corrections | `pr-axis-crm-dashboard-correctness-spec.md` |
| Audit grant and backfill button | `pr-axis-crm-audit-grant-backfill-spec.md` |

## 6. Gates

Run in dev on test tenants. Report each gate as pass, fail, or not run, with the command and the output.

- B-1 `npm run typecheck` and `npm run test:all` both exit 0 with no new failures. Record the file count `test:all` reports.
- B-2 Apply the migration to dev and read it back: `appointments.notes` is nullable text with no default, and `create_capacity_booking` takes `p_notes`.
- B-3 Book on the test tenant with the default capacity limit and confirm the Meet or Zoom link, the address or the phone sentence is visible in the drawer and again on the confirmation. Report which meeting method was exercised and whether this was a browser check or only a code read.
- B-4 A 500-character note is stored on the appointment and a 501-character note is refused with a plain-language error and writes no appointment row.
- B-5 `createBookingAction` still returns `error` and `when` for existing callers, returns `ics` that parses as exactly one VEVENT, and returns no `manageUrl`.
- B-6 The queue-status limit refuses above 30 requests per minute and a normal 4-second poll is not throttled. Report the request burst used and the observed refusals.

## 7. Build report

List: the HEAD the build started from; the migration file and its read-back; each gate above with pass, fail, or not run and the command output; the new DECISIONS.md entry id; the manage link recorded as a follow-up; and every copy string added or reused ("What happens next", "Add to calendar", the notes label and limit message, the method-detail sentences), flagged for riv where no spec sources it.
