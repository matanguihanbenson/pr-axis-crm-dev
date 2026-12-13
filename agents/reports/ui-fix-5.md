# UI fix 5 — shared header, client failure card, module card

## 1. `PageHeader` squeeze at 320

Finding: at 320 the business name wrapped to three lines and the page actions sat beside it, so the two crowded each other. The actions also pushed the utilities off the right edge on long names.

Change, one file, `components/shared/PageHeader.tsx`:

- Below 768 the header is one column: the name block first, then the actions and the utilities on their own full-width row. From 768 the row returns, with the actions at the trailing edge.
- The `h1` takes at most two lines (`line-clamp-2`) and breaks long words, so it cannot run to three lines or past the header.
- The subtitle wraps and no longer pushes the actions off screen.
- The actions row wraps inside itself, so two buttons stack on a narrow phone instead of overflowing.

Ellipsis note: CSS has no middle ellipsis primitive that is Baseline. The clamp puts the ellipsis at the end of the second line. If riv wants the ellipsis in the middle of the name, that needs scripted truncation and its own decision.

## 2. Client failure card

Finding: the client face still returned a bare `ErrorBox` on the client pages this chat holds, so a failed read showed one line with no Try again, no Support and no reference.

Change: one shared wrapper, `components/shared/ClientFailure.tsx`, with `ClientPageFailure` (whole page) and `ClientPanelFailure` (one part of a page). It logs with `logPageFailure`, then shows the existing shared `PageError` / `PanelError` card, so the client gets the same Try again, Open Support and reference as the admin card. The code and the technical detail stay in the log: the client gets plain language, per the project rule, and the card names the reference.

A missing record stays a missing record: `app/(client)/support/[ticketId]` keeps its `ErrorBox` with the Back action when the ticket does not exist.

Pages changed:

- `app/(client)/layout.tsx` (session failure, inside the one `main`)
- `app/(client)/booking/page.tsx`
- `app/(client)/booking/details/[id]/page.tsx`
- `app/(client)/calendar/page.tsx`
- `app/(client)/messages/page.tsx`
- `app/(client)/notifications/page.tsx`
- `app/(client)/reviews/page.tsx`
- `app/(client)/settings/page.tsx`
- `app/(client)/support/page.tsx`
- `app/(client)/support/new/page.tsx`
- `app/(client)/support/[ticketId]/page.tsx` (read paths only)

Pages left for the build chat, because it holds them. They can call `ClientPageFailure` / `ClientPanelFailure` directly:

- `app/(client)/leads/page.tsx`, `app/(client)/leads/[id]/page.tsx`
- `app/(client)/pipeline/page.tsx`
- `app/(client)/dashboard/page.tsx`
- `app/(client)/contacts/page.tsx`, `app/(client)/contacts/[id]/page.tsx`, `app/(client)/contacts/[id]/edit/page.tsx`

`components/client/ContactOverview.tsx` also still imports `ErrorBox`; it belongs to the contact page, so it goes with that handover.

## 3. `ModuleSummaryCard` at 768 and 1024

Finding: four numbers in one row inside a 230 px card at 768 packed the labels against each other.

Change, `components/admin/system/ModuleSummaryCard.tsx`: two numbers per row below 1024, four from 1024, where the card is about 350 px wide. Labels are at the small type step and each cell has its own column.

Measured cell widths: 320 → card 272 px, 2 columns of 97 px; 768 → card 222 px, 2 columns of 72 px; 1024 → card 350 px, 4 columns of 62 px. Every label stays on one line.

## Widths checked, with headless Edge against a production build

Captures in `agents/reports/ui-fix-5/shots/`. Every page below was loaded at 320, 390 and 768 unless noted.

| Page | 320 | 390 | 768 |
|------|-----|-----|-----|
| `/dashboard` | actions under the name | same | actions beside the name |
| `/leads` | under | under | beside |
| `/pipeline` | under | under | beside |
| `/contacts` | under | under | beside |
| `/leads/[id]` | under | under | beside |
| `/booking` | under | under | beside |
| `/calendar` | under | under | beside |
| `/messages` | under | under | beside |
| `/notifications` | under | under | beside |
| `/reviews` | under | under | beside |
| `/settings` | under | under | beside |
| `/support` | under | under | beside |
| `/support/new` | under | under | beside |
| `/admin` | under | under | beside |
| `/admin/clients` | under | under | beside |
| `/admin/clients/new` | under | under | beside |
| `/admin/clients/[tenantId]` | under | under | beside |
| `/admin/clients/[tenantId]/audit-log` | under | under | beside |
| `/admin/clients/[tenantId]/deleted` | under | under | beside |
| `/admin/system` (four tabs) | under | under | beside |
| `/admin/system/modules/[moduleId]` | under | under | beside |
| `/admin/system/provider-setup` | under | under | beside |
| `/admin/account/password`, `/admin/account/two-factor`, `/admin/profile`, `/admin/notifications` | under | under | beside |

The long name "Provision QA send 1796658513404" was checked on `/admin/clients/[tenantId]`: one line at 320 and 390, two lines at 768, never three, never past the header.

Every page above reported one `main`, a document width equal to the viewport, and no header element past the right edge.

Two overflows are older than this change and belong to other parts of the page: the clients table sits 60 px wider than a 320 viewport inside its own scroller, and the provider setup page prints two OAuth URLs longer than a 320 line.

## Not checked

- The client failure card was not forced to fail: a client page needs a session, and without one the app returns the sign-in screen. The card itself is the shared `PageError` seen at 320 in the forced admin failure in `agents/reports/ui-fix-4.md`; the new wrapper only adds the log call in front of it.
- `/contacts/[id]` and `/booking/details/[id]` on the client face: the client test tenant has no contact and no appointment, so both answers are 404 and no header renders. Their headers use the same component as the rest of the table above.
- `/admin/clients/[tenantId]/modules/[moduleId]` answers 404 for the module id tried, so its header was not viewed.
- 1440: the header switch happens at 768, and the 768 rows already show the actions beside the name. 1440 was checked in `ui-fix-4` on the same component.

## Build and checks

- `npm run build` exit 0 on a clean `.next` (Turbopack, all routes).
- `npm run typecheck` exit 0 immediately after these edits.
- `npm run check:decisions` exit 0, 398 entries.
- A later `typecheck` run reports two errors in files this chat does not hold: `app/(client)/dashboard/page.tsx` (`getSetupClient`) and `lib/db/mail-tokens.ts` (an unknown error code). Both are the build and data chats' uncommitted work in progress.
- The sweep ran against a production server on 127.0.0.1:3001. The dev server was stopped for the build and is started again on 127.0.0.1:3000.
