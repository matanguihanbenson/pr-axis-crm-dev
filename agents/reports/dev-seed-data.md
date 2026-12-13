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
