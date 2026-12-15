# The seven staff reads of a client's customers

Written 2026-12-13, amended 2026-12-15 after the owner's decision on
`agents/reports/code-review-6.md` section 9 item 1.

Source: `agents/reports/code-review-5.md` section 2 and D-312 (`DECISIONS.md`),
as amended on 15 Dec 2026: the admin face never signs in as a client, never opens
a read-only tenant view, and never reads a tenant's contacts, messages or
bookings. A staff person must not read a business's contact or message content
at all, not even masked. Masking is not an allowed substitute: a masked value is
still client content. Where a staff screen only showed masked content, it shows
nothing there instead. Where a staff screen needs to answer a question, the
database returns a count or a yes/no and never the rows.

| # | Path | Verdict | What a staff member sees instead |
| --- | --- | --- | --- |
| 1 | **Export client data** | **remove** | "Staff cannot download a client's data: a client who wants it asks on a support call and gets it from their own account." |
| 2 | **Delete a customer's data**<br>`app/(admin)/admin/clients/actions.ts`<br>`lib/db/admin-contacts.ts` | **remove** (the read; the delete stays) | "Type the customer's full email address or phone number to confirm. The panel does not list or show any customer." The lookup returns one id or nothing. |
| 3 | **Merge duplicate contacts**<br>`app/(admin)/admin/clients/actions.ts`<br>`lib/db/admin-contacts.ts` | **remove** (the contact content; the counts stay) | Each side is named by the email or phone the staff member types, and the screen shows only "2 messages · 1 appointment". No list, no masked name, email, phone or created date. |
| 4 | **Import contacts**<br>`lib/db/admin-contacts.ts` | **remove** (the contact content; the report stays) | "42 rows read. 3 refused: row 7 is not an email address, row 19 has no phone, row 31 is already a contact." The duplicate check is a yes/no from the database, never the rows. |
| 5 | **Resend a failed message**<br>`components/admin/clients/admin-actions/AutomationsGroup.tsx`<br>`app/(admin)/admin/clients/actions.ts` | **remove** (the content; the channel, time and failure stay) | "The SMS to the customer failed at 14:02. Resend the same message?" The body, the recipient and the name never reach the screen. The server reads the body and the stored recipient only to send the copy, and the audit row holds `contactId`, not a person's name. |
| 6 | **Bookings tab**| **count** | "This week: 12 visits, 9 confirmed, 1 no-show, 2 cancelled." No title, no customer, no time that names a person. |
| 7 | **Deleted records** | **count** | "14 contacts, 3 notes and 2 appointments were deleted in the last 30 days. The content is not kept for staff." |

## Why each verdict, in one line

1. **Export, remove.** The backup is every customer, message and appointment of one business. No support job needs the file, and the client can export its own data.
2. **Delete, remove the read.** A client asks, with consent, for one person's data to go. The delete is a real job; the read is not. An exact typed address confirms the target, and the database answers with one id or none, never a row.
3. **Merge, remove the content.** Merging needs the two records told apart and the counts shown. The staff member types the email or phone of each record; the database resolves one id and returns only the message and appointment counts. A masked name or phone is still client content, so it is gone.
4. **Import, remove the content.** The import needs to report which rows failed and why. A row number and a reason is the whole job. The duplicate check asks the database for a yes/no per email or phone and never selects the contact rows.
5. **Resend, remove the content.** Seeing the body is not needed to press Resend. The channel, the time and the failure are. The send goes to the address already stored, and the server reads the body and one recipient value only to make the copy. The audit row records `{ channel, contactId, copyId }`, never a person's name.
6. **Bookings, count.** Load and state are the business's state, which D-312 keeps. The title is the person, which D-312 forbids. Counts and states answer "is this week full?".
7. **Deleted records, count.** "What was deleted, by whom and when" is the audit fact staff need for a support call. The name, the note text and the title are the content, and the client can already see them in its own Trash.

## Amendment to D-312

D-312 was amended on 15 Dec 2026 by an entry with no id in `DECISIONS.md`: a
staff person must not read a business's contact or message content at all, not
even masked. The earlier sentence in this report that said no amendment was
needed was wrong and is replaced by this section.

## What the build chat changed

- Removed `lib/clients/mask.ts` and the masked contact search
  (`components/admin/clients/admin-actions/ContactPicker.tsx`,
  `searchTenantContacts`, `searchContactsForAdmin`).
- `findTenantCustomerByIdentity` calls the database identity lookup and returns
  `{ id }` only.
- `getContactMergeInfo` returns counts only (`{ messages, appointments }`) and
  no contact row or created date.
- `planImport` asks the database for yes/no identity matches and selects no
  contact row.
- `resendFailedMessage` reads no contact name, sends to the stored recipient,
  and writes `{ channel, contactId, copyId }` to the audit detail.
- `tests/staff-data-policy.test.mjs` proves each path and removes the old test
  that only proved the mask appeared.

## Help copy to place

`lib/admin-guides-content.ts` belongs to its owner; the build chat did not edit
it. The Data panel now has no masked contact list. If the admin guide describes
Merge duplicate contacts, it should say: "Type the full email address or phone
number of each contact. The panel shows only the message and appointment
counts, never a name, email or phone." If it describes Delete a customer's
data, it already says the panel does not list or show any customer. No other
admin guide sentence names a masked contact value.

## Not checked here

The screens were not opened in a browser. The tests prove what the readers and
actions return, not what a component renders.
