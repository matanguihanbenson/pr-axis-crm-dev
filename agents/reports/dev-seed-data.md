# Dev seed data

Dev only. Nothing here is in production. This file lists what a chat made in the
dev tenant `client.test@pr-axis.dev` (business "PrAxis Test Client") so the next
person can find it and remove it.

Written 2026-12-13 for the help pictures on D-391.

## Created, and present

| What | Name | Where | Notes |
| --- | --- | --- | --- |
| Support ticket | `Test ticket for the dev seed` | `/support`, number PR-1163 | Open, Normal, category General. Open it to close it. |
| Team message | `Test message for the dev seed. No customer sees this.` | `/messages`, Team messages view | Sent to the team, not to a customer. No customer message or text went out. |

Both were made through the app, in dev, with the dev client account. No email,
text or WhatsApp message was sent to a real person.

## Tried, and not created

The aim was also four leads, three deals, one won lead, one lost lead, one
booking and one review request. The app did not create them, and these rows do
not exist:

- Four leads typed into **Add lead** as `Test Lead One` to `Test Lead Four`, with
  companies `Test Co Alpha` and `Test Co Beta`. The panel closed each time, and
  the Leads page still read **All (8)**, the same eight leads as before. The
  likely cause is the duplicate check, which refuses a lead whose phone or email
  matches an existing person. The rows were never written.
- Three deals typed into **Create** on `/pipeline` as `Test Deal One` to
  `Test Deal Three`. The dialog stayed open, because the **Contact** picker
  needs a contact that the search did not select. The board still reads
  **No leads on the board**.
- A won lead and a lost lead. The lead rows in the Leads table are not links, so
  the automation could not open one from the list.
- A booking and a review request. The booking page reads **Set your opening
  hours first**, so no time can be booked. A review request follows a finished
  job in Calendar, and there is no job to finish.

## How to remove it

- Open `/support`, open PR-1163, and close it.
- The team message has no delete press in the app. It is one row in the team
  thread; a database delete of that one message removes it, and nothing else.

## Added for the admin pictures, 13 Dec 2026

All of it is test data, and all of it is marked as seed data. The script is
`scripts/seed-admin-dev.mjs`. It is safe to run twice: every row has a fixed id,
and the two audit entries come from a real restore that runs only when its entry
is not already in the log.

Run: `ADMIN_SEED_PASSWORD=... node scripts/seed-admin-dev.mjs`. The admin
password is read from the environment, so the script holds no secret.

| What | Where | Row |
| --- | --- | --- |
| Deleted booking | one client, Deleted records | id `5eed0001-...0001`, "Test booking, deleted for the seed" |
| Deleted note | one client, Deleted records | id `5eed0002-...0002`, "Test note, deleted for the seed. It only exists in dev." |
| Review note | one client, Review tab, Admin notes | id `5eed0003-...0003`, "Test review: the onboarding answers were checked in dev. No change was needed." |
| One service | one client, Review tab, Services | `tenants.services` = ["Test service from the dev seed"] |
| Two audit entries | one client, Audit log | `tenant.record_restored`, actor admin.test@pr-axis.dev, from restoring bookings `5eed0004-...0004` and `5eed0005-...0005` |
| Two inbox notices | /admin/notifications | `CRM_SEED_TEST_READ` (read) and `CRM_SEED_TEST_UNREAD` (unread) |

The tenant is the QA test client `Admin bookings QA a`, id
`affd94c9-c8fe-4c88-a271-4bba3129abbe`.

## How to remove the 13 Dec seed

- Set `deleted_at` back to null on the two bookings and the note with the ids above, or delete those three rows.
- Delete the note `5eed0003` and set `tenants.services` back to `[]`.
- Mark the two `CRM_SEED_TEST_*` health events resolved, or delete them.
- Delete the two `notification_reads` rows for those event ids.
- The two audit entries stay: the log is append-only, and deleting a trail is worse than keeping a test one.
