# Deal archive, the deals that left the board

Status: pending riv. Decision: D-394.

This file is the written rule for `opportunity_archive`, the table behind `/pipeline/archive`. The
table, its trigger and its page shipped in `439823c` and T-155. Nothing in the app changes here. This
file says what the archive keeps, who writes it, who reads it and what the client sees, so the next
person cannot break it by accident.

The read is in `lib/db/opportunity-archive.ts`, the write is the `before delete` trigger in
`supabase/migrations/20261211001100_opportunity_archive.sql`, and the page is
`app/(client)/pipeline/archive/page.tsx`. The rule that a won or lost lead leaves the open board is in
`agents/specs/leads-companies.md`. This file covers only what happens to the deal after it leaves.

## 0. The words

- A **deal** is one row in `opportunities`, which is one card on the Pipeline board.
- The **archive** is the `opportunity_archive` table and the page that lists it.
- An **archive row** is one copy of a deal, written at the moment the deal is deleted.
- The **actor** is the signed-in person who caused the delete.
- A **snapshot** is a value copied into the archive row and never read from the live table again.

## 1. What leaves the board and what is kept

1. **DA1.** A deal leaves the open board when its row is deleted from `opportunities`. It is not
   moved to a hidden state and it is not flagged. The delete is the only exit, so one trigger covers
   every exit.
2. **DA2.** The archive row keeps these values, copied at the moment of the delete:
   1. the whole deal row, as `row` in `jsonb`: id, contact, pipeline, stage, title, value, currency,
      expected close date and every other column the row held;
   2. the deal id, the contact id, the pipeline id and the stage id, as their own columns;
   3. the person's name, in `contact_name`, and the person's lifecycle at that time, in
      `contact_lifecycle`;
   4. the stage name at that time, in `stage_name`, read from `pipeline_stages`;
   5. the deal value and its currency, in `value_amount` and `value_currency_code`;
   6. the expected close date;
   7. the time of the delete, in `archived_at`;
   8. the actor, in `archived_by`, and the actor's role at that time, in `archived_by_role`.
3. **DA3.** The values are a snapshot. A later rename of the person, the pipeline or the stage does
   not change an archive row, and a later edit of the deal does not either. The row reads as the deal
   was on the day it left.
4. **DA4.** The reason the deal left is the person's lifecycle, shown in plain words by
   `archiveReasonLine`: **Won**, **Lost**, **Set for later**, and **Removed** for everything else.
   `Removed` covers a pipeline that is deleted with deals on it, a person that is deleted, and a card
   that is deleted without a lifecycle change.
5. **DA5.** There is no separate reason column, and this file does not add one. A deal that only moves
   between stages does not leave the board, so it writes no archive row. A reader who needs to know
   which pipeline a removed deal came from reads `pipeline_id` and the stage in `row`.

## 2. Every way a deal can leave

Every path below runs a `delete` on `opportunities`, so the `before delete` trigger writes its row in
the same statement as the delete.

1. **DA6.** **Won.** `win_lead` marks the person won and deletes the person's cards. The archive row
   reads **Won**.
2. **DA7.** **Lost.** `close_lead` marks the person lost, with one of the six reasons, and deletes the
   person's cards. The archive row reads **Lost**. The reason the person chose is in `audit_log`, not
   in the archive row.
3. **DA8.** **Set for later.** The lead action sets `later_until` and deletes the person's cards, so the
   card leaves the open board until the revisit. The archive row reads **Set for later**.
4. **DA9.** **Moved by a pipeline delete.** `deletePipeline` deletes every card on that pipeline. Each
   card writes one archive row, and each row keeps its own stage, so a deleted board can be read back
   row by row.
5. **DA10.** **Contact deleted.** The admin purge `delete_tenant_customer_data` deletes the person's
   cards before the person. Every card writes one archive row, and the row keeps the person's name and
   lifecycle as they were.
6. **DA11.** **A card deleted on its own.** Any other delete of a card writes one archive row the same
   way, because the trigger is on the table and not on one action.
7. **DA12.** A bulk delete writes one row per deal, not one row for the batch. A delete that removes
   nothing writes nothing.
8. **DA13.** The write is part of the delete. If the archive insert fails, the delete fails with it, so
   a deal cannot leave the board without its archive row.
9. **DA14.** Two things get past this rule, and neither may be used:
   1. `truncate public.opportunities`, because a row trigger does not fire on truncate;
   2. `alter table public.opportunities disable trigger opportunities_archive_before_delete`.
   No migration, no script and no admin path may run either one. A change that needs one is a change
   to this file first.

## 3. Who reads it

1. **DA15.** An Owner reads the archive, at `/pipeline/archive`, through the **Archived deals** press
   on the Pipeline page.
2. **DA16.** A Member does not read it. The page calls `notFound()` for any role without
   `settings.write`, so a Member who types the address gets the 404 page and no rows, no count and no
   search box.
3. **DA17.** The read is one tenant only. `listArchivedDeals` filters on `tenant_id`, and the row
   policy on `opportunity_archive` allows a read only where `tenant_id =
   app_current_tenant_id()`. A row of another tenant is invisible even when its id is known.
4. **DA18.** The page also needs the `pipeline` feature of the `core_crm` module. With that feature
   off, the route answers 404 to everyone.
5. **DA19.** The page reads 50 rows at a time, newest first, with an exact count of the tenant's own
   rows. The search matches the deal title or the person's name, and it stays inside the tenant.
6. **DA20.** The pr-axis admin face does not read the archive. A support person reads the panel facts
   in `agents/specs/support-runbook.md` SR1 only.

## 4. It is read only

1. **DA21.** Nobody inserts, edits or deletes an archive row by hand. `authenticated` holds `select`
   only: insert, update and delete are revoked. `service_role` keeps all rights for migrations and
   tests, and the app never uses `service_role` for this table on a client request.
2. **DA22.** The trigger function is the only writer. It is `security definer` with a fixed
   `search_path`, so a client cannot call it and cannot forge a row.
3. **DA23.** The actor comes from `auth.uid()`, and the role from `app_current_role()`. No value in the
   request is read for either field, so a client cannot name another person as the actor.
4. **DA24.** An archive row is never deleted, and a row is never edited to correct it. A correction is
   a new decision entry, or a new deal, not a written-over history.
5. **DA25.** A test may delete its own rows through `service_role` after the run, as
   `tests/opportunity-archive.test.mjs` does. That is cleanup of test data, not a product path.

## 5. What the client sees

1. **DA26.** The page is titled **Archived deals**, with a **Pipeline** breadcrumb, a back press to
   Pipeline, and the line: "Deals that left the board, kept with the reason and the time."
2. **DA27.** The table shows six columns, in this order: **Deal** (the deal title), **Person**, **Stage**,
   **Why it left**, **Value**, **Archived**.
3. **DA28.** **Person** links to the person's page while the person exists, and a missing name reads
   **Not recorded**. **Stage** shows the stage name at the time, or **Not recorded**. **Why it left**
   shows Won, Lost, Set for later or Removed. **Value** shows the amount with its currency, or
   **Not recorded**. **Archived** shows the date in the business's time zone, or **Not recorded**,
   then the actor's role as **Owner**, **Staff** or **pr-axis admin**, or **Not recorded**. D-396.
4. **DA29.** With no archive rows, the table shows the heading **No archived deals yet** and the line:
   "A deal appears here when its lead is won, lost or set later, or when its pipeline is deleted."
5. **DA30.** With a search that matches nothing, the heading is **No archived deal matches that search**
   and the line: "No archived deal matches that search. Try another deal or person."
6. **DA31.** A failed read shows the shared panel failure card with its code and its plain sentence. It
   does not show an empty table, because an empty table would say there is nothing to read.

## 6. A person removed later

1. **DA32.** The admin purge can delete a person after their deals are archived. The archive row keeps
   its snapshot, so the deal, the person's name and the lifecycle still read. The deal is not removed
   from the archive, and the person is not recreated.
2. **DA33.** The page marks a person that no longer exists as **removed** instead of linking to a page
   that is gone. The name stays in plain text, so the row still says whose deal it was.
3. **DA34.** `eb52fcd` builds this for a purged person: one read of the people beside the archive read,
   a plain name with the line "Removed from your contacts." when that read returns nothing, and no claim
   at all when the read fails. One case is still open: the client's own delete is a soft delete, and
   `listContactNames` does not filter `deleted_at`, so a person the client deleted still reads as a link
   that opens a 404 (`agents/reports/code-review-4.md`, section 4). The fix is one filter in that read.

## 7. A business deleted outright

1. **DA35.** The archive goes with its tenant. `opportunity_archive.tenant_id` is `on delete cascade`,
   because an archive without its owner has no reader, no tenant filter and no one to answer to.
2. **DA36.** A future task that deletes a tenant outright follows this order, in one transaction: delete
   the tenant's opportunities first, so the trigger archives them; delete the tenant's archive rows;
   then delete the tenant. A bare tenant delete tries to archive rows for a tenant that is leaving in
   the same statement, and the foreign key can refuse the whole delete.
3. **DA37.** That task writes its own decision entry and names this rule. It does not disable the
   trigger and does not truncate the table to make the delete pass.

## 8. Checks

1. `tests/opportunity-archive.test.mjs`, DA6, DA7 and DA17. A won deal leaves the open pipeline and its
   archive row carries the lifecycle, the actor, the role, the pipeline and the stage name. A lost deal
   keeps its lifecycle and its time. Another tenant reads no row. Passes 3 of 3 on dev.
2. One browser check by a person, DA15 and DA16: a Member who types `/pipeline/archive` gets 404, and an
   Owner sees a won deal with the right actor and time. This check is T-156.
3. Not proven by a test yet: DA21 (a signed-in client cannot insert, update or delete an archive row),
   DA9 (the pipeline-delete row), and DA33 (a purged person reads as removed). The SQL and the page
   code are in place for the first two, and DA33 is not built.

## 9. What this file does not do

- No app code, no migration and no new screen. The table, the trigger and the page exist.
- No new reason column, and no change to the lead actions that delete the cards.
- No read for a Member, for Staff, or for the pr-axis admin face.
- No restore press. A deal comes back only if a person creates it again.
- No change to the help. The Pipeline article already names **Archived deals** and the route.
- No tenant-delete code. DA35 and DA36 are the rule for the task that writes it.

## 10. Questions for the owner

None. The two open questions are answered in D-394: a purged person keeps the snapshot and reads as
removed, and the archive goes with its tenant.
