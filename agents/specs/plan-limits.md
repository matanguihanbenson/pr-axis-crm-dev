# Plan limits engine, spec

Status: approved (pricing doc approved 15 Dec 2026). Decisions: plan limits engine.

This file is the source for the approved ceilings. It covers the engine, the
seeded settings, the refusal wording, the 80% line, and what a downgrade keeps.
It does not replace `rules.md`, `AGENTS.md`, or the platform spec.

## 1. Ceilings

Every ceiling is a row in `system_settings`, read at runtime. No page or data
file holds the numbers. The plan codes stay as they were: `starter` is the free
plan, `crm_system` is Growth, `full_automate` is Agency. `starter` is now a
valid `tenants.plan` value so a business can drop to it.

| Limit key | Setting prefix | Starter | Growth | Agency | Counting unit |
| --- | --- | ---: | ---: | ---: | --- |
| `businesses` | `business_limit_` | 1 | 3 | 10 | Businesses owned by the owner; open paid slots add capacity |
| `staff_seats` | `staff_seat_limit_` | 1 | 3 | 10 | Active memberships plus open, unexpired invites |
| `contacts` | `contact_limit_` | 200 | 5,000 | 50,000 | Contacts with `deleted_at is null` |
| `invoices_month` | `invoice_month_limit_` | 5 | unlimited | unlimited | Customer invoices created this calendar month (UTC) |
| `find_searches_day` | `find_search_day_limit_` | 3 | 20 | 40 | Find clients searches taken on the requested day |
| `find_search_rows` | `find_search_row_limit_` | 10 | 50 | 50 | Rows shown by one Find clients search |
| `custom_fields` | `custom_field_limit_` | 5 | 20 | 20 | Active (`retired_at is null`) fields per record type: person, deal, company |
| `files_mb` | `file_storage_mb_limit_` | 100 MB | 500 MB | 1,024 MB (1 GB) | All `customer_invoice_files.size_bytes` for the business |
| `emails_month` | `email_month_limit_` | 300 | 2,000 | 5,000 | Outbound mail ledger rows this calendar month (UTC) |

Feature flags, also in `system_settings` (`feature_<name>_<plan>`):

| Feature | Starter | Growth | Agency |
| --- | --- | --- | --- |
| `email_branding` | no | yes | yes |
| `invoice_pdf_attachment` | no | yes | yes |
| `automations` | no | yes | yes |
| `store` (buying) | no | yes | yes |

The seed values are in `supabase/migrations/20261215015500_plan_limits.sql`.
`business_plan_limit()` now reads the Starter row too, so the existing
Add a business SQL gate uses the approved ceilings.

## 2. Engine

The engine answers three questions for a business: what is the limit, how much
is used, and may this add happen.

- `plan_limits_state(p_tenant_id, p_day)` (SQL, security definer) returns the
  current plan, every plan's limits and feature flags, and the current usage
  counts. It refuses a caller whose active business is not `p_tenant_id`.
  Service role may read any business for tests and jobs.
- `lib/limits.ts` is pure: `checkLimit(state, key, options)` gives the limit,
  used count, allowed answer, remaining count, and the refusal sentence;
  `planLimitLine(state, key, options)` gives the shared 80% or full line;
  `checkFeature(state, feature)` gives the allowed answer for a feature.
- `lib/db/limits.ts` reads the SQL state and exposes the one-line gates:
  `planLimitRefusal(supabase, tenantId, key, options)` returns `null` when the
  add may happen or one plain refusal sentence; `planFeatureRefusal(...)` does
  the same for a feature; `readPlanLimitLine(...)` returns the shared line
  model; `hasPlanFeature(...)` returns a boolean for hiding a control;
  `checkTenantLimit(...)` and `checkTenantFeature(...)` give full detail.
  A failed read or missing setting refuses; it never allows.
- `components/shared/PlanLimitLine.tsx` renders the shared line: quiet at 80%
  (`180 of 200 contacts used`) and a full line with an Upgrade button to
  `/settings/plan` at the ceiling.

Do not check a ceiling in a button or page alone. Every add calls the server
gate before writing, and a refused add writes nothing.

## 3. Where each gate is checked

Enforced in this batch:

- **Business count**: `public.create_business` and `business_add_state` in
  `20261215009500_business_add.sql`, using `business_plan_limit()` updated for
  Starter. The plan number is the best plan among the businesses the owner owns
  (`business_owned_plan()`), not the plan of the business they are standing in,
  so the same owner gets the same allowance in every business they switch to. `addBusinessAction` now builds the refusal with the plan label, the
  next plan ceiling and the slot prices.
- **Custom fields**: `addField()` in `lib/db/custom-fields.ts` calls
  `planLimitRefusal(supabase, tenantId, "custom_fields", { recordType })`
  before the insert. The settings action already shows the returned sentence.
  Reads, record values and exports are never gated.

Remaining server gates, dispatched by owner chat:

| Gate | File | Function | One line to call | Owner |
| --- | --- | --- | --- | --- |
| Staff seats | `app/(client)/settings/users/actions.ts` | `invitePersonAction` | `const refused = await planLimitRefusal(supabase, tenantId, "staff_seats"); if (refused) return { error: refused };` | ui |
| Contacts | `lib/db/contacts.ts` | `createPerson` and `createLead` (also import): before insert, call `planLimitRefusal(supabase, tenantId, "contacts", { add: count })`; return refusal as `CRM_CONTACT_SAVE_FAILED` with that plain message | deals |
| Invoice count | `lib/db/customer-invoices.ts` | `createInvoiceFromQuote` (and repeat creation in `app/(client)/invoices/actions.ts` `createInvoiceRepeatAction`) | `const refused = await planLimitRefusal(supabase, tenantId, "invoices_month"); if (refused) return { error: refused };` | companies |
| Find clients searches | `app/(client)/leads/found-actions.ts` | `searchFoundLeadsAction` | `const refused = await planLimitRefusal(supabase, tenantId, "find_searches_day", { day }); if (refused) return { status: "over_cap", message: refused };` | deals |
| Find clients rows | `app/(client)/leads/found-actions.ts` and `lib/found-leads.ts` | `searchFoundLeadsAction` / `scoreFoundPlaces` | replace constant `FOUND_LIMIT` with `const rows = await readPlanLimitState(supabase, tenantId); const rowCap = rows.ok ? effectiveLimit(rows.data, "find_search_rows") : 0;` then slice to `rowCap` when numeric; keep `FOUND_DAILY_LIMIT` out of the result | deals |
| Files total | `lib/db/customer-invoice-files.ts` | `addCustomerInvoiceFiles` | `const refused = await planLimitRefusal(admin, tenantId, "files_mb", { bytes: totalBytes }); if (refused) return { ok: false, error: refused };` | companies |
| Emails per month | `lib/mail/limits.ts` | `reserveMailSend` | `const refused = await planLimitRefusal(admin, tenantId, "emails_month"); if (refused) return { allowed: false, reason: "plan", message: refused };` (before `reserve_mail_send`) | build |
| Email branding | `lib/db/email-templates.ts` | `saveEmailTemplate` | `const refused = await planFeatureRefusal(supabase, tenantId, "email_branding"); if (refused) return { ok: false, error: refused };` | build |
| Invoice PDF attachment | `app/(client)/invoices/send.ts` | `sendInvoiceToCustomer` | `const refused = await planFeatureRefusal(admin, tenantId, "invoice_pdf_attachment"); if (refused) return { error: refused };` | companies |
| Automations | `lib/n8n/triggers.ts` | each trigger helper before `postTrigger` | `const refused = await planFeatureRefusal(admin, tenantId, "automations"); if (refused) return;` (and hide automation switches with `hasPlanFeature(...)`) | build |
| Store buying | store screen and server action when built (no file yet) | store purchase action | `const refused = await planFeatureRefusal(supabase, tenantId, "store"); if (refused) return { error: refused };` | ui |
| Shared 80%/full lines | settings, contacts, invoices, leads, email, store screens | each count panel | `const line = await readPlanLimitLine(supabase, tenantId, "<key>", options);` then `<PlanLimitLine line={line} />` | ui / deals / companies / build |

Note: `lib/found-leads.ts` and `lib/db/team.ts` also hold hard-coded daily/field
wording (`FOUND_LIMIT`, `FIELD_LIMIT`); replace those display constants with
the engine line when the owning chat wires its screen. The database-side
business gate and the `custom_fields` gate do not need those screens' edits.

## 4. Refusal wording

A count refusal is one sentence, names the count and the plan that fixes it:

- At the ceiling: `You have used all 200 contacts on Starter; upgrade to Growth for 5,000 contacts.`
- Over the ceiling after a downgrade: `You have 1,000 contacts on Starter, more than the 200 contacts included; upgrade to Growth for 5,000 contacts.`
- At the top plan: `You have used all 50,000 contacts on Agency; contact pr-axis to raise it.`
- Businesses add the slot option: `You have used all 1 business on Starter; upgrade to Growth for 3 businesses, or add a slot for $25 once and $15 a month while a business uses it.`
- Files use MB/GB: `You have used all 100 MB of files on Starter; upgrade to Growth for 500 MB of files.`
- Custom fields name the record type: `You have used all 5 fields for a person on Starter; upgrade to Growth for 20 fields for a person.`
- Row cap: `This search shows up to 10 rows per search on Starter; upgrade to Growth for 50 rows per search.`

A feature refusal names the feature and the fixing plan:

- `Email branding is not included in Starter; upgrade to Growth to use it.`
- `Invoice PDF attachment is not included in Starter; upgrade to Growth to use it.`
- `Automations is not included in Starter; upgrade to Growth to use it.`
- `Store buying is not included in Starter; upgrade to Growth to use it.`

## 5. 80% line and full line

`planLimitLine()` returns `null` below 80%, unlimited plans, and
`find_search_rows`. At 80% to under 100% it returns a quiet line:
`160 of 200 contacts used` (`tone: "quiet"`, no button). At 100% or over it
returns `tone: "full"` with the refusal sentence and an Upgrade button to
`/settings/plan` when a higher plan exists. For 100% on Agency there is no
higher plan, so the sentence calls pr-axis and no button shows. The same helper
covers every count: businesses, seats, contacts, monthly invoices, daily Find
clients searches, per-record custom fields, files, and monthly emails.

## 6. Over-limit and downgrade behaviour

Reading and exporting always work: contacts list/export, invoice list/PDF and
file download, custom field reads, and plan state reads have no limit gate.
Only adding stops (new contact/import, new invoice/repeat, new file upload,
new custom field, new search, new email sent, staff invite, business add,
branding/PDF/automation/store write).

When a business drops to Starter it keeps every contact, invoice, file, custom
field and sent email already stored. Usage can exceed the new plan ceiling;
the state reports the real count, the shared line is full, and new adds that
would go past the Starter ceiling are refused. Existing records can still be
read, edited, exported, paid, voided or deleted; no data is removed by a plan
change. The `tests/plan-limits.test.mjs` suite proves this with a Growth
business holding 205 contacts and 6 invoices after dropping to Starter.

A caller can never act on another business's counts: the SQL state function
refuses an authenticated caller whose active business differs from
`p_tenant_id`, and every gate returns the fail-closed refusal on that error.

## 7. Checks

- `bun --env-file=.env.local test --timeout 60000 tests/plan-limits.test.mjs`
- `npm run typecheck`
- `npm run build`
- `npm run check:tenant-scope`
- `npm run check:decisions`
- `npm run check:prohibited`
- `npm run check:ai-input`
- `npm run test:rls` (tables and RLS unchanged; new SQL function grants checked)
