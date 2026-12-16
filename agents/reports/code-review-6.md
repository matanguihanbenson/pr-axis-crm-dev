# Code review 6, visits, quotes, invoices and import

Read only. No app code, commit or install was made. Written 2026-12-15.
Scope: the 56 commits on `main` from `7d89a56` (the end of review 5) to `f52e2d4`, read in the
repo's current state.

The tree was not clean while I read it. Another chat had 25 tracked files modified (calendar, visit
words, `lib/guides-content.ts`, `lib/modules.ts`, and others), and the invoices slice was untracked.
For every tracked file in scope I read the committed version with `git show HEAD:<path>`, not the
working copy. I list what I skipped below. I read the invoices slice from disk because you named it
in the request, and every finding in section 2 is marked UNCOMMITTED. The held-mail screen has no
files in the tree, so I could not review it.

## What I covered

| Area | Files read | Notes |
| --- | --- | --- |
| Visits | `supabase/migrations/20261215000400_visits_page.sql`, `lib/db/visits.ts`, `app/(client)/visits/page.tsx`, `components/client/visits/*`, `lib/visits-words.ts` | Committed versions, commit `8479cf1`. |
| Invoices slice 1 | `app/(client)/invoices/*`, `components/client/invoices/*`, `lib/db/customer-invoices.ts`, `lib/invoice-words.ts`, `supabase/migrations/20261215001000_customer_invoices.sql`, `tests/customer-invoices.test.mjs` | UNCOMMITTED. All files are untracked at review time. |
| Quotes | `app/q/[token]/*`, `components/quote/*`, `lib/quote-sheet.ts`, `lib/db/quote-links.ts`, `app/(client)/quotes/*`, `components/client/quotes/*`, `lib/db/quotes.ts`, `lib/quotes-words.ts` | Committed versions, `d811c1d`, `26832f0`, `12e0160`. |
| Company page | `app/(client)/companies/[id]/page.tsx`, `components/client/company/CompanyContentBlocks.tsx`, `lib/db/company-content.ts` | Committed, `12e0160`. |
| Repeating visits | `supabase/migrations/20261215000300_repeating_visits.sql`, `lib/visit-repeat.ts`, `app/(client)/calendar/actions.ts`, `components/client/VisitDialog.tsx` | Committed, `4479738`, `8774fb6`. |
| Appointment staff | `supabase/migrations/20261215000200_appointment_staff.sql`, `lib/db/appointments.ts`, `lib/db/services.ts`, `lib/db/follow-up.ts`, calendar page and actions | Committed, `18e9583`, `8774fb6`. |
| Import fields | `lib/db/contacts-import.ts`, `lib/db/custom-fields.ts`, `lib/fields-words.ts`, `app/(client)/contacts/import/actions.ts`, `components/client/ImportPeople.tsx` | Committed, `a113d89`. |
| `f52e2d4` | `git show f52e2d4 -- app/(client)/settings/page.tsx components/shared/Modal.tsx` | Two class changes only. |
| Old findings | `lib/db/admin-contacts.ts`, `lib/db/admin-bookings.ts`, `lib/db/deleted-records.ts`, `lib/mail/forward.ts`, `lib/db/quarantine.ts`, `app/(admin)/admin/clients/actions.ts`, `components/admin/clients/admin-actions/AutomationsGroup.tsx`, `lib/admin-guides-content.ts` | Status only, in section 9. |

### What I skipped because it was uncommitted or absent

- The held-mail screen. No screen files exist in the tree. `lib/db/quarantine.ts` is unchanged from
  review 5.
- The working-tree changes to the 25 tracked files (calendar and visit words, guides, modules). I
  read their committed `HEAD` versions.
- The uncommitted invoice files were read from disk, and not treated as committed. Their findings
  need a check again after the slice commits.

## Checks on the current tree

These ran on the dirty working tree, because the read-only rule does not allow a clean worktree or
a checkout. Counts therefore include the untracked invoice files and the uncommitted invoice help
article.

| Check | Result |
| --- | --- |
| `npm run check:tenant-scope` | exit 0, 412 reads, 376 tenant filter, 13 RLS, 23 written reason, 0 findings |
| `npm run check:ai-input` | exit 0, 780 files, 0 findings, `RESULT PASS` |
| `npm run check:decisions` | exit 0, 431 entries, highest D-431, warning that 5 entries follow a higher id |
| `npm run check:help` | exit 0, 46 client articles, 10 admin articles, 141 addresses; includes the uncommitted invoice article |
| `npm run check:prohibited` | exit 0, 75 copy files, 0 findings |
| `npm run typecheck`, `npm run build`, `npm run test:rls` | not run. This chat is read only and another chat has unfinished changes in the tree. |

---

## 1. The Visits page and `public.visits_page`

Paths: `supabase/migrations/20261215000400_visits_page.sql`, `lib/db/visits.ts`,
`app/(client)/visits/page.tsx`, `components/client/visits/*`.

- **Tenant isolation under the caller's rights: holds.** The function is `security invoker`
  (`20261215000400_visits_page.sql:18`), reads only rows with `a.tenant_id = p_tenant_id`
  (`:58`), and the joins to `contacts` and `services` also name the same tenant (`:54-57`). The
  caller's RLS on `appointments`, `contacts` and `services` still applies. The function does not
  compare `p_tenant_id` with `app_current_tenant_id()` itself, so a caller who passes another
  tenant id gets zero rows, not another tenant's rows. The grant is to `authenticated` and
  `service_role` (`:132-133`); the service role bypasses RLS, as intended.
- **Summary leaves out cancelled and test rows: holds.** The `filtered` set excludes
  `deleted_at is not null` and `is_test = true` (`:59-60`). The summary counts and sums only rows
  with `status <> 'cancelled'` (`:72-73`), and counts cancelled rows apart (`:74`). The marker
  ignores cancelled rows (`:75-78`). A visit with no service contributes no money.
- **Paging: holds.** SQL refuses `p_limit` outside 1 to 100 and negative offsets (`:31-34`), the
  page uses 25 rows (`lib/visits-words.ts`, `VISITS_PAGE_SIZE`), `pageCount` is
  `ceil((count + cancelled) / 25)` (`lib/db/visits.ts:107,119`), and an out-of-range page
  redirects to the last page (`app/(client)/visits/page.tsx:80-82`).
- **URL filters: mostly holds.** `view` is `past` or `upcoming`; `staff` and `service` must be
  UUIDs (`app/(client)/visits/page.tsx:39-41`); `q` is trimmed and capped at 120 (`:42`); `page` is
  a positive integer (`:43`). All are passed to the tenant-filtered query.
- **Row link to the calendar: holds.** Each row links to
  `/calendar?week=...&day=...&edit=<id>` (`lib/visits-words.ts:54-58`). The calendar page reads
  `edit` only when it is a UUID, and loads the visit through `getVisitForEdit`, which filters by
  tenant (`app/(client)/calendar/page.tsx:185-203`, `lib/db/appointments.ts`). A UUID from another
  tenant returns null, so the form does not open.

Rough edges, no data loss:

1. **The summary money uses today's service price.** `price_cents` comes from the current
   `services` row (`:49`, `:73`), and an appointment does not keep the price it was booked at. If
   the owner changes a service price, the total on past visits changes too.
2. **An unknown staff or service UUID is kept in the URL.** Only the UUID shape is checked
   (`page.tsx:40-41`). A well-formed id that is not this business's person or service gives an
   empty list, and the Select shows no matching option. It is tenant-safe but confusing.
3. **A `q` longer than 120 characters is silently dropped** by `.catch("")` (`page.tsx:42`)
   instead of being shortened or refused.

## 2. Invoices slice 1 (UNCOMMITTED, untracked files)

Paths: `supabase/migrations/20261215001000_customer_invoices.sql`, `lib/db/customer-invoices.ts`,
`lib/invoice-words.ts`, `app/(client)/invoices/page.tsx`, `app/(client)/invoices/[id]/page.tsx`,
`app/(client)/invoices/actions.ts`, `components/client/invoices/*`,
`app/(client)/quotes/[id]/page.tsx` (working copy only).

The actual tables are `customer_invoices`, `customer_invoice_lines` and
`customer_invoice_counters`, not `invoices` and `invoice_lines`. The existing `public.invoices`
table is the platform's bill to a business, so the new names avoid that clash.

- **Making an invoice from an accepted quote: holds.** `create_invoice_from_quote`
  (`migration:105-208`) checks the caller's tenant and that `app_current_role()` is
  `client_admin` (`:126-129`), requires the quote in the same tenant and `status = 'accepted'`
  (`:143-152`), copies the lines and the note, and computes the total. It does not change the quote.
  The same quote can be invoiced more than once, as the guide article says. The page shows
  Make an invoice only when the quote is accepted, through an uncommitted change to
  `app/(client)/quotes/[id]/page.tsx:98`.
- **Numbering per business: holds.** One counter row per tenant is updated under a row lock
  (`migration:169-172`), and `(tenant_id, number)` is unique (`:30-31`). The format is `INV-0001`
  and grows past four digits. Two simultaneous presses cannot receive the same number.
- **`/invoices/<id>` states: holds.** `set_customer_invoice_state` (`migration:210-263`) checks
  tenant and role, refuses a change from `paid` or `void` to another state (`:240-242`) and refuses
  `sent` back to `draft` (`guard_state`, `:93-96`). Setting the same state again returns true, so a
  double press does nothing. The page and the action both require `settings.write`, which is owner
  only (`app/(client)/invoices/[id]/page.tsx:77`, `app/(client)/invoices/actions.ts:29-32`), and
  the page hides the buttons for a paid or void invoice
  (`components/client/invoices/InvoiceStateButtons.tsx`).
- **`/invoices` list and summary: mostly holds.** The list pages at 50 rows
  (`lib/db/customer-invoices.ts:12,106-140`), filters by a checked state, and counts rows on the
  server. The summary comes from `customer_invoice_summary`, which is security definer and scopes
  to `app_current_tenant_id()` (`migration:265-283`).

Findings:

1. **SHOULD FIX (uncommitted), a closed invoice can still be changed outside its state.** The
   state guard trigger fires only `before update of state` (`migration:101-103`). A `paid` or
   `void` invoice's `note`, `due_date`, `number`, `total_cents`, `contact_id`, `quote_id` and its
   `customer_invoice_lines` can still be changed by any UPDATE, INSERT or DELETE that does not
   touch `state`. The app's own roles get only `select` on the two tables (`:316-320`), so a normal
   browser cannot do this today, but the service role, or any later write grant, can. The guide
   article says a paid or void invoice cannot change. Fix: extend the guard trigger to refuse any
   content change when `old.state in ('paid', 'void')`, and guard line changes against a closed
   invoice.
2. **SHOULD FIX (uncommitted), a draft can read as past due.** `customer_invoice_summary` counts
   `draft` and `sent` invoices as open and past due when `due_date < p_today` (`migration:270-277`).
   A draft that was never sent therefore shows in "2 past the due day". Fix: exclude `draft` from
   the past-due count, or state in the line that drafts are included.
3. **SHOULD FIX (uncommitted before commit), policy and grants disagree.** The three tables have
   `for all to authenticated` policies (`migration:286-311`), while authenticated has only a
   `select` grant on invoices and lines (`:316-320`). It is safe today only because of the grant.
   A later grant of `insert` or `update` would open direct client writes, including to
   `total_cents`. Fix: make the authenticated policies `for select only`; writes already go through
   the two security definer functions.
4. **ROUGH EDGE (uncommitted), no menu entry.** No `invoices` route appears in `lib/modules.ts` or
   the client frame in the working tree. The only way in is the Invoices button on a quote page.
   Add the menu entry with the feature.

## 3. Quotes

Paths: `app/q/[token]/*`, `components/quote/*`, `lib/quote-sheet.ts`, `lib/db/quote-links.ts`,
`app/(client)/quotes/*`, `lib/db/quotes.ts`.

- **Print sheet on `/q/<token>`: holds.** The page and the print sheet read one `QuoteSheet` made
  by `quoteSheet` from the token view (`app/q/[token]/page.tsx`, `lib/quote-sheet.ts`). The print
  button calls `window.print()`, and `app/q/[token]/quote-print.css` hides navigation, buttons and
  `[data-print-hide]` and lays out the table for paper. A closed quote still renders its sheet and
  shows the ended or used line.
- **A closed quote cannot be sent again: holds for one request at a time.** The page passes
  `closed` and hides the Send button (`app/(client)/quotes/[id]/page.tsx:83-84,183-187`,
  `components/client/quotes/SendQuoteButton.tsx`). The action calls `sendQuoteToCustomer`, which
  checks `quoteClosed` before writing (`app/(client)/quotes/send.ts:41-49`), and the test calls the
  action directly for an ended and a used quote.
- **Make a copy: holds.** `copyQuote` reads the quote and lines with the tenant filter, then
  creates a new draft with no token, no sent day and no end date, and leaves the original alone
  (`lib/db/quotes.ts:269`). The copy button is owner-only and shown on the page and in the list.
- **Needs a nudge chip: holds.** The SQL condition (`lib/db/quotes.ts:101-107,126-127`) and the JS
  rule (`lib/quotes-words.ts` `quoteNudge`) agree: draft or sent, past the valid-until day, or sent
  more than three days ago with no answer. The chip is hidden at zero and counts only the current
  company filter. The row shows the plain reason only in the nudge view.
- **`/quotes?company=` filter: holds.** The company page links to it with the company id; the
  list uses `contacts!inner` and filters `contacts.company_id` inside the tenant filter
  (`lib/db/quotes.ts:116-147`). A foreign company id matches nothing. An invalid UUID falls back to
  the full list.

Findings:

1. **SHOULD FIX, a send can overwrite a customer's answer.** `sendQuoteToCustomer` reads the
   quote and checks `quoteClosed` (`app/(client)/quotes/send.ts:41-48`), then
   `writeQuoteLink` updates the row with only `tenant_id` and `id` in the filter, setting
   `token_used_at = null`, `status = "sent"` and `answer_source = null`
   (`lib/db/quote-links.ts:129-140`). If the customer presses Accept after the read and before the
   update, the accepted answer and the used token are cleared and the quote reopens. A double press
   of Send also writes two links and sends two mails. Also, `restoreQuoteBeforeSend` restores only
   token, status and `sent_at` (`:153-157`), not `token_used_at` or `answer_source`. Fix: add
   `.eq("status", ...)` and `.is("token_used_at", null)` (or a compare-and-set on `updated_at`)
   to the write, and refuse when the row changed. Test a send racing an answer.
2. **ROUGH EDGE, the Send button has no in-flight lock.** `SendQuoteButton` disables only on
   `pending`, which lands after a render, so a fast double click can send twice. Same class as the
   admin resend finding still open in section 9.

## 4. The company page's four blocks and the customer-since line

Paths: `app/(client)/companies/[id]/page.tsx`, `components/client/company/CompanyContentBlocks.tsx`,
`lib/db/company-content.ts`.

- **Who is here?** (`CompanyContentBlocks.tsx:66`): every person of the company, job title if a
  custom field holds one, one way to reach them, next visit day, and an Add the first person
  action when empty.
- **What is in play?** (`:111`): up to five open, unexpired quotes, newest first, with the See all
  quotes link to `/quotes?company=<id>` (`:122`).
- **What has been paid or promised?** (`:160`): open quote value and count, and accepted quote
  value and count for the current year (`lib/db/company-content.ts:552-557`), followed by
  "Payments are not tracked yet." (`:121`).
- **What happened lately?** (`:188`): the last five events from quote sent, quote answered, visit
  booked, visit served and person added (`lib/db/company-content.ts:560-615`), sorted by time.
- **A customer since** (`lib/db/company-content.ts:124-130`, shown at
  `app/(client)/companies/[id]/page.tsx:80`): uses the company row's `created_at` in the
  business time zone and prints the day and month with no year, for example "A customer since 3
  March." The help article uses the same example and the test pins it, so the format matches.
  Note that it is the date the company record was created, not the earliest person or quote.

Findings:

1. **LOW, the same people are listed twice.** The "Who is here?" card (`:66-105`) and the older
   "People" card (`:228-267`) both list every person of the company on the same page. The guide
   article describes only the four new blocks and does not mention the second list. If the summary
   plus detail is intended, keep it; otherwise remove one.
2. **LOW, a cancelled visit still counts as "Visit booked".** The `visitsBooked` query
   (`lib/db/company-content.ts:465-475`) has no status filter, so a cancelled appointment still
   produces "Visit booked for ..." in What happened lately (`:585`) until it falls out of the
   five. Add `.neq("status", "cancelled")`, as the booking count already does.
3. **LOW, the "View all N people" link can never show.** It appears only when
   `peopleTotal > people.length` (`CompanyContentBlocks.tsx:233-238`), but the people read loads
   every person with no limit (`lib/db/company-content.ts`, people query), so the two are equal.
4. **LOW, the block title says "paid" but no paid data is shown.** It shows quotes and then says
   payments are not tracked yet. The sentence is honest; the title may be read as a promise.

## 5. Repeating visits (`save_visits`, migration `20261215000300`)

- **One bad date in the middle does not leave half the visits saved.** All starts and ends are
  checked in the first loop before any insert (`migration:48-68`), the function is one PL/pgSQL
  call, and an exception rolls back every row it wrote. The app also builds a single JSON array
  and calls the function once (`app/(client)/calendar/actions.ts:188-204`).
- **Can a caller write across businesses? Not to another business's rows, but one reference is
  not checked.** The function is `security invoker` (`:20`), so RLS on `appointments` requires
  `tenant_id = app_current_tenant_id()`, and the contact check requires the contact to be in
  `p_tenant_id` (`:39-46`). The staff id is held by the composite foreign key to
  `tenant_members`; the foreign key is the guard. But `p_service_id` is inserted without a check
  (`:89`), and `appointments.service_id` is a single-column reference to `services(id)`
  (`20261214000500_services.sql:37-38`). A signed-in member calling the RPC directly can point
  their visit at another business's service id, or at a service that is no longer offered, as
  long as they know the id. Fix: add an `exists` check on `services` for `id = p_service_id and
  tenant_id = p_tenant_id`, and check `is_active` if retired services must be refused.
- **The limits hold, except one.** The count must be 1 to 26 (`migration:31-34`), the end array
  must match (`:35-38`), every end must be after its start (`:51-54`), and the same-moment rule
  is checked against existing rows (`:55-67`). But the check only looks at rows already stored,
  not at the other timestamps in the same press. A direct RPC call with the same start repeated
  in one array inserts both visits. The old uniqueness index that would have stopped a second
  live visit at that moment was dropped in `20261201000100_booking_capacity.sql:67`. Fix: keep a
  set of seen starts in the function and raise `CRM_VISIT_SLOT_TAKEN` on a repeat, as the loop
  does for a stored row.
- Note: `app/(client)/calendar/actions.ts` still catches the removed
  `appointments_tenant_slot_unique` error name; that branch is dead code.

## 6. Appointment staff (`20261215000200_appointment_staff`)

- **Who may set Served by.** Any signed-in member of the business, owner or staff, can set it.
  `saveVisitAction` checks only `getClientSession` (`app/(client)/calendar/actions.ts:79-84`), and
  the RPC `save_visits` is granted to `authenticated` (`migration:105-106`). The database holds
  the id to the business: the composite foreign key
  `appointments_staff_member_fkey` (`20261215000200_appointment_staff.sql:18-22`) requires
  `(staff_user_id, tenant_id)` in `tenant_members`, and the trigger refuses a person who is not an
  active, non-suspended member of this business (`:63-74`). The picker comes from
  `follow_up_assignees`, which is scoped to `app_current_tenant_id()` and excludes suspended
  people (`supabase/migrations/20261209000700_opportunity_follow_up.sql:12-22`).
- **Can a staff name show for the wrong business? Not through a staff id, but yes through a
  direct update.** When `staff_user_id` changes to a non-null member, the trigger overwrites
  `staff_name` from the profile, so an id from another business is refused. But when
  `staff_user_id` is unchanged, the trigger does
  `new.staff_name := coalesce(new.staff_name, old.staff_name)` (`:47-54`), which accepts a name
  the caller supplies. When the id is null, the trigger returns `new` without clearing or
  overwriting the caller's `staff_name` (`:50-52`, `:57-60`). The appointments RLS policy allows a
  signed-in member to update their own tenant's appointment directly
  (`supabase/migrations/20261127000000_initial_schema.sql:664-667`). So a member can set
  `staff_name` to any text on a visit whose staff id is unchanged or null, including a staff name
  from another business. The migration comment that the name is "never from the caller" (`:30`)
  is false for that path. Fix: ignore caller-supplied `staff_name` on update (use the old name
  when the id is unchanged; clear or keep it only through the app's explicit clear path), or
  revoke column updates on `staff_name` and write it through a function.

## 7. Custom-field import (`resolveImportFields`, `guessFieldType`)

- **Can an imported sheet create a field that holds health or identity data? Yes.** The label is
  any text up to 60 characters (`lib/fields-words.ts:52-53`, `cleanLabel`), the type is one of the
  six fixed types (`text`, `number`, `money`, `date`, `yesno`, `choice`; `:22-29`), and there is no
  label or content check in `resolveImportFields` (`lib/db/contacts-import.ts:223-230`, new column
  path `:294-302`) or in `addField` (`lib/db/custom-fields.ts:140-180`). A column named
  "Diagnosis", "Health notes", "SSN" or "Passport" becomes a new field and every cell is stored
  (`checkValue` default stores text up to 2000 characters, `lib/fields-words.ts:187`). The
  custom-fields migration itself says "No health or identity data belongs in a custom field. That
  is copy, not a database rule" (`20261214001000_custom_fields.sql:11-12`). The prohibited-data
  spec PD7 names "a field" and "an import" as places the app must not hold this data, while PD42
  accepts that a person can type it into a note. The import makes field creation from any column
  header one press. Fix: refuse or warn on health and identity labels in both the settings field
  form and the import path, and record the decision; this needs the owner because the spec calls
  it copy only.
- **Can it write a field belonging to another business? No.** Field definitions come from
  `listFieldDefs(supabase, tenantId, "person")` (`lib/db/custom-fields.ts:47-63`,
  `contacts-import.ts:399-401`), so an unknown or foreign `fieldId` is refused
  (`contacts-import.ts:214-219`). `custom_field_values` has a composite foreign key
  `(field_id, tenant_id)` to the definitions table and tenant RLS
  (`20261214001000_custom_fields.sql:48-53,75-78`). Both the plan and the save are rebuilt on the
  server from the submitted choices (`app/(client)/contacts/import/actions.ts`), so a forged
  client choice cannot reach another tenant's field.
- **What happens to a bad cell.** `firstBadValue` (`contacts-import.ts:158-166`) checks the whole
  column for the chosen type; one bad cell refuses that column as a whole. The person rows still
  import, and the summary names the column and the value (`importSentence`, `:421-452`). Two
  details: the check runs over every row in the file, including rows that will be skipped as
  duplicates or missing names, so one bad cell in a skipped row refuses the column for everyone;
  and a column that is refused still counts in `needed` (`:283`), so the room sentence can say
  you need more fields than you really will add.
- **`guessFieldType`** (`lib/fields-words.ts:79-94`) is a first-20-rows guess among money,
  number, date, yes/no, choice and text. It is advisory: the user picks the type in the import
  screen, and the server re-checks the chosen type before any write. It does not by itself create
  a bad field, but it will guess "choice" or "text" for health or identity columns and let them
  through, which is the finding above.

## 8. The two fixes in `f52e2d4`

`git show f52e2d4` touches only two source files besides the screen-pass report and its images:

- `components/shared/Modal.tsx:73`: the Close button changes from `size-8` to
  `size-11 ... sm:size-8`, a 44 px tap target on phones and 32 px on larger screens.
- `app/(client)/settings/page.tsx:99`: the section links change from `inline-block py-2` to
  `inline-flex min-h-11 items-center py-2 ... sm:min-h-0`.

No logic, text, data, or route changed. Confirmed.

## 9. Old findings from review 5

| # | Finding | Status |
| --- | --- | --- |
| 1 | Staff reads of tenant records | **Partly fixed, still open.** Export is gone; Bookings and Deleted records now count only (`lib/db/admin-bookings.ts`, `lib/db/deleted-records.ts`). But five paths still read full contact or message rows and return masked values, or read and use them on the server: `lib/db/admin-contacts.ts:63-91` (search), `:105-138` (delete by identity), `:147-192` (merge, which also returns the full `created_at` at `:187`), `:221` (import match), and `app/(admin)/admin/clients/actions.ts:2254-2266` (resend reads body, name, phone, email). The resend also writes the full contact name into the audit detail at `actions.ts:2366`. D-312 says the staff face never reads contacts, messages or bookings, and its rejected alternative explicitly says masked client content is still client content (`DECISIONS.md:3906-3907`). No new decision amended D-312. `agents/reports/staff-data-policy.md` says no amendment is needed; that contradicts the decision text. Needs the owner. |
| 2 | Held, quarantined and unverified mail has no screen | **Still open.** `lib/db/quarantine.ts:97` still lists only `quarantined`, `refused` and `unverified`; the route still stores `held` (`app/api/mail/inbound/route.ts:377-395`). No screen exists in HEAD. The chat that is building it has not committed or left files in this tree, so I skipped it. |
| 3 | Resend can send the same text twice | **Still open.** The Resend button is disabled only by `!selected` (`components/admin/clients/admin-actions/AutomationsGroup.tsx:205`), `run` has no lock (`:84`), and the action re-reads the original row and never marks it resent (`actions.ts:2240-2373`). A second press sends again. |
| 4 | Forward destination not checked, no `Auto-Submitted` stamp | **Still open.** `lib/mail/forward.ts:20-38` still accepts any destination and adds no stamp. The inbound route checks `autoSubmitted` (`app/api/mail/inbound/route.ts:323`), so the stamp would stop a loop, but the forward does not send one. |
| 5 | Postgres text in staff toasts | **Still open.** For example `app/(admin)/admin/clients/actions.ts:147,194,257,683` interpolate `error.message` into the toast text. |
| 6 | Staff help conflicted with the rule | **Fixed.** `lib/admin-guides-content.ts:168` now says the Bookings tab shows counts with no customer or title, and `:315` says deleted records are counts only. |
| 7 | A bad tenant id shows the client failure card on a staff page | **Fixed.** `app/(admin)/admin/clients/[tenantId]/page.tsx:68-95` now renders the staff error card with a Back to Clients action. |

## 10. Ranked by what a person loses

### MUST FIX

1. **The staff masked reads still break D-312 (old finding 1, still open).** The code now reads
   less than review 5, but it still reads tenant contacts and messages on the server and prints
   masked names, emails, phones, and the full company created date; the resend writes the full
   contact name into the audit detail. D-312 rejected masked content in so many words. Loss: the
   same trust breach as review 5, in a rule the product says it keeps.
2. **`save_visits` trusts `p_service_id` and misses a repeat inside one press (section 5).** A
   member calling the RPC directly can point a visit at another business's service, and can save
   two live visits for one person at the same moment. Loss: a cross-business reference and a
   double booking, against the limit the migration says it holds.
3. **A paid or void invoice's content can still change (section 2, UNCOMMITTED).** Only the
   state column is guarded. Loss: the invoice record and totals can be altered after closing.
   Fix this before the slice commits.

### SHOULD FIX

4. **A quote send can overwrite a customer's answer (section 3).** `writeQuoteLink` has no
   status or used-token guard, and the failure restore misses two columns. Loss: an accepted
   quote reopens and the answer is lost.
5. **The staff name can come from the caller (section 6).** The trigger accepts a supplied
   `staff_name` when the staff id is unchanged or null. Loss: a visit can show a name that is not
   the member who serves it, including a name from another business.
6. **Import can create health or identity fields (section 7).** No label or content block exists
   on the new-field path. Loss: prohibited data stored in a custom field through an ordinary
   import, against PD7.
7. **Held mail still has no screen (old finding 2).** Loss: a real business mail is stored with
   no way to read or close it.
8. **Resend double send and the forward guard (old findings 3 and 4).** Loss: a duplicate message
   to a customer and a possible quarantine loop.

### ROUGH EDGE

9. Invoice summary counts drafts as past due; no invoice menu entry (UNCOMMITTED,
   section 2).
10. The company page lists people twice and counts a cancelled visit as booked (section 4).
11. Visits filters keep an unknown UUID; the summary uses the current service price (section 1).
12. The Send quote button has no in-flight lock (section 3).
13. Postgres text still reaches staff toasts (old finding 5).

## What the other chats should take first

1. **The security and owner chat: D-312.** Decide whether the five masked staff paths stay and
   amend D-312, or remove them. Until the owner decides, the build chat should not add more
   masked reads. The staff-data-policy report needs to be aligned with D-312: it says no
   amendment is needed, which the decision text does not support.
2. **The build chat: `save_visits` and the staff-name trigger.** Check the service belongs to the
   business, reject a repeated start inside one press, and stop the trigger accepting a caller's
   `staff_name`. These are short fixes to two migrations and their tests.
3. **The quotes owner: add the status and used-token guard to `writeQuoteLink`** and restore
   `token_used_at` and `answer_source` on a failed send.
4. **The invoices chat: before committing, guard closed invoice content, make the authenticated
   policies select-only, fix the draft past-due count, add the menu entry, and commit the help
   article with the code.**
5. **The held-mail chat: finish the screen and add `held` to the quarantine reader; then fix the
   resend in-flight guard and the forward destination and stamp.**

## Anything that needs the owner

- D-312 and the masked staff reads (section 9, item 1). The owner must either approve the mask
  exception in a new decision entry or have the masked paths removed.
- The prohibited-data rule for imported custom fields (section 7). PD7 names fields and imports,
  while the custom-fields migration says the rule is copy only. The owner should decide whether
  the app refuses health and identity labels or only warns.
- Whether a draft invoice should count as past due (section 2), and whether the company page
  should keep both people lists (section 4).

## Help coverage

I checked `lib/guides-content.ts` and `lib/admin-guides-content.ts` at `HEAD` and ran
`npm run check:help`. I did not read the `guides` table.

- **MEDIUM, new surface with no article: Served by.** The Add visit form has a **Served by**
  field with a **Nobody yet** choice (`components/client/VisitDialog.tsx`), and the Visits page
  has a Served by column and filter. The committed calendar article
  (`lib/guides-content.ts:2159-2165`) covers Visits and Repeats but never names Served by, the
  person who serves a visit, or what happens when that person is removed. Fix: add a step to the
  calendar article that names **Served by** and **Nobody yet**.
- **MEDIUM, new surface with no article: importing into your own fields.** Commit `a113d89`
  added new, existing and skipped columns with field types, a 20-field limit and a refused
  column. The committed help has no article for it; `contacts-companies/how-a-person-gets-on-the-list`
  only names **Import people**, and `leads/import-leads-from-a-file` still says "You cannot import
  a file into the app yet" (`lib/guides-content.ts:905-906`), which is false now that the client
  can import. Fix: write or extend an Import people article for the field columns, and correct or
  retire the stale lead import article.
- **MEDIUM, new surface with no committed article: Invoices.** The guide article
  `calendar-reviews/invoices` exists only in the working tree (`git diff -- lib/guides-content.ts`,
  untracked with the slice). `check:help` saw it on the dirty tree, but the committed tree has no
  invoice help. Fix: commit the article with the invoice code. Its wording matches the code for
  the 14-day due date, the numbering example and the states, except that it says a paid or void
  invoice cannot change, which needs the guard in section 2 finding 1 to be true at the row level.
- **MEDIUM, old gap still open: admin help has no article for the Data group or Resend.** The
  admin tree has 10 articles (`lib/admin-guides-content.ts`), and none covers Import contacts,
  Merge duplicate contacts, Delete a customer's data or Resend a failed message. Line 334 mentions
  the Data panel only in passing. Fix: add one article for the Data actions and one line or
  article for Resend, or remove those actions from the staff face.
- **Covered and matching:** Visits and Repeats (`lib/guides-content.ts:2159-2165`), quote print,
  copy, nudge and company filter (`:2411-2420`), the four company blocks and the customer-since
  line (`:1426-1449`), and the updated admin counts text (`lib/admin-guides-content.ts:168,315`).
  The committed money and limit words match the code I read. No renamed label in the committed
  window left an old name in the committed help that I found.
