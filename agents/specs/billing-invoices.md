# Billing invoices, the record of what a business owes and why

Status: pending riv. Decision: D-406.

This file is the written rule for the invoice line, the one record every billing question
hangs on. `agents/specs/businesses.md` sets the prices and the order of a bill: B13, B14,
B15, B25 and B29. That file says what a business costs. This file says how one charge
becomes one record, what the business reads on its own bill, and what keeps the bill
trustworthy.

The prices are $25 once for a slot and $15 a month while a business uses it. They live in
`public.system_settings` under `business_slot_price` and `business_slot_monthly`, beside
`business_limit_crm_system` and `business_limit_full_automate`, each as a whole number of
US cents (B15). This file copies no number. It names the keys.

Nothing in this file is built. The app has an `invoices` table with one `amount` column and
no lines, and only a pr-axis admin reads it. The two price keys and the slot itself do not
exist in the database today: no migration writes them and no code reads them. Tasks T-125 to
T-127 carry the monthly bill, the slot purchase and the removal credit. Tasks T-164 to T-168
carry the rules in this file.

## 0. The words

- A **line** is one thing a business is charged for, or credited for, on one date.
- **Cents** means whole US cents, held as an integer. A line never holds a decimal.
- A **charge** is a line with a positive amount. A **credit** is a line with a negative
  amount.
- The **source** is the row that caused the line: a slot, a business, a plan change or an
  earlier line.
- A **correction** is a new line that names an old line and takes back its amount.
- A **bill** is every line of one business in one month, in the order B29 fixes.

## 1. One line, one thing

1. **BI1.** One line is one thing a business is charged for. A line holds these fields and
   no others: the business, the date it happened, the reason, the amount in cents, the
   currency, the source kind and source id, and the words the business reads.
2. **BI2.** The date it happened is the date the thing happened, not the date the line was
   written. A slot opened on the 4th and billed on the 1st of the next month carries the
   4th.
3. **BI3.** The amount is an integer count of cents, positive for a charge and negative for
   a credit. A line holds one currency, and every line of one business holds the same
   currency. The default is `USD`.
4. **BI4.** The source is never empty. `source_kind` is one of `slot`, `business`, `plan`
   or `line`, and `source_id` is the id of that row. A line with no source cannot be
   written, because a bill nobody can trace is a bill nobody can defend.
5. **BI5.** The words the business reads are stored on the line when it is written, not
   rebuilt from the source later. A later rename of a business does not change an old line,
   the same rule DA3 of `agents/specs/deal-archive.md` sets for the archive.
6. **BI6.** A line belongs to one business and one month. The month is read from the date it
   happened, in the business's time zone.

## 2. The reasons, and the words on the bill

Each reason has one code and one set of words. A build may not add a sixth reason without a
new decision entry.

1. **BI7. Slot opened.** The $25 once, read from `business_slot_price`. The bill reads
   **Slot opened** and "A slot you keep. Charged once." The source is the slot row.
2. **BI8. Slot held for another month.** The $15 monthly, read from `business_slot_monthly`,
   for each slot a business used in that month. The bill reads **Slot in use this month**
   and "A business used this slot in {Month}." The source is the slot row, and the business
   is the one that used it.
3. **BI9. Plan or module change.** The difference a plan change makes, read from the plan
   price in force at the change. The bill reads **Plan changed** and "From {old plan} to
   {new plan} on {date}." When a plan change opens or closes a module with its own charge,
   the line reads **Module added** or **Module removed** and names the module. A plan change
   with no money difference writes no line.
4. **BI10. Credit given.** A credit the platform grants, by a removal (B25) or by hand. The
   bill reads **Credit given** and the reason in words, for example "The 18 days
   Northline Plumbing did not use." A credit given by hand needs a written reason and the
   name of the person who gave it.
5. **BI11. Credit used.** A credit from an earlier month that comes off this bill. The bill
   reads **Credit used** and "This credit came off your bill." The source is the earlier
   line, so one credit is used once and a reader can follow it back.
6. **BI12.** A credit is money already owed to the business. It is not cash back, it is not
   a card refund, and it is not a discount on a future price. B25 and the help article say
   this to the client in the same words: "The credit goes on your next bill. No money goes
   back to your card, because no card was charged for days you will not use."
7. **BI13.** A credit is used on the next bill that has a charge it can cover. When the
   credit is larger than the bill, the rest stays and is used on the bill after that. A
   credit never expires and is never paid out in cash.
8. **BI14.** A credit is not a line that edits an old charge. A credit is its own line with
   its own negative amount, so the old line still reads exactly as it was sent.

## 3. A month, and a month with no charge

1. **BI15.** One bill a month carries every line of that month, in the order B29 fixes: the
   plan of each business, the $15 for each slot in use, the $25 for any slot opened in that
   month, and then any credit. A part month is charged or credited by its day count.
2. **BI16.** A month with no line writes no bill. The business reads **No bill for
   {Month}** and "Nothing is charged for this month." A bill of zero is not sent, because a
   bill for nothing teaches a reader to distrust the bills that matter.
3. **BI17.** A month whose lines cancel out to zero still writes a bill, and it reads
   **Nothing to pay this month** with the lines under it. The difference from BI16 is that
   something happened: a charge and its credit are both on the page.
4. **BI18.** Closing a slot halfway through a month stops the monthly charge on that day,
   and the unused days become a **Credit given** line on the same bill, by day count, the
   rule B25 and B29 set. The example: a 30 day month, a slot closed on the 12th, $15 a
   month, so 18 days unused and a credit of $9.00. The line reads "The 18 days Northline
   Plumbing did not use."
5. **BI19.** A business that stays open for part of a month is charged for the days it was
   open, by the same day count as BI18. The rule runs both ways, so a reader never finds a
   full monthly charge for a half month.
6. **BI20.** No charge appears before the thing it pays for. A slot opened in a month is
   charged in that month, and a business's $15 starts in the month it was created.

## 4. A line is written once

1. **BI21.** A line is inserted once and never updated and never deleted. The database
   grants no update and no delete on the line table to any app role, and a test fails if a
   write path tries one.
2. **BI22.** A mistake is corrected by a new line that names the old line in
   `correction_of`, with the opposite amount and a written reason. The old line stays on the
   page, marked **Corrected by a later line**, so a reader sees both.
3. **BI23.** A correction changes a bill's total, and the bill's own figure is the sum of
   its lines every time it is read. No total is stored by hand. A stored total is a second
   record that can disagree with the lines, and that is how a bill stops being trusted.
4. **BI24.** A correction on a bill already sent writes a new bill, or a line on the next
   bill that names the old one. It never rewrites the sent page, and the email that sent it
   stays as it was sent.
5. **BI25.** The mark paid on a bill is not a line. Payment, its method and its date live on
   the bill, and they never change an amount.

## 5. Two presses, one line

1. **BI26.** Every press that writes a line carries a request key. The line table holds one
   line per business and request key, as a unique index, so a second press with the same
   key writes nothing and answers the first result.
2. **BI27.** Two presses at the same moment are one line. The writes run in one database
   function under one lock on the business, so the second press waits, finds the first
   line, and returns it. No line count depends on timing.
3. **BI28.** A retried press after a failure may write the line, because the first press
   wrote nothing. A retried press after a success writes nothing twice.
4. **BI29.** A slot opened twice by mistake is one line and one slot. The second press is
   refused with **You already have a slot open. Nothing was charged.** and no amount is
   taken.

## 6. Who reads a line

1. **BI30.** A business reads its own lines and no other business's. The policy is
   `tenant_id = app_current_tenant_id()`, and `npm run check:tenant-scope` passes on every
   read.
2. **BI31.** The bill is the Owner's. A Member never reads a bill, a line, a total or the
   Billing screen. A Member who types the address gets a 404, the same gate as the Users
   screen (D-405).
3. **BI32.** A pr-axis admin reads one client's lines on that client's **Actions** tab,
   where the billing panel already sits. That read is the only staff read, it names one
   `tenant_id`, and it never lists across businesses.
4. **BI33.** No app role writes a line except the one billing function. The client app has
   no insert, no update and no delete grant on the line table, so a forged line needs a
   database change and shows in review.
5. **BI34.** A business reads no line of a business it has left. A removed business keeps
   its lines for the 30 day window of B27 so a restore keeps the history, and a person who
   lost access reads nothing of it.

## 7. A line is traced both ways

1. **BI35.** Every line names the row that caused it, through BI4. A reader can open the
   slot, the business, the plan change or the credit that the line pays for, and the row
   names its line back.
2. **BI36.** Every bill names the copy that was sent and the export that was made. An email
   already sent is kept by its message id, and an export is kept by its own record, so a
   reader can go from a line to the mail that showed it and back.
3. **BI37.** A line on a sent bill names that bill. The bill names its lines. Neither one
   points at a page that has changed since, because a sent bill is a snapshot.
4. **BI38.** A line that cannot be traced to its source is a defect, not a note. The billing
   panel shows it as **This line has no source.** and it is a pr-axis bug.

## 8. What the business reads

None of this is built: the client app has no billing screen, and the `invoices` policy lets
only a pr-axis admin read a bill.

1. **BI39.** The screen is `/settings/billing`, reachable from Settings, and the Owner opens
   it. Its title is **Billing**. The description is "What your business is charged for, and
   why."
2. **BI40.** The screen shows one month at a time. Each line reads its date, its words from
   section 2, and its amount. The month's total is the sum of the lines.
3. **BI41.** A charge reads with no sign. A credit reads with a minus sign and the word
   **Credit**, so a reader never mistakes a credit for a charge.
4. **BI42.** An empty month reads **No bill for this month** and "Nothing is charged for
   this month." A month with lines that cancel reads **Nothing to pay this month** with the
   lines under it.
5. **BI43.** A failed read shows the shared panel failure card with its code and this
   sentence: "Your bill could not be read. Reload the page. If it keeps failing, contact
   pr-axis." It never shows an empty month in place of a failure.
6. **BI44.** A bill that is unpaid reads **Unpaid** and its due date. A bill past its due
   date reads **Overdue**. A paid bill reads **Paid** and the date. These three words are
   the ones `lib/invoices.ts` already holds, so no fourth word is added.
7. **BI45.** A member never reads this screen (BI31). A member who reaches Settings sees no
   Billing link and no amount anywhere.

## 9. What is not built today

1. No line table. `public.invoices` holds one `amount` per bill and no lines, so a bill
   cannot show why it costs what it costs.
2. No price keys. `business_slot_price`, `business_slot_monthly`,
   `business_limit_crm_system` and `business_limit_full_automate` are written in
   `agents/specs/businesses.md` and in no migration and no code.
3. No slot row. Nothing in the schema records a slot a client owns, so nothing can charge
   $25 once or $15 a month.
4. No billing function, so no line is written by any path today. The admin panel can mark a
   bill paid, copy it to an email and change a plan, and none of those writes a line.
5. No monthly run. There is no scheduled job that opens a month, reads the slots and writes
   the lines.
6. No client billing screen, and no Owner read of a bill: the `invoices` policy is
   pr-axis only.
7. No correction path, no request key on any write, and no stored credit balance.
8. No copy for a refused second press (BI29) in the toast set.
9. No help article for a bill. The client help explains a slot and a removal credit, and it
   never shows a bill, because there is none to show.

## 10. The proof a build must give

1. A test that inserts a line and then tries an update and a delete, and both are refused by
   the database grant.
2. A test that presses the same slot purchase twice with one request key and finds one slot
   and one line with one $25 amount.
3. A test on a 30 day month with a slot closed on the 12th: one **Slot in use this month**
   line, one **Credit given** line of $9.00, and a total the lines agree with.
4. A test on a month with no line: no bill is written and the screen shows the BI42
   sentence.
5. A test that a Member reads no line and gets a 404 on `/settings/billing`, and a test that
   one business reads no line of another.
6. A test that a correction line names the old line, the old line still reads its own
   amount, and the bill total is the sum of both.
7. `npm run check:help`, `npm run check:decisions`, `npm run check:tenant-scope` and
   `npm run typecheck` exit 0.
