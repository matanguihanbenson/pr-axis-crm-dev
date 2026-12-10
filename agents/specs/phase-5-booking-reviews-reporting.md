# Phase 5, booking page, reviews and reporting

Phase: 5. Agent: `data`, with `ui` for the page. State today: reviews and the dashboard are
done. `app/booking/[slug]/page.tsx` now exists, so README blocker 11 reads stale.

## Goal

The public booking page works for a tenant whose booking module and booking feature are on:
slot pick, details, one capacity booking, and a confirmed page. A tenant whose module is off
returns not found.

## Steps

1. Read the booking rules in `rules.md` §7 and the booking section of the platform spec.
2. Confirm `create_capacity_booking` enforces the slot, the clock-hour cap and the no-cap case
   in one transaction, with a test for two requests on the last seat.
3. Confirm `getPublicBookingTenant` gates the page and applies the tenant's theme and mode.
4. Confirm a test booking, a cancelled one, a completed one, a no-show and a deleted one hold
   no capacity.
5. Confirm the booking link stays stored while the module is off, and returns when it is on.

## Files it touches

`app/booking/[slug]/`, `features/booking/`, `lib/db/booking.ts`, `app/(client)/booking/`.

## Checks

- `npm run typecheck`
- `npm run build`
- A dev booking on a test tenant with the module on, and the same link with the module off.
- The two-request capacity test passes.

## Out of scope

- Multi-location, multi-pipeline and a calendar sync beyond the built calendar.
- A new table or a new slot model.

## Note

README blocker 11 says the public booking page does not exist. The route is present. The docs
agent should correct the README line, not this phase.
