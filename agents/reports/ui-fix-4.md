# UI fix 4 — admin area (UI-028 remainder)

Scope: `app/(admin)/**` and components only the admin uses. No client pages, no shared
components other than one shared class in `NotificationsInbox.tsx` that only the admin
notifications page renders.

## Findings and changes

| # | Finding | Change | File |
|---|---------|--------|------|
| 1 | System tab strip hid "Providers" behind a scroll arrow at 320 and 390. | The admin wrapper makes the Astryx strip wrap below `md` and keeps each tab 44 px tall. All four tabs are visible in 2 rows at 320/390, one row from 768. | `components/admin/system/SystemTabs.tsx` |
| 2 | Module category strip did the same on the System → Modules tab. | Same wrap and 44 px rule. 5 tabs in 2 rows at 320/390, one row at 768 and 1440. | `components/admin/system/ModulesExplorer.tsx` |
| 3 | Client detail tab strip was 714 px wide inside a 320 px page and pushed the page to the right; the Health card text was clipped as a result. | The admin wrapper lets the shared strip wrap when its column is narrower than the tabs, and a `min-w-0` on both page columns stops the grid item from growing to the strip's width. | `components/admin/clients/ClientDetailTabs.tsx`, `app/(admin)/admin/clients/[tenantId]/page.tsx` |
| 4 | The Company / Contact / Onboarding / Appearance strip inside the client Overview ran off the card at 320 and 390. | Same wrap rule, 44 px tall below `md`. | `components/admin/clients/TenantDetailsView.tsx` |
| 5 | The "Expected account" input and "Send connect link" button sat in one nowrap row, 379 px wide in a 320 px card. | The row wraps and the input shrinks; the row is full width on phones, its own width from `sm` up. | `components/admin/clients/ConnectionsCard.tsx` |
| 6 | Admin read failures showed a bare `ErrorBox` line with no retry, no support path and no reference. | One admin failure wrapper: `AdminPageFailure` (whole page) and `AdminPanelFailure` (one part of a page). It logs with `logPageFailure`, then uses the shared `PageError` / `PanelError` and keeps the admin code and detail. | `components/admin/AdminFailure.tsx` (new) |
| 7 | Every admin page carried its own error card, so wording and actions differed. | Converted the session, config, tenant-not-found and data-read failures on the admin pages to `AdminPageFailure`, and the panel reads to `AdminPanelFailure`. | `app/(admin)/admin/layout.tsx`, `page.tsx`, `clients/page.tsx`, `clients/new/page.tsx`, `clients/[tenantId]/page.tsx`, `clients/[tenantId]/audit-log/page.tsx`, `clients/[tenantId]/deleted/page.tsx`, `clients/[tenantId]/modules/[moduleId]/page.tsx`, `system/page.tsx`, `system/modules/[moduleId]/page.tsx`, `system/provider-setup/page.tsx`, `account/password/page.tsx`, `account/two-factor/page.tsx`, `profile/page.tsx`, `components/admin/system/AuditLogPanel.tsx`, `components/admin/system/ModulesPanel.tsx` |
| 8 | The provider-connection alert on System was hand-built markup next to the audit error card. | Uses the shared `Notice`; the audit error uses `AdminPanelFailure`. | `app/(admin)/admin/system/page.tsx` |
| 9 | Clients summary labels were cut off ("Total cli…") at 320. | Labels wrap instead of truncating. | `app/(admin)/admin/clients/page.tsx` |
| 10 | Admin notifications filter card could not fit two selects side by side at 320. | The two selects stack below `sm`; the list pane gets `min-w-0`. | `components/shared/NotificationsInbox.tsx` |

The dead `ErrorBox` imports were removed in the same edits. The only remaining `ErrorBox`
use in the admin tree is the client-detail "client not found" block, which is a missing
record, not a read failure, so it keeps its header and Back action.

## Widths checked (headless Edge, screenshots in `agents/reports/ui-fix-4/shots/`)

| Page | 320 | 390 | 768 | 1440 |
|------|-----|-----|-----|------|
| Admin dashboard | ok | ok | ok | ok |
| Clients list | ok, labels wrap | ok | ok | ok |
| Add client | ok | ok | ok | ok |
| Client detail (Overview) | ok, 2 strips in 3 and 2 rows, 44 px, no overflow | ok | ok, strip wraps to 2 rows | ok, one row |
| Client audit log | ok | ok | ok | ok |
| System (all four tabs) | 4 tabs, 2 rows, 44 px | same | 1 row | 1 row |
| System forced failure (`?audit_error=CRM_DATA_FAILED`) | card with title, Try again, Open Support, reference | same | same | same |
| Notifications | selects stacked, all controls inside the card | ok | ok | ok |
| Profile | ok | ok | ok | ok |

Measured on the client detail at 320: page scroll width 320, tab strip 272 px wide and
3 rows, details strip 230 px wide and 2 rows, every tab 44 px tall, no element past the
viewport.

## Not verified / left

- Type check and build: `tsc --noEmit` reports one error and it is not in this work —
  `lib/n8n/triggers.ts(236,7)`: `runId` missing from the payload after another change
  added it to `N8nTriggerPayload` in `lib/n8n/types.ts`. Both files are uncommitted work
  from another chat; `next build` compiles every route successfully (36.6 s) and then
  stops on that same type error. Type check of the admin files passes.
- The shared `PageHeader` still squeezes at 320: the client name wraps to three lines and
  the header actions sit close to it. Out of scope (shared component).
- `app/(admin)/admin/notifications/page.tsx` still uses a bare `ErrorBox` when the session
  or the database config fails. Left alone as instructed.
- Shared `DetailTabs` is unchanged, so client pages that use it keep its non-wrapping strip.
- Seen but not fixed, because it is outside this brief: on the System → Modules tab at 768
  the four summary numbers in a module card sit tight ("Feature 4 Active 4 Inactive 0
  Tenants 19") in a 230 px card. The labels do not overlap, but they have almost no space
  between them (`components/admin/system/ModuleSummaryCard.tsx`).
- The client detail tabs wrap to two rows at 768 because the column there is 459 px and the
  seven tabs need about 714 px. One row from 1024 px up.
- The dev server is started again on `http://127.0.0.1:3000`; it had to be stopped for the
  build and the `.next` cache was removed.
