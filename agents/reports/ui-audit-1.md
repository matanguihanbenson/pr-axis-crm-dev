# UI audit 1

Agent: `ui` (audit only). Date: 10 Dec 2026. Standard: `agents/specs/ui-consistency.md` (D-311).
I changed no app code, no style and no token. This is a report.

## Summary

- Pages looked at: 14. Client: `/dashboard`, `/contacts`, `/pipeline`, `/calendar`, `/messages`,
  `/reviews`, `/booking`, `/settings`, `/support`. Admin: `/admin/clients`, `/admin/system`
  (Modules tab), `/admin/system?tab=audit-log`. Public: `/booking/pr-axis-test-client`,
  `/login`.
- Widths measured: 320, 360, 390, 414, 768, 1024, 1280, 1440 on every page listed. 1920 and
  2560 were measured on `/dashboard` and `/admin/clients` only, because the capture surface on
  this machine is 1280 px and I used DOM measurement for the widest two.
  Screenshots are at 320, 390, 768, 1024 and 1440. The browser surface on this machine is
  1280 px wide, so a capture above 1280 shows only the left part of the page. The very wide
  results (1920 and 2560) come from DOM measurement, not from a picture.
- Headline: the app holds together at 320 to 1440. It breaks at three widths or conditions:
  above 1920 (no measure), between 768 and about 1300 (the admin Clients table is cut), and on
  touch (controls under 44 px). One type token, `text-xs`, resolves to 10 px and makes most
  secondary copy too small.
- 23 findings: 5 high, 14 medium, 4 low. The worst ten are first.

## Findings, worst first

| ID | Sev | Page | Width | What is wrong | Fix |
| --- | --- | --- | --- | --- | --- |
| UI-001 | high | `/dashboard`, `/admin/clients` | 1920, 2560 | No max-width container. The content column is the window minus the 260 px rail: 2299 px on `/dashboard` at 2560, and the admin Clients table is 2234 px wide. Cards stretch into wide empty bands and table columns sit 500 px apart. | Add one width container in `WorkspaceShell` (for example `max-w-[90rem]` centered) and let only tables use the extra width. |
| UI-002 | high | `/admin/clients` | 768, 1024, 1280 | The table is 1017 px wide inside a 768 or 1024 px window. It does not stack above `md` and its frame is `overflow-hidden`, so Plan, Modules, Phone, Provider, Heartbeat and Health are cut with no scrollbar (162 clipped elements at 768). | Stack the row below `lg` in `DataTable`, or give the frame `overflow-x-auto` with a tab stop, so no column is lost between 768 and 1300. |
| UI-003 | high | All client and admin pages | 1440, 390 | `text-xs` resolves to 10 px, not 12 px. Every page description (`PageHeader`), card description, helper line and table sub-line renders at 10 px with a 16 px line box. | Set the small step to `0.75rem` once, in the token layer (`app/globals.css` / theme), and remove the per-page 10 px. |
| UI-004 | high | All pages | every width | No `main` landmark anywhere. The shell renders `header` and `nav` only; `document.querySelector("main")` is null on every page checked. | Put one `<main>` around the page content in `WorkspaceShell`. |
| UI-005 | high | `/settings`, `/contacts`, `/calendar`, `/pipeline` | 320, 390 | Interactive targets under 44 by 44 CSS px on touch. Counts per page: 15 to 50. Examples: bell 28 by 28, settings 28 by 28, info "?" 16 by 16, nav toggle 32 by 32, Board/List tabs 21 px tall, Today 25 px tall. | A 44 px minimum touch box at `md` and below, kept visually compact with padding, in the shared parts (`Button`, `InfoPopover`, `HeaderUtilities`, tabs). |
| UI-006 | med | All pages | 768, 1024, 1440 | A 32 by 32 `Open navigation` button renders at the top right of every page, 24 px past the window edge, at every width from 768 up. It is visible, focusable and half cut. | Hide the shell's mobile toggle whenever the rail is inline, or remove the duplicate trigger from `AppShell`. |
| UI-007 | med | `/dashboard` | 1440 | The Follow-ups card puts the info "?" on its own body row, shows the empty state as a bare sentence ("No open opportunities. Open pipeline"), and sits above the four key numbers. | Move the info button to the card header, use `EmptyState`, and move the card below the counts. |
| UI-008 | med | `/settings`, `/contacts` | 390, 1440 | The info "?" is a lone row inside the card body, above the first field or the first button, not in the card header where the shared `CardHeader` puts it. | Pass `info` to `CardHeader`; do not render `InfoPopover` inside `CardBody`. |
| UI-009 | med | `/contacts`, `/admin/clients`, `/admin/system?tab=audit-log` | 1440 | Search fields have no visible label. `SearchField` hides the label by default, so only the placeholder names the field ("Name, phone, or email", "uuid"). | Show the label on these toolbars (`showLabel`), or give each toolbar a visible group label. |
| UI-010 | med | `/admin/system` | 1440 | The module cards use an uppercase micro-label stat strip (FEATURES, ACTIVE, INACTIVE, TENANTS) at 10 px. No other page has this part; Dashboard and Clients use a big number with a label. | Use one small stat part, shared, or drop the strip. |
| UI-011 | med | `/admin/system?tab=audit-log` | 1440 | The audit log is a bare `text-lg` heading plus a flush table, with no card frame, while every other table sits in a rounded card. Row height is about 32 px against 48 px on Clients. | Put it in the shared card frame and the shared row density. |
| UI-012 | med | `/calendar`, `/booking` | 390, 1440 | "Upcoming bookings" is a tall empty card with one left-aligned sentence. "No bookings yet" uses `EmptyState`, so two empty states on one page look different. | Use `EmptyState` in both. |
| UI-013 | med | `/calendar` | 390 | The five legend labels (Booked, Confirmed, Completed, No show, Cancelled) run together on one 10 px line with colour dots; they read as one word. | Let the legend wrap and keep a gap per item. |
| UI-014 | med | `/pipeline` | 768, 1440 | Heading order skips a level: `h1`, then `h3` (the board and filter titles), then `h2` for cards. | Start section titles at `h2`. |
| UI-015 | med | `/pipeline` | 390 | The filter panel (Source, Tag, Activity, Stage) fills the first 370 px, so the board is below the fold. Create and Manage pipelines wrap to a second row and lose the left edge (start at 87 px). | Collapse the filters into one "Filters" control on mobile and keep the action row left aligned. |
| UI-016 | med | `/support` | 1440 | The search field is 1178 px wide and the Status select is squeezed at the right. This toolbar does not follow the grid used on Contacts and Clients. | Use the same filter grid as `ClientsToolbar`. |
| UI-017 | med | `/booking` | 1440 | "Set your opening hours first." is a one-off amber box with a bold line and body line. It is not `ErrorBox` and has no code, cause or fix. | Use the shared error or warning part, with an action to open the setting. |
| UI-018 | med | All pages | 390 | The page header puts the bell and settings icons on a second, left-aligned row under the description, while at 1024 up they sit top right. The action order changes with width. | Keep the utilities in the header's trailing group at every width. |
| UI-019 | med | `/contacts` | 390 | The Source select and the "Show deleted" checkbox share a row; the checkbox sits below the select's baseline and crowds the card edge. | Give the checkbox its own row, or align it to the select baseline. |
| UI-020 | low | `/booking/pr-axis-test-client` | 1440 | The "not taking bookings online" notice is a one-off centered box with no icon or action, unlike `EmptyState`. | Reuse `EmptyState`. |
| UI-021 | low | `/dashboard` | 1440 | The three "Three steps to get started" rows show only their label; the "Open"/"Done" text at the right end did not render in my capture, so I cannot confirm it. | Check the row end content at 1440 and align it to the right edge. |
| UI-022 | low | `/settings` | 390 | Each provider shows a "Not connected" badge and then "Not connected yet." directly under it. | Keep one of the two. |
| UI-023 | low | Whole repo | n/a | The 14 px-that-should-be-rem values from `agents/reports/T-002-px-list.md` are all still present, including dialog and popover widths passed as numbers. I found no new px value beyond that list. | T-006 applies the T-002 list; widen `width` to `number \| string` first. |

## Screenshots, page and width

Every file is in `agents/reports/ui-audit-1/`.

- `dashboard-1440.png`: `/dashboard` at 1440. The capture surface is 1280 px, so the right edge is cut.
- `dashboard-2560.png`: `/dashboard` at 2560, captured at 50 percent scale. Shows the full width.
- `contacts-390b.png`: `/contacts` at 390.
- `pipeline-390.png`: `/pipeline` at 390.
- `calendar-390.png`: `/calendar` at 390.
- `messages-320.png`: `/messages` at 320.
- `settings-390.png`: `/settings` at 390.
- `settings-1440.png`: `/settings` at 1440, right edge cut at 1280.
- `booking-1440.png`: `/booking` at 1440, right edge cut at 1280.
- `support-1440.png`: `/support` at 1440, right edge cut at 1280.
- `admin-clients-1440.png`: `/admin/clients` at 1440, right edge cut at 1280.
- `admin-clients-2560.png`: `/admin/clients` at 2560, 50 percent scale.
- `admin-clients-390b.png`: `/admin/clients` at 390.
- `admin-system-1440.png`: `/admin/system`, Modules tab, at 1440, right edge cut at 1280.
- `admin-audit-log-1440.png`: `/admin/system?tab=audit-log` at 1440, right edge cut at 1280.
- `public-booking-1440.png`: `/booking/pr-axis-test-client` at 1440.

A page whose capture came out at the wrong width was deleted rather than kept, so the folder
holds no misleading picture.

## What is consistent, as a reference

- `/support` empty state: icon, title, description and a primary action, centered. This is the
  pattern to copy (UI-012, UI-020).
- Contrast in the default dark charcoal family: muted text on background 7.59:1, body text
  15.93:1, accent 8.04:1, hairline 19.92:1. All pass. Measured from computed colours.
- Shared focus ring is present and drawn from the accent token.
- One radius, one hairline depth, no gradients or glows anywhere I looked.
- No horizontal page scroll at 320, 360, 390, 414, 768, 1024, 1280, 1440, 1920 or 2560 on any
  page checked. Content reflows to one column below 768 and the rail becomes a drawer.

## Units

- Baseline: `agents/reports/T-002-px-list.md`. A fresh search for `px` in `.tsx` and `.css`
  found the same entries only: `DataTable` zero paddings, the toast deck geometry, popover
  geometry, the chart viewBox, icon sizes and image attributes, plus the 14 values T-002 says
  should be rem (two layout values and twelve dialog or popover widths).
- New px that should be rem: none found.
- The `text-xs` to 10 px result is a token problem, not a px literal (UI-003).

## What I could not see or reach

- `/contacts/[id]`: the test tenant has no contacts, so the detail page could not be opened
  with data. `admin.test` was used in a separate browser profile; `/admin/clients/[tenantId]`
  was not walked before that session closed. I make no claim about the detail pages.
- `/admin/health` redirects to `/admin`. The health and audit views live under
  `/admin/system?tab=...`, so I audited the audit-log tab and the modules tab there.
- Light mode and the midnight, sand and forest families: switching appearance writes to the
  tenant row in the database, which an audit must not change. Only the default dark charcoal
  family was seen.
- `/booking/pr-axis-test-client` returned the "not taking bookings" notice, so the real booking
  form and its steps were not seen.
- States that need a mutation: hover, focus-visible, active, disabled, loading, success and
  error toasts, the toast deck, modals, and form error messages. I did not create, edit or
  delete anything.
- 200 percent zoom: not set in the browser. The layout at 720 CSS px is covered by the 768 and
  390 measurements above.
- Theme check with a second family: not done, for the reason above.

## Checks

- `npm run typecheck`: pass, exit 0.
- `npm run build`: pass, exit 0.
- No code changed, so `astryx doctor` was not needed.

## Build report line

- Changed: nothing in app code. Added `agents/reports/ui-audit-1.md`, the screenshots under
  `agents/reports/ui-audit-1/`, and five task lines in `agents/tasks.md` (T-020 to T-024).
- Duplication found and removed: none (report only). Shared parts created: none.
- Typecheck: pass. Build: pass.
