# UI fix 3

Agent: `ui` (fix only). Date: 11 Dec 2026.
Browser: headless Microsoft Edge 158 over CDP. Page captures at 390x844, 768x900 and
1440x900 at scale 1. The long-name footer capture is at scale 2, and the before zoom at scale 3.
Accounts: `client.test@pr-axis.dev` and `admin.test@pr-axis.dev`, from `.local/dev-accounts.md`.
I changed only the four files named below. I did not touch the leads, pipeline, `lib/`, any
migration, any other report, a spec, `DECISIONS.md`, `agents/rules/` or `rules.md`.
No new package.

## Summary

- Fixed: UI-025 (error cards), UI-027 (rail footer) and UI-028 (admin Notifications filters).
- Left: UI-026 (the shared page header). It is also the header of `/leads` and `/pipeline`, so it
  belongs to the other chat this turn.
- I could not reproduce two of the ten findings as layout faults. The dashboard and the contact
  record now load their real data at every width, and the footer text is not clipped by its own
  layout. The details are under UI-025 and UI-027. I fixed the defects that were still real in
  those two places: the bare error bar, the 11 px email and the missing tooltip.
- `npm run typecheck` and `npm run build` pass.

## Findings, before and after

| ID | What was wrong | What I changed | File | Widths seen |
| --- | --- | --- | --- | --- |
| UI-025 | A failed read showed a bare "That did not go through. Try again." bar. It had no title, no retry, no support link and no reference. The dashboard lost all four numbers, and a contact record lost its tab body. | Every failed read now uses the shared failure card. A whole page that cannot render uses `PageError`. One failed part uses `PanelError`, which says what did not load, offers Try again and Open Support, and names a reference when a log row exists. The dashboard header, the other cards and the contact header and tabs stay on screen. The old `SectionError` is gone. | `app/(client)/dashboard/page.tsx`, `app/(client)/contacts/[id]/page.tsx` | 390, 768, 1440 |
| UI-027 | The account name and email at the bottom of the rail read "ent.test" and ".client.test@pr-axis.dev". The email was 11 px. | The email is 12 px and truncates, with the full address in a `title` tooltip. The name wraps to a second line instead of losing its end. | `components/shared/WorkspaceShell.tsx` | 390, 768, 1440 |
| UI-028 | On admin Notifications the filter row was 672 px in a 340 px box. Snoozed, Done and Archived were offscreen, with no hint. | The seven filters wrap to as many rows as the width needs, so every filter is on screen. The horizontal scroller is removed. Each tab is 44 px tall on a phone. | `components/shared/NotificationsInbox.tsx` | 390, 768, 1440 |
| UI-026 | At 390 the page header on Booking, Support and a contact record breaks into three or four rows. | Not changed. `components/shared/PageHeader.tsx` is also used by `/leads` and `/pipeline`. | none | 390 |

### UI-025, the real cause

The same reads return data now. The dashboard paints its four numbers at 390, 768 and 1440, and
the contact record paints its overview at all three. No alert element is present on either page.
I ran the dashboard and contact reads with the service role and every one returned without an
error. The report window ended with the dev server at HTTP 500, and the bar matches a failed read
in that window. I found no failing read in the current tree. The defect that remained was the bar
itself: it hid the cause and offered no way forward. That is what this change fixes.

I could not force a read failure on these two pages, so I did not see the new failure card on
them. The card is the shared `PanelError` and `PageError`, and typecheck and build pass. The same
`PanelError` was seen on `/leads?stage=not-a-uuid` in UI check 2.

The empty states did not change. A contact list with no rows still says "No contacts yet" and
offers the Pipeline. The dashboard with no contacts still shows the start checklist and the zero
cards.

### UI-027, what the measurement says

At 768 and 1440 the name box is 204 px wide at x=44, and its `scrollWidth` equals its
`clientWidth`. The layout does not clip it. The cut in the screenshots is the Next dev tools
bubble at the bottom left of the window, which covers the first letters of both lines in
development. `shots/rail-footer-before.png` is the zoom that shows it. The production layout has
no such bubble.

The real defects in this block were the 11 px email and the absence of a tooltip. Both are fixed.
A synthetic long name at 768 wraps to 2 lines with no overflow, and a long email truncates with an
ellipsis. `shots/rail-footer-long-name.png` shows this test.

### UI-028, rows per width

| Width | Filter rows | All 7 on screen | Tab height |
| --- | --- | --- | --- |
| 390 | 3 | yes | 44 px |
| 768 | 2 | yes | 36 px |
| 1440 | 1 | yes | 36 px |

The desktop row keeps its old height. Only the phone gets the 44 px target.

## What I could not see

- A forced read failure on the dashboard or a contact tab. See UI-025.
- A real long account name in the data. I tested the layout with a synthetic name in the footer.
- The other chat's pages. I did not open `/leads` or `/pipeline` after the edits.

## A note on the dev server

The dev server's render worker crashed during this turn ("Jest worker encountered 2 child process
exceptions"). Some captures came out blank, and `/contacts/[id]` returned HTTP 500. I stopped the
old server, removed `.next`, ran the build, and started the dev server again on
`127.0.0.1:3000`. After the restart, `/contacts/[id]` without a session answers 307, and the
record renders at all three widths. The other chats will need to reload their pages.

## Checks

- `npm run typecheck`: pass.
- `npm run build`: pass. All routes are listed as dynamic, as before.
- No new package.
- No dead rule left: `SectionError` is removed, and the old scroller classes are gone from the
  filter row.
- One `main` per page, no page-level sideways scroll at 390, 768 and 1440 on the pages I touched.

## Captures

`agents/reports/ui-fix-3/shots/`:

- `dashboard-390.png`, `dashboard-768.png`, `dashboard-1440.png`
- `contact-record-390.png`, `contact-record-768.png`, `contact-record-1440.png`
- `admin-notifications-390.png`, `admin-notifications-768.png`, `admin-notifications-1440.png`
- `rail-footer-768.png`, `rail-footer-1440.png`
- `rail-footer-before.png`, `rail-footer-long-name.png`
- `client-measurements.json`, `admin-measurements.json`

## Still for the next turn

1. UI-024, `/pipeline` still replaces the whole page with one error line. The other chat holds
   that file.
2. UI-026, the shared `PageHeader` at 390 on `/booking`, `/support` and `/contacts/[id]`. It is
   shared with `/leads` and `/pipeline`.
3. UI-028's other two strips, on `/leads` and the admin System tabs. Those pages were not in this
   turn's file list.
