# Page content inventory, client app

Read on 14 Dec 2026 at `3ecc5d1`. Every signed-in client screen, what it shows
today, and what the database already holds for the same record and does not
show. Read-only: no screen changed for this list.

## Tables the list uses

| Table | Columns that exist | Used on a screen today |
| --- | --- | --- |
| `contacts` | name, phone, email, source, stage, tags, custom_fields, last_activity_at, replied, booked, no_show, job_done, review_left, review_link_sent_at, notes, created_at, updated_at, deleted_at, company_id, lifecycle, won_at, lost_at | name, phone, email, source, replied, deleted_at, last_activity_at, created_at, tags (unused), stage (unused), lifecycle (on leads), won_at (contact page) |
| `companies` | name, phone, email, website, notes, archived_at, created_at, updated_at | name, phone, email (row), archived (filter), people list |
| `opportunities` | pipeline_id, stage_id, contact_id, title, value_amount, value_currency_code, value_original_*, value_exchange_rate, value_rate_source, value_converted_at, tags, expected_close_date, notes, position, closed_at, archived_at, next_action, action_due, action_owner | title, value, stage, contact, source label, `next_action` and `action_due` (contact page only) |
| `appointments` | starts_at, ends_at, booking_date, status, is_test, meeting_method, notes, title, contact_id, manage_token, calendar_event_id | time, status (as a chip), customer name, method (booking detail rows) |
| `messages` | channel, direction, body, subject, status, created_at, contact_id | in the inbox thread: channel, failed badge, body preview |
| `audit_log` | action, actor_id, actor_role, target_type, target_id, detail, created_at | contact Activity tab and the admin audit log |
| `notes` | note rows against a contact and a tenant | contact page has no notes card; the lead page does |
| `pipeline_stages` | name, position, is_won, is_lost | board columns |
| `tenants` | business_hours, timezone, services, booking settings, notify_email, brand | settings screens and the booking page |

## Page by page

### Dashboard `/dashboard`

Shows today: a greeting, four number cards (new leads today, replies waiting,
bookings today, jobs done this week), a setup checklist while setup is open, a
"needs attention" list of up to six people, and leads by source for the week.

Already stored, not shown: for each person waiting, the last message body and
how long they have waited; the booking's time and meeting type for today; a
deal's value and stage behind a person on the attention list; the source of a
new lead in words ("Added by hand"); the age of a deal with no activity.

### Contacts list `/contacts`

Shows today: a table of people with name, phone, source, stage chip, last
activity; search, source and stage filters; a paginated count.

Already stored, not shown: tags, custom fields, company, lifecycle, booked and
no-show marks, review state, the last message, the next appointment, deal count
and total value.

### Contact page `/contacts/[id]`

Shows today: an identity card (name, phone, email, source, Replied, Deleted),
three tabs (Overview, Activity, Bookings). Overview shows the next follow-up,
the company card, opportunities with value, and assigned follow-ups. Activity
shows audit and message events with a cursor. Bookings shows that person's
appointments.

Already stored, not shown: the person's notes column, tags, custom fields,
`booked`, `no_show`, `job_done`, `review_left`, `review_link_sent_at`,
`won_at`/`lost_at` reasons, message history on the page itself (only as
activity lines), the count and total value of their deals in one figure, and
whether they came from the booking page.

### Lead page `/leads/[id]`

Shows today: a Person card, a Next step card, a State card, a note card, and the
lead actions (mark won, lost, later).

Already stored, not shown: the lead's messages, appointments, company, tags,
custom fields, and the source in words.

### Deals, the board `/pipeline`

Shows today: three or more columns by stage; each card shows the title, the
company or contact name, the value, the source label, and a phone or a relative
time. A card opens a dialog to edit it.

Already stored, not shown: `expected_close_date`, `next_action`, `action_due`,
`action_owner`, `notes`, `tags`, `closed_at`, the contact's phone and email as
links, days since the last activity, and the archived-deal link on the card
(the archive page exists at `/pipeline/archive`).

### Company page `/companies/[id]`

Shows today: a header with the company name and an edit dialog, facts (phone,
email, website, notes), a people table (name, state, phone, email), and the
company activity feed.

Already stored, not shown: the company's deals and their total value, its
appointment count, the number of people, created and updated dates, and the
archived state other than a filter.

### Booking and Appointments `/booking`

Shows today: the public link, the settings panel, and a list of bookings
(customer, time, service, filters, Previous and Next).

Already stored, not shown: the meeting method on the list, the booking's notes,
whether the customer has a manage link, the source of the booking, and how many
bookings came this week against last week.

### Messages `/messages`

Shows today: an inbox list of threads with channel and a Failed badge, a body
preview, and the conversation for the chosen thread with a reply box.

Already stored, not shown: the message status beyond failed, the subject on an
email, the time each message arrived in words, the count of waiting replies in
the page header, and the person's company.

### Calendar `/calendar`

Shows today: month, week and day views with appointments, and a day panel.

Already stored, not shown: the meeting method, the booking notes, who booked
how (booking page or by hand), and the count of the day against the day's
capacity.

### Reviews `/reviews`

Shows today: the Google review link card, and the list of review requests sent
("No review requests yet" when none).

Already stored, not shown: who left a review (`review_left`), the date the link
was sent, and the people who were served but not asked.

### Modules and Settings `/settings`

Shows today: the module switches with their features, the business profile, the
booking settings, the message copy, and the plan.

Already stored, not shown: the number of records each module holds, and the
last time a module ran.

## The three pages with the most unused related data

1. **Contact page `/contacts/[id]`** holds the most: notes, tags, custom
   fields, four status marks, review state, and the person's messages and
   appointments, all stored and mostly absent from the screen.
2. **Deal card on `/pipeline`**: expected close date, the next action and its
   due date and owner, notes, tags, and the days since activity, all stored and
   not on the card.
3. **Company page `/companies/[id]`**: the company's deals and their total, its
   appointment count, its people count, and its dates, all stored and not on
   the page.
