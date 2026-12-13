# The seven staff reads of a client's customers

Written 2026-12-13 for the owner's routing. Read only: no path below was edited, and
`DECISIONS.md`, `agents/specs/**` and the seven files themselves were not touched.

Source: `agents/reports/code-review-5.md` section 2, checked against D-312
(`DECISIONS.md:3906`): the admin face never signs in as a client, never opens a read-only tenant
view, and never reads a tenant's contacts, messages or bookings. Staff see the business and its
state. They never see the tenant's people, messages, notes or appointment titles. A path a staff
member needs to do the job gets a masked version, not a pass.

Masks stay on the server. The masked value is what the action returns. A full value that reaches
the browser and is hidden with CSS or a blur is still a read.

| # | Path | Verdict | What a staff member sees instead |
| --- | --- | --- | --- |
| 1 | **Export client data**<br>`components/admin/clients/admin-actions/ExportDataDialog.tsx:30`<br>`app/(admin)/admin/clients/actions.ts:2808` | **remove** | "Staff cannot download a client's data. Ask the client to export it from Settings, Data." |
| 2 | **Delete a customer's data**<br>`app/(admin)/admin/clients/actions.ts:2655`<br>`lib/db/admin-contacts.ts:58` | **remove** (the read; the delete stays) | "Type the customer's full email address or phone number to confirm. The panel does not list or show any customer." |
| 3 | **Merge duplicate contacts**<br>`lib/db/admin-contacts.ts:58,96` | **mask** | "J••••, •••• 0123 and J••••, •••• 0456 each have 3 messages and 1 visit. Merge them?" |
| 4 | **Import contacts**<br>`lib/db/admin-contacts.ts:276` | **mask** | "42 rows read. 3 refused: row 7 is not an email address, row 19 has no phone, row 31 is already a contact." |
| 5 | **Resend a failed message**<br>`components/admin/clients/admin-actions/AutomationsGroup.tsx:247,262`<br>`app/(admin)/admin/clients/actions.ts:2216` | **mask** | "The SMS to the customer failed at 14:02. Resend the same message?" The body, the recipient and the name stay hidden. |
| 6 | **Bookings tab**<br>`app/(admin)/admin/clients/[tenantId]/page.tsx:130,227`<br>`lib/db/admin-bookings.ts:16` | **mask** | "This week: 12 visits, 9 confirmed, 1 no-show, 2 cancelled." No title, no customer, no time that names a person. |
| 7 | **Deleted records**<br>`app/(admin)/admin/clients/[tenantId]/deleted/page.tsx:31`<br>`lib/db/deleted-records.ts:50,59,72,83,94` | **remove** (the content; the counts stay) | "14 contacts, 3 notes and 2 appointments were deleted in the last 30 days. The content is not kept for staff." |

## Why each verdict, in one line

1. **Export, remove.** The backup is every customer, message and appointment of one business. No
   support job needs the file, and the client can export its own data, so the staff path has no
   masked version worth keeping.
2. **Delete, remove the read.** The delete is a real job: a client asks, with consent, for one
   person's data to go. The read is not. An exact typed address confirms the target, and a match is
   answered as "found" or "not found", never with a row.
3. **Merge, mask.** Merging needs the two candidates told apart. A masked name, the last four
   digits of the phone and the counts do that. The full email, phone and created date do not help
   the decision.
4. **Import, mask.** The import needs to report which rows failed and why. A row number and a
   reason is the whole job. Echoing the values gives the staff the file back through the screen.
5. **Resend, mask.** Seeing the body is not needed to press Resend. The channel, the time, the
   failure and the run id are. The send itself goes to the address already stored.
6. **Bookings, mask.** Load and state are the business's state, which D-312 keeps. The title is
   the person, which D-312 forbids. Counts and states answer "is this week full?".
7. **Deleted records, remove the content.** "What was deleted, by whom and when" is the audit
   fact staff need for a support call. The name, the note text and the title are the content, and
   the client can already see them in its own Trash.

## What the specs chat needs to write in `DECISIONS.md`

No amendment to D-312 is needed. All seven fit the rule as it stands: five get a mask, two lose a
read the job does not need. The entry should say that a masked value is computed on the server, and
that a mask is not a licence to return the full value to the browser.

## What the build chat must also change

- `lib/admin-guides-content.ts:168` tells staff to open **Bookings** "for the visits the client
  takes", and `:315` says "you never read the rows for them" while the page prints the contact
  name. Both sentences must follow the table above, and both files belong to the build chat.
- The resend double send (`AutomationsGroup.tsx:209` with `actions.ts:2264`) is a separate finding
  and is not settled by this table.

## Not checked here

The screens were not opened, and no test proves the masked output yet. This report states the
policy, not the behaviour. Each masked path needs its own test when it is built.
