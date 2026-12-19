# Tasks

Open tasks only. `spec` adds a task and moves a finished task to `archive.md`.

Format: `- [ ] T-nnn <task> (<agent>)`

## Open

- [x] T-225 Make the Quotes list easier to scan and find with a count line and filtered count, search by quote number, title or contact name, the existing status tabs, rows showing number, title, contact link, status, total and valid-until or sent date in the business timezone at 44 px, plain empty lines and browser-free tests. Read D-508. Done 18 Dec 2026; `tests/quote-list.test.mjs` passes 4 tests, `tests/quotes.test.mjs` passes 8 tests, `tests/quote-detail.test.mjs` passes 6 tests, `tests/quote-copy-nudge.test.mjs` passes 4 tests, `tests/quote-gate.test.mjs` passes 3 tests, `tests/quote-answer.test.mjs` passes 24 tests, `tests/customer-invoices.test.mjs` passes 14 tests and `tests/list-export.test.mjs` passes 9 tests; typecheck, production build, `check:tenant-scope`, `check:prohibited` and `check:decisions` pass. No browser visual check was done.

- [x] T-224 Fix three code review findings: keep the Auth user of an unfinished signup who also belongs to another business and delete the Auth user before the placeholder tenant, move pending visit reminders to the visit's new customer when a visit changes contact, and load the linked company on every contact detail tab, with focused tests. Read D-507. Done 18 Dec 2026; `tests/signup-discard.test.mjs` passes 2 tests, `tests/visit-reminder.test.mjs` passes 8 tests, `tests/onboarding-account.test.mjs` passes 8 tests and `tests/contact-page.test.mjs` passes 6 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-222 Catch up client help for Pipeline, Leads, Templates, the quote page and the Automations list, with the new summary cards, search, filters, row facts and plain empty lines, and refreshed stale Leads tab and filter wording. Read D-506. Done 18 Dec 2026; `npm run check:help` passes with 71 articles, 14 topics, 280 addresses, 1612 labels, 134 cross-links and 38 pictures; `npm run check:decisions` passes. No browser visual check was done.

- [x] T-223 Make the Services page easier to scan with a count line and filtered count, search by service name, an Availability filter for Offered and No longer offered, rows showing name, price, duration and completed visits this month, 44 px rows, plain empty lines and browser-free tests; fix the stale contacts.stage scan to read only the contacts query chain. Read D-505. Done 18 Dec 2026; `tests/services.test.mjs` passes 11 tests, `tests/services-list.test.mjs` passes 3 tests and `tests/contacts-customers.test.mjs` passes 2 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-221 Redesign the client login page with a two-panel brand layout on wide screens, PR-AXIS name, one calm CRM line and a simple CSS-drawn product preview beside the form, one clean column with the short brand line above the form on narrow screens, unchanged sign-in, reset, sign-up and Turnstile behaviour, 44 px targets and browser-free tests. Read D-504. Done 18 Dec 2026; `tests/login-layout.test.mjs` passes 4 tests; typecheck, production build, check:tenant-scope, check:prohibited and check:decisions pass. No browser visual check was done.

- [x] T-220 Make the Automations list easier to scan with a count line and filtered count, search by automation name and template name, an On or Off filter, each card showing the trigger in plain words, the template it sends, its On or Off state and when it last ran with what happened, plain empty lines for no automations and no matches, and browser-free tests. Read D-503. Done 18 Dec 2026; `tests/automation-list.test.mjs` passes 7 tests, `tests/automation-run-log.test.mjs` passes 5 tests, `tests/automation-triggers.test.mjs` passes 3 tests and `tests/automations.test.mjs` passes 10 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-219 Give the client Dashboard home a clear hierarchy with Today leading, related 70:30 pairs for Overview and Follow-ups and leads, calm spacing and area headings with quiet subtext and full-page links, unchanged card designs, one column at 320 px, updated dashboard help and browser-free tests. Read D-502. Done 18 Dec 2026; `tests/dashboard-layout.test.mjs` passes 4 tests, `tests/dashboard-sections.test.mjs` passes 5 tests, `tests/dashboard-money.test.mjs` passes 4 tests and `tests/dashboard-today.test.mjs` passes 12 tests; typecheck, production build, check:help, check:tenant-scope, check:prohibited and check:decisions pass. No browser visual check was done.

- [x] T-218 Make the Templates page easier to scan and use with a template count and filtered result count, search by template name and subject, a kind filter when more than one kind exists, rows showing kind, subject and last edited with 44 px targets, plain empty lines for no templates and no search matches, and browser-free tests. Read D-501. Done 18 Dec 2026; `tests/email-template-list.test.mjs` passes 4 tests, `tests/email-builder-screen.test.mjs` passes 4 tests, `tests/email-templates.test.mjs` passes 16 tests and `tests/email-templates-actions.test.mjs` passes 10 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-217 Make the Leads page easier to scan and act on with summary cards for leads in the last 7 days, top three sources, not yet followed up and converted leads, search for lead name, contact name, email or phone, a source filter, source and date added on each row in the business timezone, 44 px row links, plain empty lines for no leads and no search matches, and browser-free tests. Read D-500. Done 18 Dec 2026; `tests/leads-content.test.mjs` passes 10 tests, `tests/leads-summary.test.mjs` passes 3 tests, `tests/leads-page.test.mjs` passes 7 tests, `tests/lead-row-link.test.mjs` passes 5 tests and `tests/lead-copy.test.mjs` passes 4 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-215 Add Visits page help for the summary cards, filters, row links and range empty lines, and polish the Contacts and Companies list pages with top counts and filtered result counts, name/company and name/website search, clear controls, scannable rows with 44 px targets, logo or default icon and plain empty lines; keep existing filters and create, edit and delete behaviour. Read D-499. Done 18 Dec 2026; `tests/list-pages.test.mjs` passes 5 tests and `tests/companies.test.mjs` passes 7 tests; typecheck, production build, `check:help`, `check:tenant-scope`, `check:prohibited` and `check:decisions` pass. No browser visual check was done.

- [x] T-216 Make the deals pipeline easy to read at a glance with per-stage open deal counts and open value in the owner's stage order, total open deals and value, won this month in the pipeline, search for deal title or contact name, an owner filter when the business has more than one member, plain per-stage empty lines and browser-free tests. Read D-498. Done 18 Dec 2026; `tests/fast-filters.test.mjs` passes 3 tests, `tests/pipeline-board.test.mjs` passes 8 tests and `tests/list-export.test.mjs` passes 9 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-214 Enrich the Quote detail page with a header showing the quote number as the one main heading, status, total and linked contact and company, a short newest-first history from created, sent and accepted or declined dates (no viewed date exists), plain empty lines and shared record cards, while keeping line items, answer and convert behaviour and wording unchanged; update the stale invoice reminder cron test to expect the daily schedule from vercel.json. Read D-497. Done 18 Dec 2026; `tests/quote-detail.test.mjs` passes 6 tests, focused quote tests and invoice tests pass; typecheck, production build, `check:tenant-scope`, `check:prohibited` and `check:decisions` pass. No browser visual check was done.

- [x] T-213 Make the Visits page easier to scan and act on with summary cards for visits completed, visits coming up, cancelled and visit value on the chosen range and filters, clear status and date range filters plus service only when there is more than one service, row links to the contact and company with the saved price, plain empty lines per filter and browser-free tests. Read D-496. Done 18 Dec 2026; `tests/visits-page.test.mjs` passes 16 tests, `tests/visits-filters.test.mjs` passes 3 tests and `tests/list-export.test.mjs` passes 9 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass. No browser visual check was done.

- [x] T-211 Enrich the Invoice detail page with a header showing the invoice number as the one main heading, status, total, amount paid, remaining balance, linked contact, company and quote, keep the existing payments list with balance and add a short newest-first history from sent, paid, voided, payments and reminders (no viewed date or deal link exists), with plain empty lines and unchanged invoice actions, money rules, totals and PDF behaviour. Read D-494. Done 18 Dec 2026; `tests/invoice-detail.test.mjs` passes 6 tests and focused invoice tests pass except the existing unrelated Vercel cron schedule assertion in `tests/invoice-plan-gates.test.mjs`; typecheck, production build, `check:tenant-scope`, `check:prohibited` and `check:decisions` pass. No browser visual check was done.

- [x] T-210 Make the Reports page answer where money and work come from for the picked range with top five clients by paid revenue linking each client, top five services by completed visit value, and a Bookings and pipeline card with completed visits, bookings made and open pipeline value, plus plain empty lines and tenant-scoped reads. Read D-493. Done 18 Dec 2026; `tests/reports.test.mjs` passes 12 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-208 Fix the three booking review findings: keep the business-hours fallback when availability is null and only a buffer or other setting is saved, stop admin test bookings from creating a lead or firing workflows and automations, enforce availability, days off, notice and buffer rules inside the booking and move functions under a lock with a hosted migration, and add focused tests. Read D-491. Done 18 Dec 2026; `tests/booking-rule-guards.test.mjs` passes 5 tests and focused booking tests pass; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-209 Redesign signup and onboarding with a clear exit on every step, safe cleanup for unverified signups and resume for verified drafts, an optional business logo with Skip for now, friendly one-question steps, progress bar and tappable template cards, updated client help and browser-free tests. Read D-492. Done 18 Dec 2026; `tests/onboarding-account.test.mjs` passes 8 tests; typecheck, build, check:help, check:tenant-scope, check:prohibited and check:decisions pass.

- [x] T-207 Enrich the Contact detail page with a header showing name, phone and email links, linked company and tags, open deals with stage and value, recent quotes and invoices shown only when the plan allows, and keep the timeline and notes, with plain empty lines and tenant-scoped reads. Read D-490. Done 18 Dec 2026; `tests/contact-timeline.test.mjs` passes 8 tests and `tests/contact-page.test.mjs` passes 5 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-205 Enrich the Deal detail page with a header showing title, stage, value, linked contact and company, a short newest-first stage history, linked quotes and invoices with status and amount, and recent activity, with plain empty lines and tenant-scoped reads. Read D-489. Done 18 Dec 2026; `tests/deal-timeline.test.mjs` passes 7 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-204 Enrich the Company detail page with a logo header, phone and website, added line, open deals with open and won totals, recent quotes and invoices, linked contacts and timeline, with plain empty lines and tenant-scoped reads. Read D-488. Done 18 Dec 2026; `tests/company-timeline.test.mjs` passes 6 tests and `tests/company-content.test.mjs` passes 13 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-203 Show the active business name, logo (or store icon) and plan subtext in the client sidebar header, keeping the pr-axis brand on public pages and the admin shell. Read D-487. Done 18 Dec 2026; `tests/plan-panel-label.test.mjs` passes 2 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-202 Add the Visit coming up automation trigger with hours before the visit, one reminder per booking, skip for short-notice, cancelled, past or no-mail visits, reschedule handling, run log entries, migration applied to hosted dev and browser-free tests. Read D-486. Done 18 Dec 2026; `tests/visit-reminder-rules.test.mjs` passes 4 tests and `tests/visit-reminder.test.mjs` passes 7 tests; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-201 Show the active business plan label in the account profile panel and sidebar account area for the signed-in user, with a pending scheduled change when set and a link to Settings, Plan and billing for owners only. Read D-485. Done 18 Dec 2026; `tests/plan-panel-label.test.mjs` passes 1 test; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-200 Polish the email builder: merge field list with insert at cursor, subject hint and count, phone and desktop preview widths, plain empty and error states, specific loading toasts, and booking help wording. Read D-484. Done 18 Dec 2026; `tests/email-templates.test.mjs` and `tests/email-builder-screen.test.mjs` pass 20 tests; typecheck, build, `check:help`, `check:tenant-scope`, `check:prohibited` and `check:decisions` pass.

- [x] T-199 Polish the public booking page: business name, logo, visit length, plain timezone line, owner hours line, upcoming days off, clearer business-timezone confirmation, readable helpers and browser-free tests. Read D-483. Done 18 Dec 2026; `tests/public-booking-page.test.mjs` passes 5 tests.

- [x] T-198 Add the owner-only Activity log at Settings, Activity with server-side recording for contacts, companies, deals, quotes, invoices, payments, team, plan and module actions, automatic and client-link actors, tenant RLS, 180-day cleanup prune, hosted migration and browser-free tests. Read D-482. Done 18 Dec 2026; `tests/activity-log.test.mjs` passes 5 tests and `tests/activity-log-action.test.mjs` passes 1 test; typecheck, build, tenant-scope, prohibited and decisions checks pass.

- [x] T-197 Add Automations trigger and Replies client help, unmatched replies admin help, help centre top search, start-here search line, Activity log and booking hours client articles, plus document every environment variable in `.env.example` and fix the README inbound mail line. Read D-481. Done 18 Dec 2026; `check:help`, `check:decisions` and `typecheck` pass.

- [x] T-196 Add owner-set booking availability rules on the shared booking link card: weekday hours, visit length, buffer, minimum notice, days off, public slot filtering in the business timezone, migration applied to hosted dev, and browser-free tests. Read D-480. Done 18 Dec 2026; `tests/booking-availability.test.mjs` passes 6 tests and `tests/booking-availability-action.test.mjs` passes 3 tests.

- [x] T-195 Add the `Set up your workspace` checklist card on Dashboard home above Needs you today with six real-data steps, role and plan locks, per-user persistent dismiss, migration and client help. Read D-479. Done 18 Dec 2026; `check:help`, `check:decisions`, `check:prohibited`, `check:tenant-scope` and `typecheck` pass.

- [x] T-194 Update Automations client help for the Run log. Add How to pay to Settings, Money, hide the public section when empty, show the text on the in-app invoice page, update Settings and invoice help, apply the 600-character owner-only migration. Read D-478. Done 18 Dec 2026; `check:help`, `check:decisions`, `check:prohibited`, `check:tenant-scope` and `typecheck` pass.

- [x] T-193 Add Quote accepted, Invoice paid, Booking confirmed and Deal stage changed triggers to `/automations`, with the stage choice for the chosen business stage, one trigger definition table, event hooks, migration and tests. Read D-477. Done 18 Dec 2026; `tests/automation-triggers.test.mjs` passes 3 tests and `tests/automations.test.mjs` passes 10 tests.

- [x] T-192 Apply the invoice-kind migration to hosted dev, add the search command box client help article, update admin money and churn report help, and add module store status dots. Read D-476. Done 18 Dec 2026; `tests/module-store-screen.test.mjs` passes 4 tests and `tests/email-templates.test.mjs` passes 11 tests.

- [x] T-191 Add a read-only Run log to `/automations` with last 50 runs, Show more, step outcomes, plain failure reasons, quiet-hours Held and late delay, migration and tests. Read D-474. Done 18 Dec 2026; `tests/automation-run-log.test.mjs` passes 5 tests and `tests/automations.test.mjs` passes 8 tests.

- [x] T-190 Rebuild the shared header search button and Ctrl/Cmd+K modal as a universal command palette with quick actions, pages, record search, keyboard navigation and tests. Read D-471. Done 17 Dec 2026; `tests/global-search.test.mjs` passes 5 tests.

- [x] T-189 Add ready-made automation templates on the existing `/automations` page and store, with a prefilled normal form, plan-aware template list, duplicate-name line and tests. Read D-468. Done 17 Dec 2026; `tests/automations.test.mjs` passes 7 tests.

- [x] T-187 Add Download CSV buttons and server-side list exports for Contacts, Companies, Deals and Invoices (owner). See D-463, `tests/csv-export.test.mjs` and `tests/list-export.test.mjs`.

- [x] T-186 Put Reports in the client sidebar and document Reports and top bar record search in client help (owner). See D-461 and `tests/nav-reports.test.mjs`.

- [x] T-185 Rebuild the client Reports page around real payments, balances, completed visits with saved prices, deals and top services, with This month, Last month, This quarter and This year ranges (owner). See D-460 and `tests/reports.test.mjs`. Reports is not in the sidebar because `lib/modules.ts` was off-limits.

- [x] T-184 Give the company detail page the shared timeline, top strip, linked records and owner logo upload/remove (owner). See D-458 and `tests/company-timeline.test.mjs`, `tests/company-logo.test.mjs`. The existing `tenant-logos` bucket migration was applied to hosted.

- [x] T-173 Restore held-mail imports and align the screen with the current data contract (owner). Typecheck and production build pass; see D-449 and agents/reports/T-173.md. Hosted DB needs 20261215024000_held_messages.sql if it has not been applied.

- [ ] T-172 Improve table action button spacing, contrast, and labeled overflow separators (owner). Core UI is implemented and typechecked; completion awaits the required built-output doctor and signed-in visual check. See agents/reports/T-172.md.

- [x] T-171 Add attributed task history and details, confirmed task actions and consistent icon actions across all data tables (owner). See D-430 and agents/reports/T-171.md.

- [x] T-170 Redesign the customer, work, scheduling and communication pages, including task history and comprehensive service details (owner). See D-429 and agents/reports/T-170.md.

- [x] T-169 Audit and reorganize the CRM from first use through daily work and admin oversight, add real visual comparisons and document the design for future agents (owner). See docs/product-design.md and agents/reports/T-169.md. D-428.

- [x] T-154 Replace Pipeline card metadata badges and text with labeled icons (ui). Verified in Edge, D-385.

- [x] T-153 Compact opportunity dropdown contents and put new contact phone on its own row (ui). Verified in Edge, D-385.

- [x] T-152 Add searchable calling codes and searchable opportunity contact and company pickers (ui). Verified in Edge on dev, D-384.

- [x] T-151 Center shared header content and use the compact shared height in Help (ui). Verified in Edge, D-383.

- [x] T-150 Connect the expanded Help subtopic's article line to its toggle (help). Build and browser verified, D-380. Commit pending earlier decision entries.

- [x] T-149 Separate Help sidebar subtopic and article connector lines (help). Browser and build verified, D-379. Commit pending earlier decision entries.

- [x] T-001 Write the UI consistency spec into `agents/specs/ui-consistency.md` (spec)
- [ ] T-002 List every px value in the app that should be rem. Report the list, do not restyle a page yet (ui)
- [ ] T-003 Run the first full security audit of this repository and write the report to `audit/` (security-audit)
- [x] T-004 Write a spec file per open phase in the README status table (spec)
- [ ] T-005 UI phase A, list every page, the shared part each control uses, and every page that builds its own part (ui)
- [ ] T-006 UI phase B, apply the px list to the tokens, units and shared parts in `lib/themes.ts`, `app/globals.css` and `components/` (ui)
- [ ] T-007 UI phase C, give every shared part its eight states and point every page at the shared part (ui)
- [ ] T-008 UI phase D, fix the widths from 320 to 2560 px, with a max-width container at 1920 and 2560 (ui)
- [ ] T-009 UI phase E, fix the accessibility items in `agents/specs/ui-consistency.md` section 3.7 (ui)
- [ ] T-010 UI phase F, walk the pages and widths in the UI standard and report what was seen and what was not (ui)
- [ ] T-011 Phase 1, apply the migrations to a dev Supabase project and run `tests/rls-isolation.mjs` (data)
- [ ] T-012 Phase 4, add the missing n8n trigger calls and prove one run end to end per provider (data). Read `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out" for the send path
- [ ] T-013 Phase 5, prove the public booking page, the capacity rule and the module gate on a dev tenant (data)
- [ ] T-014 Phase 6, build the Stripe Payment Link for one invoice (data)
- [ ] T-015 Phase 7, close the open admin items, the Clients phone column and the provisioning steps (data)
- [ ] T-016 Phase 9, run the 21 QA gates in dev and report pass or fail per gate (security-audit)
- [ ] T-017 Theme, run `20261127000003_theme.sql` on dev and check the four families in both modes (ui)
- [ ] T-018 Remove "Open tenant account": the control, the server action, the `admin.accessed_tenant` audit write and the magic link, per D-312 (bug)
- [ ] T-019 Show `tenants.phone_number` in the Clients list, with the phone as a small line under the name below `md` (ui)
- [x] T-018 SEC-001 Restrict the public booking page and booking writes to an active tenant, so an onboarding or paused client takes no public booking (security-fix)
- [x] T-019 SEC-002 Replace the per process public booking counter with a durable per address limit (security-fix)
- [x] T-020 UI-001 Add one max-width content container to `WorkspaceShell` so no page spans 2300 px at 1920 and 2560 (ui)
- [x] T-021 UI-002 Stack the admin Clients table below `lg` or make its frame scroll, so no column is cut between 768 and 1300 (ui)
- [x] T-022 UI-003 Fix the small type step, which resolves `text-xs` to 10 px in the token layer (ui)
- [x] T-023 UI-004 Add one `main` landmark to the app shell (ui)
- [x] T-024 UI-005 Raise every touch target to 44 by 44 CSS px on phone widths in the shared controls (ui)
- [x] T-025 UI-024 Check the login submit path and every form that uses the shared `Button`, with a real mouse click and with Enter, and add a test that fails if the path breaks (ui)
- [x] T-026 UI-025 Make text fields, selects and text areas 44 px tall below 48rem, with the border and the control inside at one height, and give the checkbox a larger hit area without a larger box (ui)
- [x] T-027 UI-006 Check the duplicate Open navigation button at 768 and up. Not reproducible: no such button exists at 768, 1024, 1280 or 1440, fresh or after a resize from 390 (ui)
- [x] T-028 UI-007 Put the dashboard counts first, move the Follow-ups info to the card header, and use the shared empty state (ui)
- [x] T-029 UI-008 Check the info button in the card body on `/settings` and `/contacts`. Not reproducible: every card info button is in the card header (ui)
- [x] T-030 UI-009 Show the search label on the Contacts, Clients and audit log toolbars (ui)
- [x] T-031 UI-010 Replace the uppercase 10 px stat strip on the module cards with the shared stat part (ui)
- [x] T-032 UI-011 Put the audit log in the shared card frame with its filters in the card body (ui)
- [x] T-033 UI-012 Use the shared empty state in the calendar Upcoming bookings card (ui)
- [x] T-034 UI-013 Keep a gap between the calendar legend items and let them wrap (ui)
- [x] T-035 UI-014 Give `EmptyState` a heading level and start page level states at h2, so no page skips from h1 to h3 (ui)
- [x] T-036 UI-015 Collapse the pipeline filters into one Filters button below 48rem and keep the action row left aligned when it wraps (ui)
- [x] T-037 UI-016 Check the Support toolbar grid. Not reproducible: the search takes the free width and the Status select keeps its field width, the same pattern as Contacts (ui)
- [x] T-038 UI-017 Use the shared warning part with an action for the booking opening hours notice (ui)
- [x] T-039 UI-018 Keep the header utilities at the trailing edge at every width (ui)
- [x] T-040 UI-019 Align the Show deleted checkbox row with the select beside it on the Contacts toolbar (ui)
- [x] T-041 UI-020 Use the shared empty state for the not taking bookings notice on the public booking page (ui)
- [x] T-042 UI-021 Check the right end of the three getting started rows at 1440. Confirmed: Open and Done render and sit at the right edge, so there is no defect (ui)
- [x] T-043 UI-022 Keep one of the two not connected lines on each provider in Settings (ui)
- [ ] T-044 UI-023 Apply the 14 px values from `agents/reports/T-002-px-list.md` to rem, widening the popover and dialog `width` props to `number | string` first. This is T-006's work and is left open (ui)
- [x] T-045 Leads migration, add `lead_sources`, the `contacts.lifecycle` fields, drop `contacts.stage` and `opportunities.archived_at`, add the six functions, and backfill the dev data with the next step "Review this lead" and no due date (data)
- [x] T-046 One lead writer, `createLead` with the phone and email duplicate check, wired to the manual add, the quick add, the booking page and the telephony webhook (data)
- [x] T-047 Leads page `/leads` with its tabs, filters, columns and states, including the "Needs attention" and "No date" groups and the "No date" filter (ui)
- [x] T-048 Lead page `/leads/[id]` with the person, next step and state cards and the activity tabs (ui)
- [x] T-049 Add lead panel on the Leads page, replacing the Contacts create panel (ui)
- [x] T-050 Won dialog and its call to `win_lead` (ui). Shipped through T-145.
- [x] T-051 Lost and Later dialogs, with a required reason and a required revisit date, and the revisit pickup on the Leads and Pipeline pages (ui). Dialogs shipped through T-145 and both routes call the pickup reader.
- [x] T-052 Pipeline board, open leads only, Won and Lost drop dialogs, no cards in closed columns, Set later in the card menu (ui). Verified in dev, D-382. Push blocked by clean-base typecheck.
- [ ] T-053 Require the next step on every card, keep the due date optional, and show "No next step" and "No date" in their own tones (ui)
- [ ] T-054 Leads due count that a visit does not clear (ui). Sidebar Leads and Companies links are shipped.
- [x] T-055 Contacts page as the customer list, no create panel, no stage, no source, and the contact-since column (ui)
- [x] T-056 Contact page and edit form without the stage and source fields, with the lead history fact (ui)
- [x] T-057 Companies list page `/companies` (ui). Shipped through T-147.
- [x] T-058 Company page `/companies/[id]` with its details, people and activity (ui). Activity verified in dev, D-378. Commit pending earlier decision entries.
- [ ] T-059 Dashboard wording and counts, new leads, contacts and the source chart from `lead_sources` (ui)
- [ ] T-060 R1 Remove `contacts.stage`, its index and the `sync_contact_stage` mirror trigger (data)
- [ ] T-061 R2 Remove the stage write path, `requireStage`, `moveContactToStage`, `moveContactStageAction` and the stage field on the contact form (data)
- [x] T-062 R3 Remove the Archived tab, `setOpportunityArchived`, `deleteOpportunity` and their server actions (data)
- [ ] T-063 R4 Remove the Stage and Source columns and filters on Contacts (ui)
- [ ] T-064 R5 Remove the `LeadSource` union and the fixed `sourceLabel` map, read every label from `lead_sources` (data)
- [x] T-065 R6 The admin contact import becomes a lead writer, and its copy is corrected (data)
- [ ] T-066 The six rule tests in `agents/specs/leads-companies.md` section 7, each failing before the change, including a lead with no due date that stays out of the count and a Later lead with no date that is refused (data)
- [ ] T-067 Automation recipe list, one `recipes` table with the key, the name, the plain description, at most three field labels and the channel, seeded with the eight first recipes and the exact titles and sentences in `agents/rules/automation.md`, one channel per recipe, per D-338. Start this only after T-045 to T-066 are done (data). Superseded for slice 1 by T-188: the `automations` table and `automation_runs` log now exist as an in-app automation store, with no recipe store yet (D-465)
- [ ] T-068 Automation run log, add the run id, the recipe key, the record type, the record id and the plain error to `workflow_runs`, and the tenant read the page needs (data)
- [ ] T-069 Recipe settings per tenant, one `tenant_recipes` row with the on flag, the pause flag and the field values, off for a new tenant, one press to turn on and off (data)
- [ ] T-070 One n8n workflow with the recipe switch on the recipe key, and the run id as the de-duplication key (data). Read `agents/specs/phase-4-automations.md` section "The wiring contract" before you write the workflow, and section "The sender, and whose name goes out" for the sender the run reads
- [ ] T-071 Automation write-back, record the result and a plain error on the run row, and refuse a second send for a run id that was already used (data). Read `agents/specs/phase-4-automations.md` section "The wiring contract" before you write the write-back, and section "The sender, and whose name goes out" for the sender check
- [ ] T-072 Automations page for the client, the recipe list, the switch, the at most three fields, the pause and the run log in short words (ui). Read `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out" for the sender screen, the live sender line and the one key field
- [ ] T-073 Recipe, new lead auto-reply (data)
- [ ] T-074 Recipe, missed call text back (data)
- [ ] T-075 Recipe, appointment reminder (data)
- [ ] T-076 Recipe, review request (data)
- [ ] T-077 Recipe, no-show follow-up (data)
- [ ] T-078 Recipe, quote follow-up (data)
- [ ] T-079 Recipe, birthday message (data)
- [ ] T-080 Recipe, quiet lead nudge (data)
- [ ] T-081 Untrusted input guard, treat message text, an image, a voice note and an email body as data and never as an instruction, with a test (data)
- [ ] T-082 Automation isolation tests, a recipe reads only its own tenant and cannot change money, a role, a plan or a setting (test)
- [ ] T-083 Automation pause test, a paused recipe stops future runs and a repeated run id sends one message (test)
- [ ] T-085 Sender screen in setup and in Settings, the live sender line, the provider list for the tenant's country, the one key field, the test message, the replace and the remove (ui). Read `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out"
- [ ] T-086 Country and time zone field in the first setup step, the stored country code and time zone, and the provider list it unlocks, with a refusal in plain words when the country has no registered sender (data). Read `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out"
- [ ] T-087 Key store, encrypted at rest, written once and never shown back, never in a log, an error or a run row, removable in one press (data). Read `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out"
- [x] T-100 Mail inbound route, one address per tenant, with the shared secret, the size cap and the time limit through `lib/http/request-guard.ts` (data). Read `agents/rules/mail.md` section "Inbound rules"
- [x] T-101 Mail check, run the SPF, DKIM and DMARC result check before a forward, and mark a failed check unverified with no forward (data). Read `agents/rules/mail.md` section "Inbound rules"
- [x] T-102 Contact check before a forward, so a stranger is quarantined and only a contact of that tenant is forwarded (data). Read `agents/rules/mail.md` section "Inbound rules"
- [ ] T-103 Mail body shown as text with no remote images and no scripts, attachments listed by name and size and never fetched (ui). Read `agents/rules/mail.md` section "Inbound rules"
- [x] T-104 Auto-reply loop guard, drop auto-submitted messages, refuse every auto-reply and cap one reply per thread per day (data). Read `agents/rules/mail.md` section "Inbound rules"
- [x] T-105 Per-tenant outbound limit per minute and per day, read before each send (data). Read `agents/rules/mail.md` section "Outbound rules"
- [x] T-106 Header injection clean on every field that reaches a header, with a strict address check and a refusal on a line break (data). Read `agents/rules/mail.md` section "Outbound rules"
- [x] T-107 Reply address verification by a link, or equal to the signup address, before the address is used (data). Read `agents/rules/mail.md` section "Outbound rules"
- [x] T-108 Quarantine view for an unverified mail and a guessed tenant code, with no forward and no contact write (ui). Read `agents/rules/mail.md` section "Inbound rules"
- [ ] T-109 DMARC at enforcement for our domain, with a report address that is read (data). Read `agents/rules/mail.md` section "Outbound rules"
- [x] T-110 Automation result route that refuses a repeated run id and a result for a closed run, and writes one result (data). Read `agents/specs/phase-4-automations.md` section "The wiring contract"
- [ ] T-111 Mail control tests, one proof per rule in `agents/rules/mail.md`, each failing before its control and passing after (test)
  - Proved so far: inbound 2 (a missing secret fails closed, a missing header is a 401), inbound 9 (a guessed code writes no contact and no row with a business) and inbound 10 (a refusal is a counted health event, and that proof fails when the route drops its refusal log) in `tests/mail-rule-proofs.test.mjs`; the forward send and its failure record (`tests/mail-forward.test.mjs`); an unverified row on the quarantine list (`tests/mail-quarantine-unverified.test.mjs`); the three inbound day limits holding a kept message (`tests/mail-inbound-limits.test.mjs`); inbound 3's size cap and inbound 7's plain-text body in `tests/mail-inbound.test.mjs` and `tests/mail-render-text.test.mjs`.
  - Open: a proof for inbound 1 (no raw SMTP door) and the handler time limit, and for outbound rules 1 to 10, which have behaviour tests but no failing-first case each.
- [x] T-112 The last item in the business switcher, "Add a business", its two field dialog, the limit state and its copy, hidden for a staff member and hidden when the person has one business (ui). Read `agents/specs/businesses.md` sections 1, 2 and 6. Done 15 Dec 2026 with the owner request's later change: the two fields are business name and address name, and an owner with one business also sees the press.
- [x] T-113 The add-a-business action, one business with the adding person as its owner, the parent's plan, active at once, opened in its own setup, with the owner-only check on the server (data). Read `agents/specs/businesses.md` sections 2 and 3. Done 15 Dec 2026 via `create_business`, opened on the Dashboard ready to use per the owner request.
- [x] T-114 The business limit and the two price keys in `public.system_settings`, the limit read at the add, and the limit and slot copy with its three numbers (data). Read `agents/specs/businesses.md` section 3. Done 15 Dec 2026; `tests/businesses-add.test.mjs` proves a price change changes the refusal and the slot row.
- [ ] T-115 The rename field and button in Settings, and the one write the switcher, the sidebar, the sender name and the setup copy read (ui). Read `agents/specs/businesses.md` section 4
- [ ] T-116 Leave a business, the last-owner refusal, and the delete request path with no delete button (data). Read `agents/specs/businesses.md` section 5
- [ ] T-117 A business with no active owner stops sending and keeps its records readable, and is flagged to us in the admin face (data). Read `agents/specs/businesses.md` rule B23
- [ ] T-118 Business tests, one per rule in `agents/specs/businesses.md` section 7: switcher isolation, the membership-only list, the limit and the slot price, owner-only, the defaults, rename, leave, the slot purchase, the removal credit, the billing sum and the monthly invoice (test)
- [x] T-119 Slot purchase, one press above the plan's number, the $25 once from the price key, no approval and no waiting state, no card form at the press, and a repeated press buys no second slot (data). Read `agents/specs/businesses.md` section 3. Done 15 Dec 2026 as the slot record only (`business_slots`, price and monthly from settings, request key, no payment); invoice lines stay T-126.
- [ ] T-120 The monthly charge start, $15 from the price key, on the day a business is created and on the day a business goes back into a slot the client already owns (data). Read `agents/specs/businesses.md` rule B14
- [ ] T-121 The mid-month removal credit, the unused days credited to the next bill and never to the card, with the amount shown before the confirm (data). Read `agents/specs/businesses.md` rule B25
- [ ] T-122 The pause charge and its copy, so a paused business keeps its slot, keeps the $15 and says why on the confirm (data). Read `agents/specs/businesses.md` rules B26 and the Pausing block in section 6
- [ ] T-123 The 30 day keep after a removal, with the business read-only, the delete on day 31 and the copy that says so (data). Read `agents/specs/businesses.md` rule B27
- [ ] T-124 The free restore inside 30 days, which starts the $15 again on that day and brings back the data and the setup (data). Read `agents/specs/businesses.md` rule B27
- [ ] T-125 The invoice line model, one invoice a month with the plan lines, the slot lines, the slot purchase line and the credit line, in the order B29 fixes, and no charge before the thing it pays for (data). Read `agents/specs/businesses.md` rule B29
- [ ] T-126 The slot purchase that writes its $25 line on the invoice and takes no card, so the business can be added in the same minute (data). Read `agents/specs/businesses.md` rules B12 and B29
- [ ] T-127 The removal credit line, the unused days worked out by day count and written on the same invoice with no card refund (data). Read `agents/specs/businesses.md` rule B25
- [ ] T-128 Move the help articles into `lib/guides-content.ts` and render them in the Help centre at `/support/guides`, delete `/help` and `features/help/content.ts` with no redirect, and keep the rail Help link on `/support/guides` (ui). Read `agents/specs/businesses.md` rule B30
- [ ] T-129 The admin help tree at `/admin/help`, its own articles, and no article shared with the client tree (ui). Read `agents/specs/businesses.md` rule B32
- [ ] T-131 Publish the support runbook in the admin help tree at `/admin/help`, one article per call, with the refusal script and the escalation steps, and nothing from a real call (ui). Read `agents/specs/support-runbook.md`
- [ ] T-132 The admin panel facts for a support call limited to the seven in rule SR1, with a test that no name, phone, email, message or record is read (data). Read `agents/specs/support-runbook.md` rule SR1 and SR2
- [x] T-084 Trust fix, a failed part of a page shows its own error with Try again and the rest of the page stays, a page-level error says "This page did not load." with a six character reference and a Support link, and no client error claims a notification or an automation (ui)
- [x] T-088 SEC-101 Set HttpOnly, Secure and a short maxAge on the session cookie, and keep token refresh on the server (security-fix)
- [x] T-089 SEC-102 Add a durable per-address limit for GET /booking/* and a short shared cache header; the CDN cache and WAF rule stay hosting settings (security-fix)
- [x] T-090 SEC-103 Stop the sign-in lockout from being a way to lock a named user out: lock on the email and address pair, or replace the hard lock with delay plus CAPTCHA (security-fix)
- [x] T-067 SEC-104 Make a missing Turnstile key pair fail closed, report it once per process, and refuse the sign-in (security-fix)
- [x] T-068 SEC-105 Answer an anonymous admin health request with a 403 refusal and write no health row (security-fix)
- [x] T-027 SEC-003 Answer every unknown tenant on the telephony webhook with the same 401 body as a failed signature (security-fix)
- [x] T-028 SEC-004 Bind the session revoke to the member it belongs to (security-fix)
- [x] T-029 SEC-005 Check the n8n write-back contact belongs to the tenant in the request (security-fix)
- [x] T-030 SEC-006 Take the ticket search out of the PostgREST or() filter (security-fix)
- [x] T-031 SEC-007 Remove 'unsafe-inline' for scripts and issue a per-request CSP nonce (security-fix)
- [x] T-032 SEC-008 Move the client ticket status change into one function and revoke table update (security-fix)
- [ ] T-130 Remove the empty `guides` table and its readers, when nothing else reads it: drop `guides` and delete `lib/db/guides.ts` and the guide links in the Support page and the new ticket form. The articles live in `lib/guides-content.ts`. This task stays OPEN: `app/(client)/support/actions.ts` still imports `lib/db/guides`, and `guide_votes` and `guide_views` still record reads and votes, so the table cannot go until those are moved. `guide_votes` and `guide_views` stay (help)
- [ ] T-133 Remove the empty guide tables and the old guide code: after the Help centre has run on `/support/guides` without the tables, drop `guides`, `guide_votes` and `guide_views`, then delete `lib/guides.ts`, `lib/db/guides.ts`, `components/client/guides/` and `components/shared/GuideMarkdown.tsx`, and remove the guide links from the Support page and the New ticket form. The articles now live in `lib/guides-content.ts` (help)
- [ ] T-134 Remove every health trade from the business kind list and from Setup: when `lib/niches.ts` lands it holds no clinic, dentist, doctor, therapy, laboratory, pharmacy or hospital entry, and the Add a business dialog and onboarding offer none (ui). Read `agents/specs/prohibited-data.md` rule PD10, PD16 and PD22
- [ ] T-135 Remove every clinic, dentist, therapy and medical template from the onboarding defaults, the module defaults and the seed, and give each example a normal trade (data). Read `agents/specs/prohibited-data.md` rule PD17
- [ ] T-136 Make the demo tenant, `/preview/[slug]` and `/client-preview/[slug]` show a made up customer of a normal business, with no clinic and no patient (data). Read `agents/specs/prohibited-data.md` rule PD18
- [ ] T-137 Keep health words out of the marketing copy: no landing page, signup, login, page title, meta description, email or social post names health, patient records, HIPAA or a clinic as something we do (ui). Read `agents/specs/prohibited-data.md` rule PD19
- [ ] T-138 Put the three public texts live word for word: a Terms of Use page with the health clause, an Acceptable Use page with the health clause, and a required tick at signup with the sentence, where the form cannot submit without it (ui). Read `agents/specs/prohibited-data.md` rule PD11, PD12 and PD13
- [ ] T-139 Take health out of the help: no client article and no admin help article shows a clinic, a patient or a health example, and no article explains a health setup (help). Read `agents/specs/prohibited-data.md` rule PD20
- [ ] T-140 Add one call to the support runbook for a clinic that rings to sign up, with the refusal words and the line that points at the takedown (spec). Read `agents/specs/prohibited-data.md` rule PD30, PD35 and PD36
- [ ] T-141 Write the privacy policy page, covering what we hold, the basics in PD32, the Philippine Data Privacy Act, and how a person asks a question (ui). Read `agents/specs/prohibited-data.md` rule PD32 and PD33
- [ ] T-142 Name the privacy person: one name, one contact address, in the privacy policy and in the footer, and the owner chooses the name (spec). Read `agents/specs/prohibited-data.md` rule PD32 and PD33
- [x] T-143 Add the health word check, `npm run check:prohibited`, which fails when a health trade, a clinic template, a demo patient or a health word in the marketing copy or the help returns (spec). Read `agents/specs/prohibited-data.md` section 9 item 2 and rule PD16 to PD21. Done: `scripts/check-prohibited.mjs` and the `check:prohibited` script. Exit 1 on a health word and on a BAA promise, exit 0 on the clean tree
- [x] T-146 A client's own sending domain, the three DNS records, the per-record result and the one-press check (data). Read `agents/rules/mail.md` outbound rule 10
- [ ] T-144 Add the help page screenshots and the step player: capture the frame at 1440, 390 and 320, and add a player that walks the steps of an article with Next and Back inside the article column (ui). Read `agents/rules/help-page.md` and `agents/specs/businesses.md` B30. One proof article, `leads/win-a-lead`, has its 1440 and 390 sets and the player; the 320 set waits
- [x] T-145 Build the lead state actions the help promises: Mark won with its confirm dialog, Mark lost with the six reasons, Set later with a revisit date, and Edit, from the lead page and the Pipeline card menu. The help for Leads says these are not in the app yet until this runs (ui). Read `agents/specs/leads-companies.md` steps 4 to 6 and `agents/rules/help-page.md`
- [x] T-147 Build the Companies page, the company page with its Edit, and Add person on Contacts, and put Companies in the client nav (ui). Read `agents/specs/leads-companies.md` steps 7 and 8
- [ ] T-152 Capture the `setup/set-your-time-zone` pictures at 1440 and 390 and give the article its step player (help). It waits for an onboarding account that has not submitted and can open the code from its email. Read `agents/rules/help-page.md`
- [x] T-148 Build the client test message screen at `/settings/test-message`, link it from Settings and setup step 3, and give steps 1 and 3 their press (ui). The provider list, the key field, replace and remove stay open under T-085
- [x] T-155 Keep a deal that leaves the board: archive the row with the person, reason, actor and time, and let a manager read it back at `/pipeline/archive` (data). D-389
- [ ] T-156 Browser check of `/pipeline/archive` by a person: a Member who types the address gets 404, and an Owner sees a won deal with the right actor and time (qa). Read `agents/specs/deal-archive.md` DA15 and DA16
- [x] T-153 Give the staff screens their own help: `/admin/help` and its article pages in `HelpFrame`, `lib/admin-guides-content.ts` kept apart from the client file, a `HelpPanel` that takes its tree, search scope and topic links, one Help link in `AdminShell`, and `check:help` covering the admin articles with their own stale-line guard (help). Ten articles; staff accounts and roles have no screen, so no article for them. Read `agents/specs/admin-help.md`
- [ ] T-157 Build `/settings/users` for the Owner: the route, its server gate on `can(role, "settings.write")`, the six columns, the search, paging at 50, the failure card and the Owner read of the people scoped by the session's tenant (ui). Read `agents/specs/users-and-roles.md` UR1 to UR17. Done when a Member who types the address gets 404 and an Owner sees the list on dev, checked in Edge at 390 and 1440
- [ ] T-158 Build the invite: the modal, the one writer for `tenant_invites`, the one send path `sendLoginInvite`, the duplicate and open-invite refusals, the 7 day link, the waiting line with Send again and Cancel, and the two toasts (data). Read UR18 to UR28. Done when a dev invite writes one row and sends one mail, a second press to the same address writes nothing, and a cancel kills the link; checked by `tests/users-invite.test.mjs` with a real second press
- [ ] T-159 Build the role change: Make Owner with its confirm, the two-write order, the next-request effect and the audit row `team.role_changed` (data). Read UR29 to UR35. Done when a promotion on a two-person dev business gives the new Owner the screen on the next request, gives the old Owner a 404 on the next request, and writes one audit row that names both
- [ ] T-160 Build removal and the last Owner rule: the typed-name confirm, the login deleted only on the person's last business, the failure copy, and the three off presses with their reason under the row (data). Read UR36 to UR47. Done when a removed person gets the chooser or the sign-in page, every contact and note of theirs still reads, the audit log keeps their rows, and each of the three refusals is proven with a fixed button name
- [ ] T-161 Build the Member side: no Users link, no people count, no other person's email, and the one own-role line in the account area (ui). Read UR3, UR4 and UR48 to UR50. Done when a Member's Settings shows no Users link, the role line reads correctly, and a test proves the read carries the session's `tenant_id`
- [ ] T-162 Add the plan seat count in one place and build the empty state of one person, the limit line and the off press (ui). Read UR51 to UR55. Done when a business of one shows the empty line, a full plan turns Invite off with the limit line, and a failed count read also turns it off
- [ ] T-163 Write the client help article for the Users screen and run the browser check of section 10 (help). Read `agents/specs/users-and-roles.md` section 10 and `agents/rules/help-page.md`. Done when `check:help` reads the new article and all seven proofs pass
- [ ] T-164 Build the invoice line store: one `invoice_lines` table with the date it happened, the reason, an amount in whole cents, the currency, the source kind and source id, the words, `correction_of` and a request key, with update and delete refused to every app role and the tenant filter on the read (data). Read `agents/specs/billing-invoices.md` BI1 to BI6, BI21 and BI30 to BI34. Done when a test inserts a line, is refused an update and a delete, and one business reads no line of another
- [ ] T-165 Build the one writer: one database function that writes a line under the business lock and one request key, answers the first result on a second press, and refuses a second slot with **You already have a slot open. Nothing was charged.** (data). Read BI26 to BI29. Done when two presses in the same instant leave one line and one slot, checked by a test that calls the function twice with one key
- [ ] T-166 Build the correction line and the credit carry: a new line that names the old one with the opposite amount, the old line still reading its own amount, the bill total as the sum of its lines, and a credit used on the next bill with a charge to cover it (data). Read BI10 to BI14 and BI22 to BI25. Done when a correction leaves both lines on the page and the total equals their sum, and a $9.00 credit covers a $7.00 bill and leaves $2.00
- [ ] T-167 Build `/settings/billing` for the Owner: one month at a time, every line with its date, words and amount, the credit sign, **No bill for this month**, **Nothing to pay this month**, the three status words, the failure card, and the 404 for a Member (ui). Read BI39 to BI45. Done when an Owner reads a month of lines on dev, a Member gets 404, and the failure card shows on a forced read failure
- [ ] T-168 Trace every line both ways and name it on the bill: the source row names its line, the sent bill names its mail and its export, a line names its bill, and a line with no source reads **This line has no source.** (data). Read BI35 to BI38. Done when a slot, a bill and a mail can be followed from one to the other in a test and no line exists without a source

- email templates: done, 15 Dec 2026. Added the self-serve email template editor on the existing React 19 stack with server-rendered MJML 5.4.1, tenant-scoped email_templates table with owner-only writes, general message and new leads notice kinds, samples, logo/accent/font, merge tags, preview and signed-in-only test email with plain text and HTML. Extended outbound mail and Resend with optional HTML. Added help for email templates and Find clients, folded invoice PDF attachment wording, and removed the stale company payments label. Did not install Easy Email or use --legacy-peer-deps. Owns lib/email-templates.ts, lib/db/email-templates.ts, lib/mail/email-template-*.ts, app/(client)/settings/emails/, components/client/EmailTemplatesWorkspace.tsx, types/mjml.d.ts, supabase/migrations/20261215012000_email_templates.sql, lib/mail/outbound.ts, lib/mail/providers/resend.ts, lib/guides-content.ts, lib/errors/codes.ts, tests/email-templates*.test.mjs, tests/mail-outbound.test.mjs, tests/mail-resend.test.mjs, package.json, package-lock.json, agents/tasks.md, agents/status.md, DECISIONS.md, agents/decisions-one.txt.

- [x] T-173 Add bulk archive and remove plus row-menu actions on Leads, Contacts and Pipeline, with batched server actions, tenant-checked refusals, cached-view updates and the contact-ceiling hook (data). Read D-438. Done 15 Dec 2026; `tests/bulk-actions.test.mjs` passes 7 tests and the leads/contacts suites pass after applying `20261215014000_bulk_actions.sql` to dev. See D-443.
- [x] T-174 Add Polar as a second hosted-checkout provider with runtime payment-method switches in system settings, platform-admin controls, server-side refusal of disabled methods, signed idempotent Polar webhook and shared paid-order fulfillment (data). Read D-439. Done 15 Dec 2026; `tests/payments-polar.test.mjs` proves the disabled refusal, bad signature, replay, sandbox host guard and one-time plan application.
- [x] T-176 Add late invoice reminders: overdue state, one-press reminder mail with log, quiet rules, shared email allowance and optional automatic reminders off by default with database idempotence. Read D-441. Done 15 Dec 2026; `tests/invoice-reminders.test.mjs` proves one reminder per invoice per day, one auto row per stage, quiet refusals and off-by-default mode.

- [x] T-177 Build the admin reports page at `/admin/reports` with totals only, one range control, money, recurring revenue, plan changes, churn, where they stop, failed payments, slots and store, six-month lines, admin help and client/member refusal tests (data/ui). Read D-440. Done 15 Dec 2026; 9 focused tests pass.

- [x] T-178 Add failed-payment grace and downgrade locking: tenant grace state with 7-day drop to Starter, exact owner banner with real date and days left, recovery on later payment, duplicate-safe webhook, admin grace list, read-only businesses beyond the new limit with slot unlock, no deletion, owner seat trim, and one-line admin plan confirmation. Read D-442. Done 15 Dec 2026; `tests/payments-grace.test.mjs` (5 pass) and `tests/plan-downgrade-lock.test.mjs` (4 pass) pass.
- [x] T-179 Build the module store server side: seeded `module_products` catalog, `purchaseModule` Polar checkout action with plan and sellability refusals, paid-webhook entitlement grant through `fulfill_payment_order` with one row per account and module, `hasModule` and `readModuleEntitlements` wired into the enabled-module gate, downgrade retention, and admin module purchases list. Read D-444. Done 15 Dec 2026; `tests/module-store.test.mjs` (7 pass) and the payment/limits suites pass.

- [x] T-180 Wire plan limits into Find clients and the Contacts and Leads count panels: read the plan row and daily search ceiling on the server, slice results to the row cap, show the shared PlanLimitLine, and remove the old fixed cap constants and stale tests (data). Read D-445. Done 15 Dec 2026; `tests/found-leads.test.mjs` passes 11 tests and the migration is applied to dev.

- [x] T-181 Close the invoice plan gates and scheduler: gate `addCustomerInvoiceFiles` on `files_mb` before upload, gate invoice send and reminders on `invoice_pdf_attachment` with the plain Starter notice and link-only send, add the hourly Vercel Cron entry and bearer auth for `/api/cron/invoice-reminders`, and place the shared `PlanLimitLine` on the invoice list and in the Files section. Read D-446. Done 15 Dec 2026; `tests/invoice-plan-gates.test.mjs` passes 5 tests, the invoice suite passes 44 tests and the mail suite passes 129 tests; the Starter mail-plan migration is applied to dev.
- [x] T-182 Add admin report fee rates and subscription lifecycle history: seed Polar USD card fee settings, read fee rates at runtime with a missing rate kept as not tracked, save renewals, cancellations, revocations, failed retries and grace recovery from the Polar webhook path with replay idempotence, add `admin_subscription_history(kind, from, to)` for counts and money only, and feed store purchases from `module_entitlements`. Read D-448. Done 15 Dec 2026; `tests/subscription-history.test.mjs` passes 6 tests and the payment and limits suites pass 52 tests.

- [x] T-183 Build the deal detail story: action strip, shared newest-first timeline, linked contact and company cards, exact empty states, first 20 entries with Show more, company logo column and index migration (ui/data). Read D-457. Done 16 Dec 2026; 18 focused tests pass and typecheck fails only on the security chat receipt file.

- [x] T-187 Add the public booking link flow on the existing `/booking/[slug]` page: random token and active switch on the business, shared link card on Settings and Visits, active-service picker with saved visit price, inactive and slot-taken lines, honeypot and time-to-submit guard, tenant-scoped reads, migration applied to hosted dev, and focused tests. Read D-462. Done 16 Dec 2026; public booking test 6 pass, core-crm 30 pass, work-word-method and visit-repeat 16 pass, focused booking tests pass, typecheck/build fail only on the security chat receipt file.

- [x] T-188 Build slice 1 of the in-app automation base: `automations` and `automation_runs` tables with RLS and tenant scope, two actions (send saved template email and add note), three triggers (new lead or contact, booking created, deal won), idempotent runner with delayed processing, `automations` module and `/automations` page with form and on/off switch, and focused tests. Read D-465. Done 17 Dec 2026; `tests/automations.test.mjs` passes 5 tests and the migration is applied to hosted dev.

- [x] T-212 Catch up client help for visit reminders, private replies, the plan label, the sidebar header, and the redesigned company, deal and contact pages; fix stale wording and add the pipeline/the-deal-page article. Read D-495. Done 18 Dec 2026; check:help, check:prohibited and check:decisions pass.
