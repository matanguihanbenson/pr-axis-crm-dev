# UI check 2

Agent: `ui` (check only). Date: 11 Dec 2026, 21:35 to 21:51.
Browser: headless Microsoft Edge 158 over CDP, viewport 390x844, 768x900, 1280x900 and
1440x900 at device scale 1.
I changed no app code, no style and no token. I edited no other report, no `DECISIONS.md`,
no `agents/tasks.md` and no spec.
Account: `client.test@pr-axis.dev`, then `admin.test@pr-axis.dev`, from `.local/dev-accounts.md`.

## Summary

- Pages looked at: 23, each at 390, 768, 1280 and 1440. That is 92 page-width loads.
- Client: `/dashboard`, `/leads`, `/leads/[id]`, `/contacts`, `/contacts/[id]`, `/pipeline`,
  `/calendar`, `/messages`, `/reviews`, `/booking`, `/settings`, `/support`.
- Admin: `/admin`, `/admin/clients`, `/admin/clients/new`, `/admin/system` (Modules tab),
  `/admin/system?tab=audit-log`, `/admin/health`, `/admin/audit-log`, `/admin/modules`,
  `/admin/profile`, `/admin/notifications`, `/admin/account`.
- The admin client detail capture is `/admin/clients/new`, the create-tenant form. My selector
  took the first `/admin/clients/` link, which was "Add client". I did not open a tenant record.
- The tree changed under the check. `lib/modules.ts` and `components/client/AppShell.tsx` were
  written at 21:18, after the check started. The admin Clients count went from 30 to 34 during
  the pass, and the Contacts page went from an empty state to one row. At 21:56
  `http://127.0.0.1:3000/login` returned HTTP 500 while another chat was editing, so the last
  probes did not run. The report describes the window above, not the tree now.
- 10 new findings: 2 high, 5 medium, 3 low. Three earlier findings are still open, and one is
  not rechecked. They are listed under "Still open", not counted again.
- The worst thing is that `/pipeline` does not render its page at any width. The second is that
  `/dashboard` and the contact record show a bare "That did not go through. Try again." bar,
  with no retry, no code and no reference.

### The five a client would notice first

1. Pipeline shows one error line and nothing else, at every width (UI-024).
2. The dashboard has no key numbers, only an error bar, and a contact record opens empty
   (UI-025).
3. On Booking, Support and a contact record at 390, the header is squeezed into three or four
   rows (UI-026).
4. On Leads at 390 the "All" tab is offscreen, and on admin Notifications four of the seven
   filters are hidden (UI-028).
5. The name and email at the bottom left of the sidebar are cut to "ent.test" and
   ".client.test@pr-axis.dev" (UI-027).

## Findings, worst first

| ID | Sev | Page | Width | What a person sees | Smallest fix | Where |
| --- | --- | --- | --- | --- | --- | --- |
| UI-024 | high | `/pipeline` | 390, 768, 1280, 1440 | The page is gone. One full-width bar reads "That did not go through. Try again." There is no title, no filter, no board, no button and no support link. The sidebar still shows Pipeline as the active page. | Use the shared `PageError` for a page that cannot render, or render the header and replace only the board with `PanelError`. Both give a cause, Try again, Support and a reference. Fix the failed read behind it. | `app/(client)/pipeline/page.tsx:70-73` returns `<ErrorBox>` for each failed read and drops the page |
| UI-025 | high | `/dashboard`, `/contacts/[id]` | 390, 768, 1280, 1440 | The four key numbers on the dashboard disappear and a bare bar sits under them. The contact record shows the same bar and no person, next step or activity. The bar has no title, no retry, no code and no reference. The "Edit details" and "Delete contact" buttons stay above the empty record. | Replace the bare `ErrorBox` with `PanelError`, so the card says what failed and offers Try again, Open Support and a reference. Keep the page header and the cards that did load. | `app/(client)/dashboard/page.tsx:61-69`, `:107-114`; `app/(client)/contacts/[id]/page.tsx:90` |
| UI-026 | med | `/booking`, `/support`, `/contacts/[id]` | 390 | The page header breaks into three or four rows. A trailing button takes up to 70 percent of the row, so the title wraps ("Booking and / Appointments") and the description is squeezed to about 100 to 150 px and 5 to 7 short lines. The bell and settings icons drop to a new row below the description. On `/contacts/[id]` the title "QA Round Three" wraps to two lines beside Edit and Delete. This is the UI-018 shape, back on pages with a trailing action. | Below 48rem put the actions on their own row under the description, or stop the trailing group from taking 70 percent when an action is present. Let the title keep one line. | `components/shared/PageHeader.tsx:70` (`max-w-[70%]`), row at `:45-52` |
| UI-027 | med | All client and admin pages | 768, 1280, 1440 | The name and email at the bottom of the sidebar are cut at the left edge. The name reads "ent.test" and the email reads ".client.test@pr-axis.dev" or "admin.test@pr-axis.dev" with the first letters gone. The block looks scrolled left inside its own box. | Find the negative offset or the overflow that clips the footer block and remove it, so the full name and email start at the rail padding. The email is also 11 px (`text-[0.6875rem]`), below the 12 px floor. | `components/shared/WorkspaceShell.tsx:232` and the `RailFooter` around `:210-245` |
| UI-028 | med | `/leads`, `/admin/system`, `/admin/system?tab=audit-log`, `/admin/notifications` | 390 | Tab strips are cut without a fade and without a label that says more tabs exist. On Leads the strip is 395 px in a 342 px box, so "All (2)" is offscreen. On System, "Providers" is cut to "Provid" and the category strip is 442 px in 342 px, so "Communication" is hidden. On Notifications the filter row is 672 px in 340 px, so Snoozed, Done and Archived are invisible. A sideways swipe works on the Astryx strips, but the Notification filter row has no arrow. | Let the tabs wrap to a second line below 48rem, or shorten the labels and keep four tabs. Add a visible scroll hint and a right padding so no label is cut in half. | `app/(client)/leads/page.tsx:146`; `components/shared/NotificationsInbox.tsx:194`; the shared tab strip on the two System tabs |
| UI-029 | med | `/admin/system`, `/admin/modules`, `/admin/system?tab=audit-log` | 390, 768, 1280, 1440 | 98 elements render at 9 px and 55 at 10 px on the System page at every width. The run chart axis labels, the "Refreshing runs" and "14 shown" lines, the module stat labels and the feature legends are all in this range. The labels are readable only when the window is close to the face. | Set the chart axis and legend to the small step (12 px), or a 11 px minimum for axis labels. Do not use 9 px for text that carries a value. | `components/shared/RunLineChart.tsx:78,107,219`; `app/(admin)/admin/system/modules/[moduleId]/page.tsx:38`; `components/admin/clients/ClientModulesExplorer.tsx:136` |
| UI-030 | med | `/calendar` | 390 | The "Upcoming bookings" empty card is about 320 px tall and sits above the month. The month grid starts at y=740 in an 844 px viewport, so almost all of the month is below the fold. A person who opens Calendar on a phone first sees an empty card and must scroll to the calendar. | On a phone put the month first, or collapse the empty Upcoming card to one line with a link to the month. | `components/client/AppointmentMonth.tsx:221` (Upcoming card) and the order in the same component |
| UI-031 | low | `/reviews` | 390, 768, 1280, 1440 | The empty state says "Mark a job as done in Calendar" and the link card says "add it in Settings", but neither word is a link and the empty state has no button. Every other empty state checked has one clear action. | Add one action to the empty state, "Open Calendar", and link the Settings sentence. | `app/(client)/reviews/page.tsx:96-104` |
| UI-032 | low | `/admin/clients` | 1280, 1440 | The Plan column is too narrow for "CRM System", so every row wraps the value onto two lines ("CRM" / "System") and the row grows by about 8 px. | Give the Plan column a minimum width or `whitespace-nowrap`. | `app/(admin)/admin/clients/page.tsx:175-178` |
| UI-033 | low | `/admin/clients` | 390 | The fourth summary card label is cut with an ellipsis: "Needs attenti...". The value below it is 34, so the label does not say what the number counts. | Let the label wrap to two lines, or shorten it to "Attention". | `app/(admin)/admin/clients/page.tsx:313` |

## Still open from UI audit 1

- UI-002, admin Clients table cut. At 1280 the table is 979 px inside a 954 px scroller, so 25 px
  are hidden. At 390 it is 352 px inside 340 px and 20 cells report clipped content. It fits at
  768. The stack rule starts at 1280, so the 1280 result is still cut. The page scrolls
  sideways inside the table, but no column is lost.
- UI-005, touch targets under 44 px. The header is fixed: bell, settings and "Open navigation"
  now measure 44x44 on a phone. The rest is not: tab links are 28 px tall, filter selects
  about 36 px, "Unread only" and "Show deleted" checkboxes 20 px, the notification filters
  36 px, the row "..." menus 22 px. Counts at 390: admin Clients 55, Calendar 33 (day cells are
  43 px wide, 1 px short, not a real miss), admin Modules 30, admin Notifications 19,
  Leads 9, Calendar filter links 2.
- UI-008, a lone info "?" in a card body. Still present on Settings, "Connected accounts", at
  390 and 1440: the "?" sits at the right edge of its own row. It is also on the audit log
  card at 390. It is not fixed.
- UI-023, px values. A fresh search for `px` in `app/**/*.tsx` and `app/**/*.css` finds only
  comments and `h-[4.75rem]`. I did not recheck the 14 values in the T-002 list, because that
  list is T-006 work.

## What is right, measured

- No page-level sideways scroll at 390, 768, 1280 or 1440 on any of the 23 pages. The only
  sideways scrollers are inside tab strips and the two tables named above.
- One `main` landmark on every page that rendered. No heading level is skipped: System reads
  H1, H2, H3; Leads reads H1, H2; every admin page reads H1 then H2.
- The focus ring is a 2 px accent outline. It showed on 16 of 18 tab stops on `/leads`, all 18
  on `/dashboard` and all 18 on `/settings`. The two stops without an outline on the element
  were the search input and the "Any source" select. The wrapper may draw the ring, and I did
  not confirm that.
- The new panel error on `/leads` reads well at 390: "This part of the page did not load.",
  "The rest of the page still works.", Try again, Open Support, and "Reference 61F436. The
  error was logged." The header, the search field, the tabs and the counts stay. The reference
  is 12 px and readable on a phone.
- Text is 12 px or 14 px on the client pages, except the 11 px rail email. The 10 px token from
  UI-003 is gone.
- Contrast is good in the dark theme. Muted text measures 7.59:1, body 15.93:1, accent
  7.73:1. The primary button text is dark on the accent, not white, so the pale blue buttons
  pass.
- Leads and Contacts tables stack into labeled cards below 1280 with no clipped cell and no
  lost column. At 1280 and 1440 the Leads table is 969 and 1129 px wide and reads well.
- UI-017 holds: `/booking` uses the shared notice with "Open settings". UI-020 holds: the
  public booking notice is the shared empty state. UI-011 holds: the audit log is in a card
  with labeled filters.

## The new error states, as asked

- `/leads` with `?stage=not-a-uuid` shows one panel error in place of the table. The page
  header, search, filters and tab counts stay. The card is readable at 390 and the reference
  is readable. This is the shape the other pages should use.
- `/contacts` would not fail from a bad input. `?page=999999999999999` and `?q=%00` render the
  normal empty page. The Contacts reads have no user input that makes them fail, so I could not
  put a panel error on that page. I did not change code or data to force one.
- `/dashboard` and `/contacts/[id]` were already failing on their own at every width, and both
  use the old bare bar (UI-025). That is the counter-example to the good Leads state.

## Screenshots and measurements

Every capture is a viewport capture, named page and width, in `agents/reports/ui-check-2/shots/`:
97 files, one per page and width, plus five probe captures.

- `dashboard-390.png`, `dashboard-1440.png`: the missing numbers and the bare bar; the clipped
  rail footer at 1440.
- `pipeline-390.png`, `pipeline-768.png`, `pipeline-1280.png`, `pipeline-1440.png`: the page
  replaced by one line at every width.
- `contact-detail-390.png`: the squeezed header and the empty record.
- `booking-390.png`, `support-390.png`: the four-row header and a 5 to 7 line description.
- `leads-390.png`, `admin-system-390.png`, `admin-notifications-390.png`: the cut tab strips.
- `admin-system-1440.png`: the 9 px chart labels.
- `calendar-390.png`: the Upcoming card above the month.
- `probe-leads-bad-stage-390.png`: the good panel error state.
- `measurements3.json`: every measurement per page and width (524 KB).
- `probes2.json`: the contrast, footer and long-query probes.

## Sidebar, asked directly

- Leads link: yes. `lib/modules.ts:83` in the `core_crm` routes, label "Leads", icon "leads".
  It renders through `components/client/AppShell.tsx:60-73` and
  `components/shared/WorkspaceShell.tsx:500-518`. It showed at 768, 1280 and 1440.
- Companies link: no. There is no `href: "/companies"` anywhere in `lib/modules.ts`, and no
  `/companies` page. The only mentions are the spec (`agents/specs/leads-companies.md:145`) and
  the open tasks T-054 and T-057.
- Active state: correct on every page checked. The active link has `aria-current="page"` and
  the raised background. The check in `WorkspaceShell.tsx:453-457` matches the exact path or a
  child path, and `:511` passes it to `SideNavItem`. Seen on Dashboard, Leads, Contacts,
  Pipeline, Calendar, Settings, and on admin Dashboard, Clients and System.

## What I could not see

- A tenant detail page under `/admin/clients/[tenantId]`. My link picked `/admin/clients/new`.
- The Contacts panel failure. No URL input makes a Contacts read fail without a code or data
  change, which the brief did not allow.
- A confirmed focus ring on the search input and the first select. Two of 18 tab stops had no
  outline on the element itself.
- Hover, open menus, the toast deck, dialogs and form errors. I did not create, edit or delete
  anything, apart from the read-only URL probes.
- Light mode, and the midnight, sand and forest families. A theme change writes to the tenant.
- The state after 21:56. The dev server answered HTTP 500 on `/login`, so I stopped.

## Checks

- No code changed, so I ran no build and no typecheck. The brief said not to run a build.
- The app was read-only from my side. The dev server and the database were already in use by
  another chat, and their edits show in the numbers above.
## Fresh-eyes pass, 11 Dec 2026, 390 and 1024

A reader who has not seen the app before walked the client and the admin area once at
390 and once at 1024, on a production-strength headless Edge session. This pass records
confusion, not breakage. Nothing here is fixed yet. Captures are in
`agents/reports/ui-check-3/shots/`, one per page and width.

| ID | Sev | Screen | Width | What a reader sees | Fix in one sentence |
| --- | --- | --- | --- | --- | --- |
| UI-034 | med | `/notifications`, `/admin/notifications` | 390 | Two tab rows sit one above the other. The first reads "All / Decisions / Email" and the second "Notifications / Snoozed / Done / Archived", with nothing naming either group. A reader cannot tell how "All" differs from "Notifications", or which row controls what. | Label each row ("Kind", "Show") or fold the state tabs into one "Show" menu. |
| UI-035 | med | `/admin/notifications` | 390 | Three rows read "System issue: CRM_RATE_LIMITED" with the same message at the same minute, and a fourth repeats another code twice. The list looks broken rather than counted. | Group identical events into one row with a count and the latest time. |
| UI-036 | med | `/admin` | 390, 1024 | The client health list starts straight after the Platform card with no heading, so nothing names the list or says the rows are clients. | Give the list a card header "Clients" with its count. |
| UI-037 | low | `/calendar` | 1024 | One sentence offers two controls for the same place: "Connect your calendar to sync bookings. Open Settings, Connections" plus a Connect button beside it. | Keep the sentence and the button, and drop the duplicate link. |
| UI-038 | low | `/leads` | 390 | The last item in the tab strip is a bare chevron with no name and no count, so a reader cannot tell what is behind it. | Name it, or show it only when a count is above zero. |
| UI-039 | med | `/booking` | 390 | The notice says "Add them in onboarding before you take bookings" and its button says "Open settings", which are two different places for one fix. | Make the sentence name the screen the button opens. |
| UI-040 | low | `/admin/system` | 390 | "Hourly / Daily / Weekly / Monthly / Yearly" sits at the far right with "Refreshes every 15 seconds" under it and no label, so it reads as unrelated to the charts below. | Label the group "Run window", or move it under the Modules heading. |
| UI-041 | low | `/admin/system?tab=settings` | 390 | "Settings" and "Provider apps" are two headings of the same size, one directly under the other, so the page reads as two titles. | Keep one heading and demote the second to a card title. |
| UI-042 | med | `/admin/clients` | 320, 1024 | The row checkbox and the "..." menu sit in their own bordered bands with no client name beside them, so a reader cannot tell which client they act on. | Put the checkbox and the menu on the row's name line. |
| UI-043 | low | `/admin/system?tab=providers` | 390 | "Remove" is plain text at the same weight as the provider name and sits between the name and its status, so a destructive action reads like part of the heading. | Make it a small secondary button at the end of the row, away from the name. |

### Order I would fix them in

1. UI-034, because two unlabeled tab rows stop a reader at the top of the screen.
2. UI-039, because the notice and its button point at different screens.
3. UI-036, because a list with no heading is the first thing on the admin home.
4. UI-042, because an unattached checkbox can select the wrong client.
5. UI-035, because duplicates hide how often a problem happens.
6. UI-037, 040, 041, 043, 038, in that order, as each is one local wording or weight change.
### Fixes applied in the same turn

- UI-023, the last pixel values. `Modal` and `Popover` take `width?: number | string`, so a
  number still works and a rem string passes. `Popover` now measures the panel for its
  placement maths, because a rem string cannot be subtracted from a pixel rect. The 13
  dialog and popover callers pass rem, and the two layout values from the T-002 list
  (the month grid media query at `48rem`, the notifications list column at `21.25rem`) are
  rem too. Verified: the bell popover at 390 measures 320 px and sits at x 8 to 328 inside
  the viewport.
- The clients table. I chose the stack: from `sm` down the label sits above its value, so
  every number is visible at 320 and 390. Measured after the change: 320 row 288 px in a
  270 px frame with all values readable, 390 row 340 px in a 340 px frame, no page scroll.
  The table no longer clips a value at 390. UI-042 records the checkbox and menu placement
  that the stack exposes.
- Provider setup. Each redirect URI is a bordered code line that wraps at 320, with a
  "Copy URI" button, so the value is readable and can be copied.
- The admin notifications page now uses `AdminPageFailure` on a session or config failure.
  `ErrorBox` stays for three cases only: the admin client detail "client not found" block,
  the sign-in screens, and the pages the build chat holds.
### Fixed on 11 Dec 2026

- UI-034, both notification screens. The bar is now two named groups: "Filter by kind"
  (All, Decisions, Email, Notifications) and "Filter by state" (Snoozed, Done, Archived).
  Read at 390 in the browser: the two groups report 4 and 3 buttons, so a screen reader
  says which row it switches.
- UI-036, admin home. The client list has an "h2" heading "Clients" with a client count,
  so the page reads Platform, Clients, Open errors. Seen at 390.
- UI-039, booking. The notice now names the same screen as its button: "Add them in
  settings before you take bookings" with "Open settings", and "onboarding" with
  "Open onboarding" when the tenant is still onboarding. Seen at 390.
- UI-042, admin clients, 320 and 1024. The row checkbox and the "..." menu now sit on the
  client name line, not in bands of their own. At 320 the checkbox is at x 33 on the name
  band and the menu at x 269; at 1024 the checkbox, the name and the menu share one line.
### Fixed on 11 Dec 2026, second round

- UI-035, both notification screens. Rows with the same kind, label, detail, source and
  time are one row with a count badge, and the detail pane lists every copy in that minute.
  Seen at 390: "System issue: CRM_RATE_LIMITED" and "System issue: CRM_UNAUTHORIZED" each
  read once with a badge of 3, and the newest time is on the row.
- UI-037, calendar. The not-connected line keeps "Connect your calendar to sync bookings."
  and its Connect button; the duplicate inline link is gone. The button won because a
  sentence that ends in a button reads better than one with a trailing link. Seen at 1024.
- UI-040, System. The five window buttons now sit under a visible "Run window" label, and
  the group keeps its aria-label. Seen at 390.
- UI-041, System settings. "Settings" is the title; "Provider apps" is now a small section
  label at 12 px instead of a second 17 px heading. Seen at 390.
- UI-043, System providers. Remove moved out of the name line into its own action row under
  a divider, and a confirm names the provider it will remove. Seen at 390 for the layout;
  the confirm did not open in the headless run, so its text is unverified.
- UI-038, Leads tab strip. Not fixed. The bare chevron is Astryx's own tab scroll arrow,
  marked `aria-hidden` and out of the tab order, not a tab. It cannot be named from this
  repo, and turning overflow off in the shared `DetailTabs` would change four pages two
  other chats hold tonight. Left as it is, with this note.
### Settled on 11 Dec 2026

- UI-038, detail tab strips. Measured first: at 320 the five Leads tabs run to x 420 in a
  272 px strip, and at 390 to x 420 in a 342 px strip. The strip does not scroll there
  (scrollWidth equals clientWidth), so the fifth tab, "All", could not be reached at all,
  by swipe or by arrow. The strip now wraps: at 320 the Leads tabs read "Open (4) Later (1)
  Won (1)" then "Lost (1) All (7)", all five inside 320 with no arrow. `DetailTabs` serves
  four strips: Leads, one lead, one contact and the admin client detail. Each now wraps
  instead of clipping the last tab; on a wide screen nothing changes, because they fit.
- UI-043 confirm. The dialog now names the provider in its title and says what happens
  next: "Remove Plivo?" with "It leaves the registry, so no client can connect it until
  you add it back. The adapter file stays, and the same slug works again." It also only
  mounts while it is open, so the page no longer holds eight hidden dialogs, one per row.
  Not seen opening: in four headless attempts the page never hydrated (no React fiber on
  its buttons and a real mouse click changed nothing), so the dialog was never on screen.
### Rough edges, 11 Dec 2026

- Inbox filters. The Kind select is gone; the tabs already choose the kind, so the select
  repeated the same choice and could be set to a kind with no tab to match it. What remains
  is the Source select and "Unread only", the narrower cuts that no tab covers. A client
  loses one combination: a kind inside a state, such as Email within Snoozed. Seen at 390
  after the production build: one row of tabs, one Source select, one checkbox.
- Calendar empty month. The "No bookings this month" block moved out of the page foot into
  the month card's own body, under the grid, and now borrows the help article's words:
  "Bookings appear in Calendar, and the system keeps your Google Calendar in step." Its one
  press is "Copy booking link", and when the tenant has no link the block shows the sentence
  with no button. Seen at 1024 after the build.
- Lead row on a phone. Not changed. The row is not its own component: the columns are built
  in `app/(client)/leads/page.tsx`, which the build chat holds tonight, and the stacked
  shape comes from the shared `DataTable`. A lead-first row with the checkbox on the name,
  one short line under it and the menu at thumb height is a change to that page's columns,
  so it waits for the build chat to leave the file.
