# UI audit 1, fix round 3

Agent: `ui`. Date: 10 Dec 2026. Standard: `agents/specs/ui-consistency.md` (D-311).
Scope: the 14 medium and 4 low findings of `agents/reports/ui-audit-1.md`, UI-006 to UI-023.
Every change was measured in a headless Microsoft Edge driven through the DevTools protocol,
against the dev server on `http://localhost:3000` and the accounts in `.local/dev-accounts.md`.
Screenshots are in `agents/reports/ui-audit-1/fix-3/`, named by page and width.

## Result in one line

13 findings fixed (11 medium, 2 low), 4 did not reproduce and are recorded under Corrections in
`DECISIONS.md`, 1 low finding is left open because it is T-006's work. No medium is left.

## Fixed, with the proof

| ID | Change | Proof |
| --- | --- | --- |
| UI-007 | Dashboard counts come first and the Follow-ups card follows. The info button moved to the card header. The empty state is the shared one with an icon, title, description and Open pipeline button. | At 1440 the counts start at 349 and Follow-ups at 467. The info button is inside the card header. `dashboard-390.png`, `dashboard-1440.png`. |
| UI-009 | Search labels show on Contacts, Clients and the audit log. | At 390 the contacts field shows a 20 px Search contacts label. At 1440 the clients field and both audit fields show theirs. `contacts-390.png`, `admin-clients-1440.png`, `admin-audit-log-1440.png`. |
| UI-010 | One shared `Stat` part for counts, in `components/ui/Card.tsx`. The module cards use it. | At 1440 the label measures 12 px with no uppercase transform, was 10 px uppercase. `admin-system-1440.png`. |
| UI-011 | The audit log is a card with its title in the header and its filters in the body. | At 1440 the page has one card, H1 System then H2 Audit log inside it, 200 rows at 29 px. `admin-audit-log-1440.png`. |
| UI-012 | The calendar Upcoming card uses the shared empty state. | At 390 the card shows the icon, No upcoming bookings and its description. `calendar-390.png`. |
| UI-013 | The calendar legend keeps a 12 px gap per item and wraps. | At 390 the legend takes two lines, four items then one. `calendar-390.png`. |
| UI-014 | `EmptyState` takes a heading level, and a state that is its own page section uses h2. | At 1440 `/pipeline` reads H1, then H2, then H3. `pipeline-1440.png`. Public booking reads H1 then H2. `booking-pr-axis-test-client-1440.png`. |
| UI-015 | Below 48rem the pipeline shows the search field and one Filters button; the four selects appear on press. The action row starts at the card edge when it wraps. | At 390 the filter card is 86 px tall, was 314. Create starts at 24 px, was 87. At 1440 all four selects show and Filters is hidden. `pipeline-390.png`, `pipeline-1440.png`. |
| UI-017 | One shared warning part, `Notice`, with a title, a body and one action. | At 1440 the booking page shows Set your opening hours first with an Open settings button. `booking-1440.png`. |
| UI-018 | The header utilities hold the trailing edge at every width. | At 390 on `/dashboard` the bell and settings sit at the title row, right edge 366 of 390. At 768, 1280 and 1440 they hold the right edge on the title row. `dashboard-390.png` to `dashboard-1440.png`. On `/calendar` at 390 the three actions wrap first and the utilities follow at the same right edge. |
| UI-019 | The Show deleted checkbox ends on the same line as the select beside it. | At 390 both end at 450. `contacts-390.png`. |
| UI-020 | The public booking notice is the shared empty state. | At 1440 the page reads H1 business name, H2 Not taking bookings online, with the description. `booking-pr-axis-test-client-1440.png`. |
| UI-022 | One not connected line per provider. The line under the badge appears only when it adds something. | At 390 Not connected yet. appears 0 times and the badge 4 times. `settings-390.png`. |

Widths checked for every changed screen: 390, 768, 1280 and 1440. Files: `dashboard-*`,
`contacts-*`, `pipeline-*`, `calendar-*`, `booking-*`, `settings-*`, `support-*`,
`booking-pr-axis-test-client-*`, `admin-*`.

## Findings that did not reproduce

- UI-006, the duplicate `Open navigation` button. At 390 there is one drawer trigger, 44 by 44,
  inside the window. At 768, 1024, 1280 and 1440 there is no such button in the page, both on a
  fresh load and after a resize from 390 to 1440. No code changed.
- UI-008, the info button as a lone row in a card body. At 1440 every card info button on
  `/settings` is in its card header, and the Add a contact card on `/contacts` has its info in the
  header beside its action. No code changed.
- UI-016, the Support toolbar. It uses the same pattern as Contacts: search takes the free width,
  the Status select keeps its field width, both in one row at 390 and at 1440. The 1178 px field
  in the audit came from the width before the 90rem content column. No code changed.
- UI-021, the right end of the three getting started rows. It renders: each row ends with Open or
  Done, 13 px from the row edge at 1440. No defect, no code changed.

## Still open

- UI-023, the 14 px values from `agents/reports/T-002-px-list.md`. It is T-006's work: it needs the
  `width` prop of `Popover` and `Modal` widened to `number | string` before the twelve dialog and
  popover widths can become rem. Task T-044 is open for it.

## The Add contact form

The Control is not a dialog. `ContactCreatePanel` opens an inline form in its own card. It was
reached and used at 1440: six fields, an Add contact submit, and the form posted and created the
contact. Two test contacts named QA Round Three now exist in the dev tenant from two runs. They
can be deleted from the contact record.

The reason the earlier round could not reach it was that it looked for a dialog element.

## Rows and density on the audit log

The audit log rows measure 29 px and the Clients rows 48 px. Both tables use the same shared
`DataTable` at the same density. The difference is content: an audit row holds one line per cell
and a client row holds two. No density change was made, because a change there would touch every
table (T-007).

## What could not be checked

- The rail footer name in the 1440 captures is clipped at the left edge of the rail. It is visible
  in `dashboard-1440.png` and `booking-1440.png`. I did not touch the shell this round and the
  audit did not report it, so it is left as it is and reported here.
- Light mode and the other three theme families were not looked at. A theme switch writes to the
  tenant row.
- The Add contact form was proved by its result, not by a captured toast: a create navigates away
  and shows no toast.

## Checks

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0.
- `npm run test:rls`: RESULT PASS.
- `bun test tests/form-submit.test.mjs`: 3 pass, 0 fail.

## Decisions

D-322 header utilities, D-323 dashboard order, D-324 one stat part, D-325 audit log frame,
D-326 search labels, D-327 empty states and heading order, D-328 pipeline filters on a phone,
D-329 one warning part, D-330 small alignments. All `pending riv`.

Tasks T-027 to T-044 added. T-027 to T-043 are ticked. T-044 (UI-023) stays open.
