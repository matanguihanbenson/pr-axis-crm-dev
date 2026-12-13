# Code review 1, the leads work and the error-handling fix

Agent: code review (report only). Date: 11 Dec 2026.
Standard: `rules.md`, `AGENTS.md`, `DECISIONS.md` (D-339 to D-360), `agents/specs/leads-companies.md`,
`agents/specs/ui-consistency.md`, `agents/rules/ui.md`.
Changed: no app code. The only edit is `scripts/check-decisions.mjs`, described in its own section.

## Scope, and one correction to the brief

The brief said no commits were made. That is not what the repo shows. The leads files are tracked and
their last change is commit `e0fe76e`, so this review read the working tree, which is what the brief
asked for anyway. The uncommitted changes are a different set: a partly applied removal of
`contacts.stage` and `contacts.source` across the contacts screens, the n8n trigger payload, the
dashboard, the merge dialog and the error catalog.

That working tree changed while I read it. At 12:00 the tree compiled and the Stage/Source removal
had not touched `app/(client)/contacts/actions.ts`; by 12:40 it did not compile, and by 13:10 it
compiled again. Two of my checks were affected, and both are named below. Every finding cites the
state I read. The main chat must re-run the checks after its current edits land.

I proved the schema state directly with a read-only service-role probe against dev:
`opportunities.archived_at` returns `42703 column does not exist`, `contacts.stage` returns `42703`,
`contacts.lifecycle` and `opportunities.next_action` exist. That matters for CR-01.

## Summary

- Files read: the two migrations, `lib/leads.ts`, `lib/db/leads.ts`, `lib/db/contacts.ts`,
  `lib/db/booking.ts`, the telephony route, the two lead pages and their actions, the contacts page
  and actions, `lib/db/pipeline.ts`, `lib/db/opportunities.ts`, `lib/db/follow-up.ts`,
  `lib/db/admin-contacts.ts`, `lib/modules.ts`, `lib/errors/*`, `lib/db/result.ts`,
  `components/client/LeadFilters.tsx`, `components/client/LeadNoteCard.tsx`,
  `components/shared/DataTable.tsx`, `components/shared/PageError.tsx`,
  `components/shared/LiveSearchField.tsx`, the six tests, and `scripts/check-decisions.mjs`.
- 21 findings: 1 critical, 4 high, 9 medium, 7 low.
- The one writer holds on all four intake paths the brief names. It does not hold for the admin
  import, which writes a person row directly (HI-01).
- Tenant isolation holds on every new function and table. `anon` is revoked from all six new
  functions, `lead_sources` is RLS-guarded in both directions, and the service-role branch is the only
  way an unauthenticated caller can name a tenant. The isolation test and my read agree.
- The error-handling fix is sound: two codes with one job each, no client text that promises a
  notification or an automation, and a reference only when a health row was written. The lead detail
  page is the one screen that still does not use the shared failure parts (HI-02).

## Findings, worst first

| ID | Sev | File and line | What is wrong | Smallest correct fix |
| --- | --- | --- | --- | --- |
| CR-01 | critical | `lib/db/opportunities.ts:35` (also 97, 246, 265); `lib/db/follow-up.ts:57` | The leads migration dropped `opportunities.archived_at`, but these readers still filter and write it. The live probe confirms the column is gone, so `listOpportunityCards` and the follow-up list return a database error. `/pipeline` shows the page error for every tenant today. | Remove every `archived_at` read and write on `opportunities` now (filters, `setOpportunityArchived`, the follow-up list), or re-add the column until T-062 lands. |
| HI-01 | high | `lib/db/admin-contacts.ts:270` | The admin contact import inserts `contacts` rows directly with `source: "import"`. It skips the duplicate check, the lifecycle rule and the first card, so an imported person is a `lead` with no card, no stage and no next step. `rules.md` section 3 and the spec's rule 4 both say one writer. | Route every import row through `createLead` (`create_lead`), or give the RPC a set-based import entry point. T-065 owns this; it must not stay open after the Leads page ships. |
| HI-02 | high | `app/(client)/leads/[id]/page.tsx:70`, `:90` | A failed session or a failed read replaces the whole page with `ErrorBox`, which for `CRM_DATA_FAILED` reads "That did not go through. Try again." A page load is not an action, and the box has no reference, no Try again and no Support link. D-360 and T-084 require the shared parts. | Line 70 uses the same `PageError` branch as `/contacts`; line 90 keeps the loaded cards and shows `PanelError` for the failed panel. |
| HI-03 | high | `app/(client)/leads/page.tsx` page load; `supabase/migrations/20261210000600_leads_companies.sql:610` | `pick_up_later_leads` exists, but nothing calls it. No page calls it and no test calls it. A Later lead therefore never returns to Open, which is the promise in step 6 and the only thing that makes "Set later" different from Lost. | Call the RPC once on the Leads and Pipeline page load (T-051), and add the pickup case to a rule test. |
| HI-04 | high | `lib/modules.ts:82` (core_crm routes); `app/(client)/leads/page.tsx`; `app/(client)/leads/actions.ts:33` | `/leads` is not a route in any module and has no feature. Neither page calls `requireFeatureEnabled`, so the route is never gated, never appears in `buildNav`, and `routeIsDisabled` cannot hide it. Spec 2.1 says the route is behind the `leads` feature. `module: "leads"` on the health call names a module that does not exist. | Add the `leads` route and feature to the registry (T-054), call `requireFeatureEnabled` in both pages, and let the health module name come from the registry id. |
| ME-01 | med | `supabase/migrations/20261210000600_leads_companies.sql:519` | `close_lead` refuses a lost lead with no reason but accepts any text as the reason. The spec names six reasons. A caller, or a future dialog bug, can store "Pricee" and the Lost tab shows it. | Check `v_reason` against the six values before the update. Keep the Other note in `detail`, not in `reason`. |
| ME-02 | med | `supabase/migrations/20261210000600_leads_companies.sql:474`, `:542` | `win_lead` and `close_lead` write their audit row with `null` actor and `null` role. The row says what and when, not who. `rules.md` section 5 says the row names who did it. The test only asserts one row exists, so it cannot catch this. | Pass `auth.uid()` and `app_current_role()` from the function. Extend the test to assert `actor_id`. |
| ME-03 | med | `supabase/migrations/20261210000700_create_lead.sql:148`; `20261210000600_leads_companies.sql:589`; `lib/errors/codes.ts` | A missing default pipeline raises `CRM_CONFIG_MISSING`, whose admin message tells the admin to add `NEXT_PUBLIC_SUPABASE_URL`, the anon key and the service key. That is the wrong fix for a business with no pipeline, and the admin may spend the incident on the wrong cause. | Use a code whose admin line names the pipeline, or pass an explicit `message` that says "create a default pipeline". |
| ME-04 | med | `lib/db/leads.ts:230` to `:238` | `countLeadsNeedingAttention` counts every card due today or earlier for the tenant. It never filters `contacts.lifecycle = 'lead'`. A card created for a won customer (the Add deal dialog allows any contact) adds to a count the spec defines as open leads only. | Join `contacts!inner(lifecycle, deleted_at)` and add `.eq("contacts.lifecycle", "lead")`. |
| ME-05 | med | `lib/db/leads.ts:130` | Every tab is ordered by `created_at` descending. Step 6 says the Later tab is sorted by the revisit date. Today the Later tab is sorted by when the person first came in, which is not the order the client is told to expect. | Order by `later_until` ascending when `tab === "later"`. |
| ME-06 | med | `app/(client)/leads/page.tsx` (`sort` prop, about line 330); `lib/db/leads.ts:130` | The table headers sort the 50 rows the server sent, not the list. With 51 or more leads a header says it sorted by Next step while the other pages, and the rows beyond 50, keep the server order. | Pass `sort` and `dir` into `listLeads` and order in the query, or remove `sortValue` from these columns until the server sort exists. |
| ME-07 | med | `app/(client)/leads/page.tsx:206`, `:221`; `app/(client)/leads/[id]/page.tsx` Next step card | On the Later, Won and Lost tabs a row has no card, so Stage reads "None" and Next step reads "No next step" in the warning tone. A won customer is then shown as a problem on two columns. | Render the card columns only on the Open and All tabs, or read "Not on the board" in the muted tone. Do the same on the lead page's Next step card. |
| ME-08 | med | `lib/leads.ts:74` | `leadWonLine` says "Won on Dec 10, 2026 and added to Contacts." Spec 2.3 gives "Won on 10 Dec. Added to Contacts on 10 Dec." The words are invented, and `rules.md` section 8 says to flag missing copy, not write it. | Use the spec sentence, or flag the missing exact copy to riv before shipping. |
| ME-09 | med | `app/(client)/leads/[id]/page.tsx:91` | `if (!lead.ok || !sources.ok || !members.ok) return null;` cannot run. Line 90 already returns when any of the three failed. A render that returns null is also an empty screen, so the branch would be a bug if it ever did run. | Delete the line. |
| LO-01 | low | `supabase/migrations/20261210000600_leads_companies.sql:1`; `20261210000700_create_lead.sql:1`; `tests/leads-page.test.mjs:8` | These cite D-313. D-313 is now the SEC-001 entry; the leads decision is D-346 (see the Corrections block in `DECISIONS.md`). A reader follows a pointer to the wrong decision. | Change D-313 to D-346 in the four places. |
| LO-02 | low | `agents/tasks.md:95` to `:97` | T-045, T-046 and T-047 are each used twice: once by the leads tasks and once by the security-fix tasks. A task id is a pointer, and two of them point at two different jobs. This is the same defect the decision ids had. | Renumber the three security-fix tasks to the next free ids and say so in `agents/status.md`. |
| LO-03 | low | `lib/leads.ts:18` | `isDueTodayOrEarlier` is exported and never called. `leadGroupKey` and `leadDueLabel` cover the same question. | Delete it, or make the page use it. |
| LO-04 | low | `lib/db/contacts.ts:71` | `listContactTags` has no caller. It is dead code from the half-applied contacts filter change. | Keep it only with the caller in T-055; otherwise drop it. |
| LO-05 | low | `components/client/LeadNoteCard.tsx:44`; `app/(client)/leads/page.tsx` empty copy | "One note, kept on this lead." and the five per-tab empty sentences are not in the spec. Spec 2.3 names the card and the button only. | Flag the missing copy to riv, or use the spec's sentences where they exist. |
| LO-06 | low | `tests/lead-writer.test.mjs` ("a duplicate email is caught", "a new person with neither"); `tests/leads-page.test.mjs` ("out of attention") | The email test asserts `countPeople(first.phone)` is 1, which is true by construction; it does not prove no second row. The "with neither" test supplies both a phone and an email, a case the writer refuses. The attention test asserts a total of 2 that only holds because the earlier test made those rows, so it fails when run alone. | Count by email; rename the second test; assert a delta the test creates itself. |
| LO-07 | low | `tests/` against `agents/specs/leads-companies.md` section 7 | The spec names six test files and six rules. The build wrote four differently named files. Two rules have no test: a company with the same phone or email is not created twice at a win, and a new `lead_sources` row appears in the filter with no code change. The pickup rule has no test either. | Add the three missing assertions and name the files as the spec does, or update the spec with riv's approval. |

## Why these matter, in plain words

- CR-01 is the one that breaks a screen for every client today. The pipeline board is the core of the
  product and it now calls a column that does not exist. The removal is planned (T-060 to T-062), but
  the drop has already shipped in T-045, so the readers had to change in the same build.
- HI-01 and HI-04 are structure rules, not style. A second writer is the exact failure the one-writer
  decision exists to prevent, and an ungated route is a module that a client can never switch off.
- HI-02 and ME-08 are trust issues. A page that says "That did not go through" when a read failed is
  the same class of wrong sentence the error fix was built to remove.
- ME-02 matters because the audit row is the only record of who won or lost a lead. It is harder to
  backfill than to get right now.

## What is correct, and should not be changed

- The duplicate check and the person row are one transaction, with two advisory locks taken in a
  fixed order. The race test proves one row from two simultaneous intakes.
- The tenant rule is right in both directions. An authenticated caller is pinned to
  `app_current_tenant_id()`; a caller with no session may name a tenant, and only `service_role` can
  reach that branch because `anon` and `PUBLIC` are revoked from every new function.
- `win_lead`, `close_lead` and `reopen_lead` move the state and delete the card in one transaction,
  and the trigger refuses a card in a won or lost stage, so a second path cannot put one there.
- The lifecycle checks are complete: lost needs a reason and a date, later needs a date, won needs a
  date, and an open lead carries no close fact. The source trigger makes the source immutable.
- The telephony route verifies the signature before the module gate, claims the call after the gate
  and before the first write, and releases the claim when no automation was delivered. That is the
  rule exactly.
- The error fix is right: `CRM_DATA_FAILED` and `CRM_PAGE_LOAD_FAILED` have one job each, no client
  message claims a notification or an automation, the reference is the tail of a real health event
  id, and "The error was logged." appears only when the insert returned an id.
- The Leads and Contacts lists keep their panels when one read fails, which is the D-360 rule.
- The deferred lead actions and the plain-text company name (D-355, D-356) are recorded decisions,
  not defects. I do not count them.

## Checks

| Check | Result |
| --- | --- |
| `npm run check:decisions` | pass, 360 entries, highest D-360, after my simplification; fails on a duplicate and on a missing id (both proved on a copy) |
| `npm run typecheck` | pass at 13:10 on the tree as it stood then. It failed at 12:40 on `app/(client)/contacts/actions.ts:88,164,165`, `app/(client)/contacts/page.tsx:160,161` and `components/client/ContactForm.tsx:114`, while the Stage/Source removal was half applied. |
| `npm run build` | not verified. The first run compiled and then failed TypeScript on the same half-applied files. Two later runs were refused with "Another next build process is already running". A third run reached the bundle step and failed with `ENOENT` writing `_buildManifest.js.tmp` inside `.next/static`, while another process was writing `.next`. None of these three is an app defect; re-run the build once no other build or dev server is running in this folder. |
| `npm run test:rls` | pass. Every check passed, including the fixture proof, `lead_sources` in both directions, the company read in both directions, and tenant B's contact unchanged after three cross-tenant attempts. |
| `test:leads-migration` | 8 pass, 0 fail |
| `test:lead-writer` | 8 pass, 0 fail |
| `test:leads-page` | 7 pass, 0 fail |
| `test:lead-page` | 6 pass, 0 fail |
| `test:page-errors` | 7 pass, 0 fail |
| Screens at a width | not checked. I did not open a browser. The UI findings come from the code and the spec. |

The build failure at 12:40 is not a finding by itself, because the tree changed under me and the
typecheck is clean now. I report it so the main chat knows the working tree was broken mid-session.

## The check script change

File: `scripts/check-decisions.mjs`. I rewrote it, and nothing else.

- It now fails on a missing id below the highest, which the old script claimed in its success line
  but never checked. The file is contiguous 1 to 360 today, so the new check passes on the real file.
- Every failure names the line and the id: a duplicate reports both lines, a malformed line quotes it.
- The two cases that could not happen are gone. An empty entries list is now reported as "no line
  starts with ID: D-", and the `id < 1` case stays because a hand edit can write `D-0`.
- The out-of-order report is one warning that names the count and the first position, not one line
  per inversion. It stays a warning for the reason the old comment gave: two chats write two blocks,
  and sorting needs a renumber riv has not approved.
- Proof it fails on a duplicate: on a copy in a temp folder I changed one `ID:` line to `D-347`. The
  script exited 1 with "line 4417: D-347 is already used on line 4067" and also named the hole that
  the change created. Proof it fails on a hole: on a second copy I removed the `D-350` line and it
  exited 1 with "missing id(s) below the highest, D-360: D-350". The real `DECISIONS.md` was not
  touched.

## The three to fix first

1. CR-01, the pipeline readers on the dropped column. It breaks a live screen for every tenant.
2. HI-01, the import writer. A second lead writer makes the duplicate rule a promise the app does not
   keep, and every imported row lands on Leads with no next step.
3. HI-02, the lead page failure state. A page-wide error box that reads "That did not go through" is
   the exact trust defect the error fix was built to remove, and it is one file.
