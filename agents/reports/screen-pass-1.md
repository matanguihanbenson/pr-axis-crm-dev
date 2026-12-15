# Screen pass 1 - rebuilt CRM screens in a browser

Date: 15 Dec 2026
Accounts: `client.test@pr-axis.dev` (client tenant `d202eb87-24c6-46c1-8380-dd29ac005b7f`, "PrAxis Test Client"), `admin.test@pr-axis.dev` (admin pages).
Viewports: 1440 light, 390 light, 1440 dark, 390 dark. The tenant mode was switched to light for the light captures and put back to dark afterwards.
Server: `http://localhost:3000` (another chat's dev server holds `.next/dev/lock`, so a second dev server on port 3010 was refused; this pass used the live server).
Screenshots: `agents/reports/screen-pass-1/` (19 PNG sheets, 4.3 MB; sheets group the screens so the folder stays under 20 files). Some dev screenshots show the Next dev overlay ("N") because they were taken from the dev server.

## Result

- Screens looked at: **29**
- **Fine:** 25
- **Fixed:** 2
- **Still broken, needs the owner:** 2

### Still broken, one line each

- `/calendar` month (`/calendar?view=month&month=2026-12`): **still broken, needs the owner (calendar chat's file)** - page shows "This page did not load." because `app/(client)/calendar/page.tsx` passes the function prop `editHref` to the client month component; calendar/visit files are off limits this hour, so not fixed (proof: `03-calendar-light.png`, `10-phone-light-calendar-messages.png`).
- `/reports` "Each service": **still broken, needs the owner (calendar chat's file)** - a visit saved from Calendar `Add a visit` stores `service_id` but leaves `appointments.meeting_method` null, so Reports shows "No meeting type given" for that visit (In person 2, No meeting type given 1 in the final capture); the write path is `app/(client)/calendar/actions.ts` (calendar/visit files, off limits), so not fixed.

## Screens, one line each

1. `/dashboard` - loaded greeting, today's work, new leads, setup; no errors at 1440/390 light or dark; **fine**.
2. `/contacts/<Screen Pass Person>` Overview - loaded header, contact facts, Bike size 54 cm, company and next step; **fine**.
3. Contact Visits tab - loaded both visits (booked 16 Dec, completed 10 Dec), later 3 visits after the saved visit; clicking the tab updates the URL; **fine**.
4. Contact Activity tab - loaded activity timeline, messages and visits; clicking the tab updates the URL; **fine**.
5. `/leads` - loaded lead list and filters; **fine**.
6. `/pipeline` - first capture was empty because my fixture contact had lifecycle `won`; I set the fixture to `lead` and the board showed "1 deal is open..." with Screen Pass Deal in Contacted at all sizes; **fine** (fixture correction only, no app change).
7. Pipeline card detail - loaded $1,200 deal, stage Contacted, next action, person/company, tags and activity; **fine**.
8. `/calendar?view=month&month=2026-12` - crashed with "This page did not load."; console error: "Functions cannot be passed directly to Client Components ... editHref={function editHref}"; it is the calendar chat's file and off limits; **still broken, needs the owner** (see above).
9. `/calendar` week - loaded 14-20 Dec, week visits and counts; "Opening hours not set." is the tenant's empty data; **fine**.
10. `/calendar` day - loaded selected day agenda and "Other booked days" for 15/16/17 Dec; **fine**.
11. Calendar `Add a visit` form - loaded modal with Customer, Service, Date and time, Served by, Repeats; filled Screen Pass Person + Screen Pass Service for 17 Dec 14:00 and saved; URL returned to day view, toast "Visit added", new visit "2:00 PM to 3:00 PM Screen Pass Person Appointment · Booked"; DB had the new appointment. Phone Close button was 32x32, fixed in `components/shared/Modal.tsx` to `size-11 sm:size-8` (measured 44x44 at 390, 32x32 desktop); **fixed**.
12. `/messages` - loaded Screen Pass Person conversation with inbound and outbound messages; **fine**.
13. `/reviews` - first capture was empty because my review fixture token was a UUID and had no rating; I replaced it with a 48-hex token and submitted the public form; page then showed 1 asked, 1 left, 0 waiting and the 5-star Screen Pass Person review body; **fine** (fixture correction only, no app change).
14. `/review/<token>` - loaded the public form for the real 48-hex token; tapped 5 stars, filled the body, pressed Send and saw "Thank you. Your review has been saved."; re-opening the token shows "This review link has already been used."; **fine**.
15. `/reports` - loaded Deals, People, Appointments and Each service cards at all sizes; my fixture meeting_method was initially stored as a JSON string, and after fixing it to an object the two fixture visits show "In person"; the visit saved from Calendar still shows "No meeting type given" because calendar's save does not set meeting_method; **still broken, needs the owner** (see above).
16. `/tasks` - loaded tasks, including Screen Pass Task and deal link; a one-off hydration console warning appeared on the first 390 light capture and did not reproduce on a rerun with console capture; **fine**.
17. `/companies` - loaded companies list with people counts and search; the same transient hydration console warning did not reproduce on rerun; **fine**.
18. Company detail (`/companies/<id>`) - loaded people, quotes, paid/promised and activity; fixture person shows as a lead after the lifecycle correction; transient hydration warning did not reproduce; **fine**.
19. `/services` - loaded Screen Pass Service and the service list; **fine**.
20. `/quotes` - loaded Q-900 $60 Sent and the quote list; quote files are off limits and were not touched; **fine**.
21. Quote detail (`/quotes/<id>`) - loaded Q-900 lines, total $60 and status Sent; **fine**.
22. `/settings` - loaded connected accounts, business details and review settings; phone section anchor links were 32 px tall, fixed in `app/(client)/settings/page.tsx` to `inline-flex min-h-11 items-center ... sm:min-h-0` (measured 44 px at 390, 32 px desktop); **fixed**.
23. `/settings/users` - loaded the Owner row and Invite button; the 4th table column is clipped at 390 until the table is swiped sideways (scrollWidth 430 vs clientWidth 340, overflow-x auto), so all columns are reachable; **fine**.
24. `/settings/fields` - loaded Bike size, Frame size (created by the import test), "2 of 20 fields used" and the add form; **fine**.
25. `/q/<token>` - loaded public quote Q-900 $60, valid until 30 Dec; quote files belong to another chat and were not changed; **fine**.
26. `/join/<inviteId>` - loaded the join page with business name and six-digit code field; **fine**.
27. `/contacts/import` - loaded file and paste card; used a real 5-row CSV (`/tmp/screen-import.csv`, rows Screen Import One..Five, columns Name, Phone, Frame size, Deposit, Bike size, Notes); mapped Name and Phone, added Frame size as Text, added Deposit as Money, mapped Bike size to existing field Bike size, skipped Notes; preview said 5 new people and refused "Column \"Deposit\" has the value \"oops\", which the Money field \"Deposit\" cannot hold."; result said "Added 5 people. Skipped 0... Added 1 new field: Frame size. Refused 1 column..."; DB confirmed 5 imported contacts with Frame size and Bike size values and no Deposit field; **fine**.
28. `/admin` - loaded admin dashboard with 8 clients; many are QA/test tenants in the shared dev DB (Down / No activity), which is data clutter, not a UI fault; **fine**.
29. `/admin/clients` - loaded client list with search and filters; **fine**.

## Fixes and proofs

| File | One-line cause | Fix | Proof |
| --- | --- | --- | --- |
| `components/shared/Modal.tsx` | Close button used `size-8`, a 32x32 px phone target | `size-11 sm:size-8` (44x44 phone, desktop unchanged) | Measured 44x44 at 390 on Add a visit, 32x32 at 1440; screenshot `10-phone-light-calendar-messages.png` |
| `app/(client)/settings/page.tsx` | Section anchor links used `inline-block py-2`, 32 px tall on phone | `inline-flex min-h-11 items-center py-2 ... sm:min-h-0` (44 px phone, desktop unchanged) | Measured all 5 anchors at 44 px at 390 and 32 px at 1440; screenshot `13-phone-light-quote-settings-fields.png` |

No test file in `tests/` references these two files, so there are no changed-file tests to run. No crash or dead link was fixed in scope, so no new regression test was added.

## Fixtures and data changes I made in the dev tenant

- Existing fixture set named "Screen Pass": person `Screen Pass Person` (`7ecb589a-1bd2-4406-80a5-4e9a00451a6d`), lead `Screen Pass Lead`, service `Screen Pass Service`, field `Bike size`, deal `Screen Pass Deal`, task `Screen Pass Task`, visits on 10/16 Dec, messages, quote Q-900, review row, existing join invite `0e126ff7-fbb7-4315-a09d-8f9f3ae61470`.
- Corrections to that fixture set: person lifecycle changed `won` -> `lead` (so the open deal appears on Pipeline); review token changed from an invalid UUID to 48-hex `a1b2c3d4...` and a real review submitted through the public page; meeting_method on the two fixture visits set to `{id: "in_person", label: "In person"}` as a JSON object.
- New records created by the import flow: `Screen Import One`..`Screen Import Five` (phones +15550109101..105, source import) and the new custom field `Frame size` (Text), with values saved for Frame size and Bike size on all five.
- New record created by the visit form: visit on 17 Dec 2026 at 14:00 Asia/Manila for Screen Pass Person and Screen Pass Service (`Screen Pass Service`, status booked).
- Tenant appearance was switched to light for captures and restored to dark.
- The shared dev DB has many QA/test tenants and the admin dashboard lists them all; owner may want to clean that data.

## Notes for the owner

- Calendar month view is a crash in the calendar chat's file (`app/(client)/calendar/page.tsx` passes `editHref` function prop to a client component). I did not edit calendar/visit files because they are off limits this hour.
- Reports "Each service" table uses appointment `meeting_method`, but Calendar's `saveVisitAction` only writes `service_id` and leaves `meeting_method` null. Every visit created from Calendar will show "No meeting type given" in that table unless Calendar writes a meeting method or Reports counts by service. The page copy also mixes "Each service" and "meeting type"; help/copy owner should decide the wording.
- Off-limits files were not changed: `lib/guides-content.ts`, `lib/admin-guides-content.ts`, `DECISIONS.md`, quote files and `/q/<token>`, calendar/visit files, `lib/db/reviews.ts`, `lib/modules.ts`, nav.
- Suggested DECISIONS.md entry (not added because DECISIONS.md is off limits this turn): "Phone tap-target fixes from screen pass 1: Modal close button is 44 px on phone (`size-11 sm:size-8`); Settings section links are 44 px on phone (`min-h-11 sm:min-h-0`). No copy or desktop layout change."
