# Leads, companies and the won and lost flow, spec

Status: pending riv. Decision: D-346.

This file is the build spec for one change: separate a lead from a contact, add a Companies
page and a company page, and give the pipeline a won, lost and later flow that a client can
follow without training.

It does not override `rules.md`, `AGENTS.md`, the platform spec or `agents/specs/ui-consistency.md`
(D-311). Where this file and the platform spec disagree, the platform spec wins and this file is
corrected.

## 0. The words

These three words have one meaning each, in the app, in the copy and in the code.

- A **lead** is a person or company that came in and is not yet agreed work.
- A **contact** is a person the business works with.
- A **company** is the business behind that person.

A lead becomes a contact when the work is won. A lead is never a contact before that moment.
A person belongs to at most one company.

## 1. The flow, end to end

Written for a client who has never used a CRM. Each step says what the person sees, what they
press and what happens next.

### Step 1. A lead arrives

A person reaches the business from one of the sources: the website form, the booking page, a
social message, a phone call, a text message, or an entry typed by staff. The app records one
lead: the name, the phone, the email, the company name if the source carried one, the source and
the time. The source is set here and never changes.

The app first looks for the same phone or the same email on an existing lead or contact. If it
finds one, it does not make a second record. The person who took the call sees a dialog with the
title "This person is already on your list", the existing name and status, the button "Open the
record" and the button "Close". The dialog says "Add a note on their record, so the history stays
in one place." There is no "Add anyway" button, because a duplicate person hides history.

If no match exists, the lead is saved, and the person who took the call lands on the new lead
page. The page shows a success toast: "Lead added" and "Sofia Reyes is on your Leads page."

### Step 2. The lead shows on Leads and on the Pipeline

The Leads page is the list of everyone who came in. The Pipeline page is the board of the leads
that are being worked. A new lead has a card in the first stage, New, so it appears on both pages
at once. It is one record with two views, not two lists.

On the Leads page the new row shows the name, the source, the stage, the next step and its due
date. A new lead has the next step "Review this lead" and no due date, because a client may store
a lead for the future. A lead with no due date does not count as needed attention, and it shows
under the group "No date", so it is kept and still easy to find.

The Leads link in the sidebar shows a small number: the count of open leads whose due date is
today or earlier. A lead with no due date never adds to that number.

### Step 3. Staff moves the lead through the stages

The board has one column for each stage, and the columns come from the tenant's own stages. The
default stages are New, Contacted, Booked, Won and Lost. Staff drags a card to the next column,
or opens the card and picks the stage in a select. The card shows the stage in its header.

Each card shows the next step and its due date. A card with a due date before today shows the date
in the warning tone. A card with no next step shows the warning "No next step" and cannot be
saved until the staff writes one, because a card with no next step is a lead that will be
forgotten. A card with no due date shows "No date" in the muted tone, not a warning, because a
lead with no date is allowed and is often a lead the client keeps for the future. The staff writes
the next step in the field labelled "Next step", for example "Call back about the quote", and
picks the date in the field labelled "Due" when there is one.

The card also carries an owner, picked in the field labelled "Owner". The owner is the person who
does the next step.

### Step 4. The lead is won

When the staff drags a card into the Won column, or picks "Mark won" in the card menu, the app
opens a dialog with the title "Won. Add them to Contacts." The dialog does not move the card
until the staff confirms, because this step creates a customer record and cannot be undone in
one click.

The dialog shows the name, the phone and the email from the lead, with the fields editable. It
shows a field labelled "Company" with the company that already exists for this person, or an
empty field with the hint "Start typing the business name". As the staff types, the dialog lists
matching companies by name, phone or email, and offers "Use this company" for each one. A
checkbox labelled "This person is an individual" clears the company field and says "No company
will be added."

The dialog has the button "Add to Contacts" and the button "Cancel". On "Add to Contacts" the app
does one step: it sets the person to customer, records the won date, adds or links the company,
removes the card from the board, and writes one audit row. The app shows the toast "Won" and
"Aj is now a contact, and Northline Plumbing is in Companies." The person leaves the Leads Open
tab and the Pipeline board, and appears on the Contacts page.

If the company does not exist, the app creates it in the same step with the name, the phone and
the email it has, so nothing is typed twice. If the box "This person is an individual" is ticked,
no company is created, the person shows "No company", and the toast says only "Aj is now a
contact." The company page is one link away, named in the
toast.

### Step 5. The lead is lost

When the staff drags a card into the Lost column, or picks "Mark lost", the app opens a dialog
with the title "Why was this lead lost?" The dialog has a select labelled "Reason" with the
options Price, No answer, Chose a competitor, Not ready, Out of area and Other, and a text field
labelled "Add a note" that appears only for Other. The button is "Mark lost".

On "Mark lost" the app sets the person to lost, records the reason and the date, removes the card
from the board, and shows the toast "Lead marked lost" and "The reason is on their record."

A lost lead leaves the active pipeline. It does not leave the app. It shows in the Lost tab of
the Leads page, with its reason, so the client can read why the work did not happen.

### Step 6. The lead is not ready yet

When the staff picks "Set later", the app opens a dialog with the title "When should we come back
to this?" The dialog has a date field labelled "Revisit on" and the button "Set later". The date is required,
and it must be today or later. The dialog says "A lead with no date is a lead that gets
forgotten, so pick the day you come back to it." The button stays disabled until a date is set.

On "Set later" the app sets the person to later, records the date, removes the card from the
board, and shows the toast "Set for later" and "You will see this lead again on 18 Dec."

A lead that is later shows in the Later tab of the Leads page, sorted by the revisit date. On the
revisit date it moves back to the Open tab by itself, with a card in the first stage, the next
step "Pick this lead up again" and that same revisit date as its due date, because that is the
day the client chose to work the lead. This run happens when the Leads page or the Pipeline page
loads, so no scheduler is needed.

### Step 7. Contacts is the list of customers

The Contacts page shows only the people whose work is won. It no longer shows leads. The page
description says "The people you work with, and the company behind each one." The list shows the
name, the company, the phone, the email, the last activity and the date the person became a
contact.

The staff does not add a contact on the Contacts page. A contact is created by a won lead, so the
page has no create button. An empty page says "No contacts yet" and "Win a lead on the Pipeline
page, and the person appears here." The button "Go to the Pipeline" opens the board.

### Step 8. Companies holds the businesses

The Companies page lists one row per business: the name, the number of people, the phone, the
email, the website and the last activity. The sidebar link "Companies" opens it.

The company page shows the business details in a card, the people under it in a table, and its
activity below. Each person in the table links to the person's record. The activity shows the
messages, the appointments and the workflow runs of every person in the company, newest first,
50 rows at a time, under the same cursor rules as the person activity feed.

A company with no people shows "No people yet" and "Win a lead and choose this company, or open a
contact and set their company." A company name that already exists is offered back, never
refused, as today.

## 2. Pages

Every page uses the shared parts named in `agents/specs/ui-consistency.md` section 2. Every page
has the eight states in section 3.5 of that file. Every page has one `h1`, from `PageHeader`.

Widths to look at: 320, 360, 390, 414, 768, 1024, 1280, 1440, 1920, 2560.

### 2.1 Leads page, `/leads`

Sections, top to bottom:

1. Page header. Title "Leads". Description "Everyone who came in, and the next step for each
   one." Info button with the copy "A lead is a person who came in. Move the lead through your
   stages. When the work is won, press Mark won and the person moves to Contacts."
2. A row above the list: the search field labelled "Search leads", the button "Filters", and the
   primary button "Add lead".
3. Tabs: Open, Later, Won, Lost, All. Each tab shows its count. The tab is a filter on the lead
   state, not on the source.
4. A filter row, closed by default below 48rem: Source, Stage, Owner, Due (Any, Due today,
   Overdue, No date).

The Open tab groups its rows in this order: "Needs attention", then "No date", then "Later this
week", then "Later". The group header is a row inside the table, not a new tab, so a lead with
no date is stored and still easy to find. A search ignores the groups and finds a lead whether or
not it has a date.
5. The table.
6. The footer: "Showing 1 to 50 of 128" and the pagination.

Columns: Name (with the company name as a small line under it below `md`, and a "Later" badge on
the Later tab), Source, Stage, Next step (with the due date under it, or "No date" when the lead
has none, or "Overdue" in the danger tone), Owner, Last activity, Came in.

States: loading, a skeleton with the header, the tab row and eight rows. Empty, one per tab.
Error, `ErrorBox` with the code, the cause and the fix. No permission, the page 404s, because the
route is behind the `leads` feature and the `contacts.write` capability is not needed to read.

Phone layout, 320 to 414: one column. The tab row scrolls sideways inside its own box and never
pushes the page width. The table uses the shared `DataTable` stacked layout, one card per lead.
The buttons "Filters" and "Add lead" sit in one row and wrap under each other when needed.

Wide layout, 1920 and 2560: the content stays inside the `WorkspaceShell` maximum width. The
table grows to that width and no further. No card stretches to 2500 px.

### 2.2 Add lead, a panel on the Leads page

Not a route. The button "Add lead" opens the shared `Modal` with the title "Add a lead" and these
fields: Name (required), Phone (required), Email, Company, Source (a select that lists the
tenant's sources), Notes. The buttons are "Add lead" and "Cancel".

Below the form the panel says "We check the phone and the email first, so you do not make a
second record for the same person." On submit, a match opens the match dialog from step 1. The
panel is the same component as the Pipeline quick add after this change.

### 2.3 Lead page, `/leads/[id]`

Sections:

1. Page header. The name is the `h1`. Beside it, a `Badge` with the state: Open, Later, Won or
   Lost. The actions are "Mark won", "Mark lost", "Set later" and "Edit". On a won or lost lead
   the actions are "Reopen" and "Edit".
2. A three column row on wide screens and one column below `md`:
   - The person card: phone, email, company (a link when set), source, the date the lead came in.
   - The next step card: the next step, the due date, the owner. The due date is optional, and the
     card says "No date" when it is empty. The card carries the button "Change the next step".
   - The state card: for Later, the revisit date and the button "Pick up now". For Lost, the
     reason and the date. For Won, "Won on 10 Dec. Added to Contacts on 10 Dec." with the button
     "Open the contact". For Open, the stage and the buttons "Move forward" and "Move back".
3. The notes card, with the shared text area and the button "Save note".
4. The activity tabs, the same part as the contact page: Overview, Activity, Bookings.

States: loading, empty (no notes, no activity), error, no permission shows the 404.

Phone layout: one column, the action buttons in the header wrap to two lines, and each button is
at least 44 by 44 CSS px. Wide layout: the three cards sit in one row; the activity keeps the
readable measure.

### 2.4 Pipeline page, `/pipeline`

Changed, not new. The board keeps its columns, its drag and drop, its filters, the card dialog,
the list tab and the pipeline switcher.

What changes:

- The board shows cards for open leads only. A won, lost or later lead has no card, so it cannot
  appear here.
- The Won and Lost columns stay as drop targets with a different frame: a dashed border and the
  label "Drop here to close". They hold no cards. Dropping a card on Won opens the won dialog.
  Dropping a card on Lost opens the lost dialog. The card stays where it was until the dialog is
  confirmed.
- The card menu gains "Set later".
- The Archived tab and its restore action are removed. A closed lead is found on the Leads page,
  not here.
- Each card shows the next step and the due date. A card with no next step shows the "No next
  step" warning. A card with no due date shows "No date" in the muted tone, and it is allowed.
- The empty board says "No leads on the board" and "A lead appears here when it comes in. Add one
  from the Leads page." with the button "Open Leads".

### 2.5 Contacts page, `/contacts`

Changed. The page is the customer list.

- Title "Contacts". Description "The people you work with, and the company behind each one."
- Search field labelled "Search contacts", the button "Filters", and no create button. A link
  named "Add a lead" sits in the filter row and opens `/leads`.
- Filters: Company, Tag, Show deleted. The Stage and Source filters are removed.
- Columns: Name, Company, Phone, Email, Last activity, Contact since. The Stage and Source
  columns are removed.
- Empty state: title "No contacts yet", the message in step 7, and the button "Go to the
  Pipeline".
- Deleted contacts keep today's behaviour: they show only with "Show deleted" on, and they can be
  restored from their record.

The phone and wide layouts follow the Leads page rules.

### 2.6 Contact page, `/contacts/[id]`

Changed. The tabs stay Overview, Activity and Bookings.

- The identity card replaces the stage badge with the customer badge "Contact" and keeps the
  source badge, read from the lead history.
- The overview adds one fact: "Came in from [source] on [date]. Won on [date]." with the link
  "See the lead history" to `/leads/[id]`.
- The edit form loses the Stage and Source fields. The source never changes, and the stage is on
  the card while the lead is open.
- The company card stays, with the button "Change company", which links to the company page.

### 2.7 Companies page, `/companies`

New.

- Title "Companies". Description "The businesses behind the people you work with." Info button
  with the copy "A company holds its people in one place. Win a lead and pick the company, or
  open a contact and set its company."
- The buttons "Filters" and "Add company". The filter is Archived, off by default.
- The table columns: Name, People (a count, a link to the company page), Phone, Email, Website,
  Last activity. Sorted by name.
- Empty state: title "No companies yet", the message "Win a lead and pick the company, and it
  appears here." and the button "Go to the Pipeline".
- A search field labelled "Search companies".

### 2.8 Company page, `/companies/[id]`

New.

1. Header. The name is the `h1`. Beside it, a `Badge` "Archived" when archived. The actions are
   "Edit company", "Archive company" and, when archived, "Restore company".
2. The details card: name, phone, email, website, notes. The edit is a panel with the shared
   `Modal`, the same fields and the button "Save company".
3. The people card: a table of the people at this company, with the columns Name, Phone, Email,
   Contact since, and a link to each record. The empty state says "No people yet".
4. The activity card: the shared activity feed for the company, 50 rows at a time.

States: loading skeleton for each card, empty for people and activity, error, no permission 404.

### 2.9 Dashboard, `/dashboard`

Changed wording and counts, no new card.

- The tile today named around new contacts becomes "New leads this week", counted from open and
  later leads created in the last seven days.
- The source chart reads the lead sources, not `contacts.source` alone, and names a source from
  the tenant's own source list.
- The "Replies waiting" number and the follow-ups card keep their rules.
- The customers count is new: "Contacts", counted from the won people.

### 2.10 Public booking page and the other intake surfaces

Not new pages. The booking page at `/booking/[slug]` and the phone, text and social intake keep
their look. What changes is the record they write: they create a lead, not a customer, and they
show in the Leads Open tab.

The booking page still creates an appointment, because an appointment is a booked time. The
person stays a lead until the work is won.

## 3. The data model

One person row. The `contacts` table stays the table that holds a person and their conversation,
and it gains the lead state. There is no second table for a lead, because a copy of a person is
the defect this change removes.

### 3.1 New table, `public.lead_sources`

Per tenant, so a client can add a source later without a code change.

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `uuid` | no | Primary key, `gen_random_uuid()`. |
| `tenant_id` | `uuid` | no | `references tenants (id) on delete cascade`. |
| `key` | `text` | no | Short key, for example `form`. Unique with `tenant_id`. |
| `label` | `text` | no | What the client reads, for example `Website form`. |
| `position` | `integer` | no | Default 0. The order in the filter and the select. |
| `is_active` | `boolean` | no | Default true. An inactive source stays on old rows and leaves the pickers. |
| `created_at` | `timestamptz` | no | Default `now()`. |
| `updated_at` | `timestamptz` | no | Default `now()`, set by `set_updated_at()`. |

Index: unique `(tenant_id, key)`, and `(tenant_id, position)`.

Seeded per tenant, in this order: `form` Website form, `booking` Booking page, `social` Social
message, `phone` Phone call, `text` Text message, `email` Email, `manual` Added by hand, `import`
Imported.

RLS: a user reads and writes rows where `tenant_id` equals their tenant. Only `client_admin`
writes, through the capability `settings.write`. A platform admin reads nothing.

### 3.2 Changed table, `public.contacts`

| Change | Type | Null | Notes |
|---|---|---|---|
| add `lifecycle` | `text` | no | Default `lead`. Check in (`lead`, `later`, `won`, `lost`). |
| add `won_at` | `timestamptz` | yes | Set by `win_lead`. |
| add `lost_at` | `timestamptz` | yes | Set by `close_lead`. |
| add `lost_reason` | `text` | yes | One of the six reasons, or free text when the reason is Other. |
| add `later_until` | `date` | yes | The revisit date. |
| change `source` | `text` | no | Now `references lead_sources (tenant_id, key)`. The old check is dropped. |
| drop `stage` | `text` | | The card holds the stage. The mirror column is the second truth this change removes. |
| keep `company_id` | `uuid` | yes | `references companies (id) on delete set null`, as today. |

Checks, all named:

- `contacts_lost_needs_reason`: `lifecycle <> 'lost' or (lost_reason is not null and lost_at is not null)`.
- `contacts_later_needs_date`: `lifecycle <> 'later' or later_until is not null`.
- `contacts_won_needs_date`: `lifecycle <> 'won' or won_at is not null`.
- `contacts_lead_no_win`: a `lead` row has `won_at`, `lost_at`, `lost_reason` and `later_until`
  all null.

Indexes: `contacts_lifecycle_idx on (tenant_id, lifecycle)`, and
`contacts_later_until_idx on (tenant_id, later_until) where lifecycle = 'later'`.
Drop `contacts_tenant_stage_idx`.

The next step and the due date live on the card, not here, so the badge count is one query on
`opportunities` and needs no index of its own.

A trigger `contacts_source_immutable` raises `CRM_VALIDATION_FAILED` when `source` changes on an
existing row. The reason: the source is the record of where the person came from, and a later
edit would rewrite history.

### 3.3 Changed table, `public.opportunities`

The card is the open lead's work record. One card per open lead.

| Change | Notes |
|---|---|
| `next_action` becomes required | Not null. The check allows null only for a card that is being deleted, so the write happens before the delete. |
| `action_due` stays optional | Nullable on purpose. A client may keep a lead with no date, and only a Later lead must name its revisit date. |
| the won and lost stage rule | A new trigger refuses a card whose stage is `is_won` or `is_lost`. Winning and losing go through `win_lead` and `close_lead`, which remove the card. |
| drop `archived_at` | A closed lead is a state on the person. The archive tab and its restore action go with it. |

The `contacts.stage` mirror trigger and the `sync_contact_stage` function are dropped with the
column.

### 3.4 Where each fact lives

| Fact | Home | Why there |
|---|---|---|
| Source | `contacts.source` | Set at intake, never changed, kept for the history. |
| Stage | `opportunities.stage_id` | The board owns the stage. One truth. |
| Lost reason and date | `contacts.lost_reason`, `contacts.lost_at` | The card is gone after a loss, and the reason must outlive it. |
| Later date | `contacts.later_until` | The card is gone until the revisit date. |
| Next step, due date, owner | `opportunities.next_action`, `opportunities.action_due`, `opportunities.action_owner` | The step belongs to the open work, and the field already exists. The due date is optional. A card with no due date is not counted as needed attention. |
| Won date | `contacts.won_at` | The person's record outlives the card. |
| Company | `contacts.company_id` | A person belongs to one company. |

### 3.5 New functions, one job each

- `win_lead(p_contact_id uuid, p_company_id uuid, p_company_name text, p_company_phone text, p_company_email text)`
  returns `uuid`, the company id. One transaction: lock the person row, refuse a person that is
  not `lead`, set `lifecycle = 'won'` and `won_at = now()`, create the company when the name is
  new, link it, delete the open card, write the audit row. The reason for one function: a win that
  half happened would leave a customer on the board or a card on a customer.
- `close_lead(p_contact_id uuid, p_state text, p_reason text, p_later_until date)` returns `void`.
  One transaction: require the reason for `lost`, the date for `later`, set the state and the date,
  delete the open card, write the audit row.
- `reopen_lead(p_contact_id uuid)` returns `uuid`, the new card id. Sets `lifecycle = 'lead'`,
  clears the lost and later fields, and creates a card in the first stage of the default pipeline
  with the next step "Pick this lead up again" and a due date of today, because the staff chose to
  pick the lead up now.
- `pick_up_later_leads()` returns `integer`, the number of leads picked up. Called on the load of
  `/leads` and `/pipeline`, before the read. It moves each later lead whose `later_until` is today
  or earlier back to `lead` with a card, the same way `reopen_lead` does.
- `lead_duplicate_match(p_tenant uuid, p_phone text, p_email text)` returns the id, name, lifecycle
  and source of a matching person, or nothing. One exact match per column, no `or()` string built
  from user input, for the reason in `lib/db/contacts.ts`.
- `company_activity_page(...)` returns the union of the messages, appointments and workflow runs
  of a company's people, paginated the same way as `contact_activity_page`.

All six are `security definer` with `set search_path = public`, and all six check the caller's
tenant, because they write or read across a tenant's rows.

### 3.6 Delete rules

| Delete | Effect |
|---|---|
| A tenant | Cascades to `lead_sources`, `contacts`, `opportunities`, `companies`, as today. |
| A lead (soft delete, as today) | Sets `deleted_at`. The card stays, is hidden with the person, and the page hides the card while the person is deleted. |
| A company (hard delete, archived first) | `contacts.company_id` becomes null. People stay. |
| A conversation row | Not part of this change. |

A won person is never hard deleted by this change. The privacy delete stays as it is.

## 4. The migration plan

One migration file, `20261210000000_leads_companies.sql`, in this order, so no data is lost.
Note: the file is `20261210000600_leads_companies.sql` because the named stamp was taken; it also drops `opportunity_action_complete` and the stage rename trigger, and redefines `make_pipeline_default` and `validate_follow_up_owner`, because they read a dropped column.

1. **Capture counts.** Before any write, record the number of rows in `contacts`, the number of
   cards in `opportunities`, and the number of contacts with a source outside the new seed. Put
   the numbers in the migration comment, so the second run can compare.
2. **Create `lead_sources` and seed it** for every tenant with the eight sources, `on conflict do
   nothing`.
3. **Map the old source values.** `webchat` becomes `social`, `missed_call` becomes `phone`. The
   values `form`, `email`, `manual` and `import` keep their key. Run the update before the new
   foreign key exists, so the key can be added without a violation.
4. **Add the new columns** to `contacts` with a safe default: `lifecycle` default `lead`, the
   other five nullable. No `not null` yet.
5. **Backfill `lifecycle`.** A person with at least one appointment that is not a test, or with
   `job_done`, or with `review_left`, or with `booked`, becomes `won`, with
   `won_at = coalesce(the first appointment created_at, contacts.created_at)`. Every other person
   stays `lead`.
6. **Delete the cards of the people now `won`**, because a customer must not sit on the board.
   This is the only delete of a card in the migration, and step 1 recorded the number, so the
   expected new count is known.
7. **Backfill the next step** for the open cards: `next_action = 'Review this lead'`.
   `action_due` stays null. The reason: a brand new list must not open on a wall of red, so no
   existing lead is marked overdue or due on day one. The client sets a date on each lead when
   the lead needs one.
8. **Backfill `lost_reason` for old lost cards.** A card in a stage with `is_lost` today has no
   reason. Move its person to `lost`, with the reason `Other`, `lost_at = the card updated_at`,
   and the note "Reason not recorded before the change" in `lost_reason`, then delete the card.
   A card in a won stage is handled by step 6 through `booked` or is moved here the same way.
9. **Add the foreign key, the checks and the indexes** from section 3.2. All rows now satisfy
   them.
10. **Make `next_action` not null**, after step 7. `action_due` stays nullable on purpose.
11. **Drop `contacts.stage`, its index, the mirror trigger `opportunities_sync_contact_stage` and
    the function `sync_contact_stage`.**
12. **Add the trigger `opportunities_refuse_closed_stage`**, and drop the old won and lost
    `closed_at` trigger it replaces.
13. **Drop `opportunities.archived_at`.**
14. **Add the six functions** and their `revoke` lines, and the grants.

The dev database has 1 contact and 1 card today. The migration is written to run on any count, and
the second run must be a no-op except for the seed inserts.

What happens to data with no company: nothing is invented. `company_id` stays null, and the person
shows "No company" on the Contacts page and on the contact page. The Won dialog offers a company
for every future win.

## 5. What is now obsolete

This section is the contract for the build: no code is left behind. If a thing is replaced, its
old code is deleted in the same task that replaces it.

### 5.1 Inventory

| Path | What it does today | Fate |
|---|---|---|
| `app/(client)/contacts/page.tsx` | Lists every person with a Stage and a Source column and a create panel. | Change: customer list, no Stage, no Source, no create panel, customer "Contact since" column. |
| `app/(client)/contacts/actions.ts` | Creates a contact with a stage, updates it, soft deletes it. | Change: the create becomes a lead create, the stage write goes, the source is not editable. |
| `app/(client)/contacts/[id]/page.tsx` | Contact detail with three tabs. | Change: adds the lead history fact and the lead link. |
| `app/(client)/contacts/[id]/edit/page.tsx` | Edit form. | Change: drops the stage and source fields. |
| `components/client/ContactCreatePanel.tsx` | The create panel on the Contacts page. | Change: becomes `LeadCreatePanel` on `/leads`. |
| `components/client/ContactForm.tsx` | One form for contact create and edit, with Stage and Source. | Change: edit only, no Stage, no Source. |
| `components/client/ContactFilters.tsx` | Stage and Source filters on the list. | Change: Company, Tag, Show deleted only. |
| `components/client/ContactIdentityCard.tsx` | Stage badge and source badge. | Change: customer badge, source badge kept. |
| `components/client/ContactOverview.tsx` | Source, last activity, added. | Change: adds the won fact and the lead link. |
| `components/client/ContactCompanyCard.tsx` | The contact's company. | Keep, with a link to the company page. |
| `app/(client)/pipeline/page.tsx` | The board of cards for every contact, plus the archived tab. | Change: open leads only, no archived tab, won and lost drop dialogs. |
| `app/(client)/pipeline/actions.ts` | Card, stage, pipeline and company actions, quick add. | Change: removes the archive and delete actions and `moveContactStageAction`; quick add creates a lead. |
| `components/client/PipelineView.tsx` | The whole board, the card dialog, the archived tab. | Change: no archived tab, no restore, "Set later" in the menu. |
| `components/client/PipelineBoard.tsx` | Columns and cards. | Change: Won and Lost columns are drop targets with no cards. |
| `components/client/OpportunityDialog.tsx` | The card form. | Change: the next step is required, the due date is optional, and no won or lost stage appears in the select. |
| `components/client/FollowUpEditor.tsx` | Next step, due, owner. | Change: the next step is required, the due date stays optional, and the card shows "No date" when the date is empty. |
| `components/client/ManagePipelinesDialog.tsx` | Stage management. | Keep. A stage can still be won or lost. |
| `lib/db/contacts.ts` | Contact list, search, create, update, timeline, soft delete. | Change: `listContacts` filters by lifecycle, `createContact` and `ContactPatch.stage` go, a lead create and a duplicate check are added. |
| `lib/db/pipeline.ts` | Pipelines, stages, `requireStage`, `moveContactToStage`. | Change: `requireStage` and `moveContactToStage` are removed. |
| `lib/db/opportunities.ts` | Cards, archive, delete. | Change: `setOpportunityArchived` and `deleteOpportunity` are removed; the board reads open leads only. |
| `lib/db/companies.ts` | Company list, create, update, archive, delete, set a contact's company. | Keep, plus the people count and the company activity read. |
| `lib/db/booking.ts` | The public booking creates a contact with source form and an appointment. | Change: creates a lead, then the appointment. |
| `app/api/webhooks/telephony/route.ts` | A missed call creates a contact with source `missed_call`. | Change: creates a lead with source `phone`. |
| `lib/db/nav-badges.ts` | The contacts, messages and booking badges. | Change: adds `leadsDue`, a work count that a visit does not clear. |
| `lib/db/nav-seen.ts` | Marks a link seen. | Change: `leads` joins the type, and it never clears the leads count. |
| `lib/db/dashboard.ts` | Counts people and sources. | Change: new leads, customers, and the source chart from `lead_sources`. |
| `app/(client)/dashboard/page.tsx` | The tiles and the source chart. | Change: the wording and the counts in 2.9. |
| `lib/modules.ts` | The nav routes for the core module. | Change: adds Leads and Companies routes and features; the module name changes. |
| `lib/db/types.ts` | `Contact`, `LeadSource`, `Company`, cards. | Change: `lifecycle`, the new fields, no `Contact.stage`, `LeadSource` becomes `string`. |
| `lib/utils/format.ts` | `sourceLabel` with a fixed map. | Change: the label comes from the tenant's source row. |
| `lib/utils/validation.ts` | The contact schema with `stage`. | Change: no stage, source from the tenant's list, next step and due on the card. |
| `lib/auth/roles.ts` | Capabilities. | Change: adds `leads.write` and `companies.write`, both granted to `client_admin` and `client_user`. |
| `tests/core-crm.test.mjs` | Asserts a contact is created with a stage and shows on the board. | Change: asserts a lead is created, is on Leads, and is not on Contacts. |
| `tests/dashboard-sections.test.mjs` | Asserts the source counts from contacts. | Change: asserts the new lead and customer counts. |
| `tests/booking-open.test.mjs`, `tests/booking-rate-limit.test.mjs` | Booking creates a contact. | Change: booking creates a lead and an appointment. |
| `tests/telephony-webhook.test.mjs` | Missed call creates a contact. | Change: creates a lead. |
| `tests/rls-isolation.mjs` | Creates contacts and reads across tenants. | Change: adds `lead_sources`, `lifecycle` and the company page reads. |
| `README.md` phase table and blocker 9 | The Clients phone column and the contacts wording. | Change: the table names the Leads and Companies work, and blocker 9 keeps its own line. |
| `agents/specs/phase-7-admin-health.md` line on the Clients list | Names the contact phone column. | Keep, it is about the admin list, not the client list. |
| `agents/specs/phase-1-schema-rls.md` | Assumes one contacts table with a stage. | Change: add a line that `lifecycle` and `lead_sources` are part of the schema. |

### 5.2 The automatic "lead becomes contact" path

Today a person is written into `contacts` by six paths, and every path makes a contact at once:

1. `lib/db/contacts.ts` `createContact`, the one writer.
2. `app/(client)/contacts/actions.ts` `createContactAction`, the manual form.
3. `app/(client)/pipeline/actions.ts` `createContactInlineAction`, the quick add on the board.
4. `lib/db/booking.ts` `createPublicBooking`, the public booking page, with source `form`.
5. `app/api/webhooks/telephony/route.ts`, the missed call, with source `missed_call`.
6. `lib/db/admin-contacts.ts` `importContacts`, the platform admin import into a tenant.

They are replaced by one writer, `createLead` in `lib/db/contacts.ts`, which sets
`lifecycle = 'lead'`, a source from `lead_sources`, and creates the first card in one
transaction. Paths 2, 3, 4 and 5 call it. Path 6 is the platform admin import: it stays an admin
tool, and after this change its rows are leads, not contacts, because an imported list is not
agreed work. The import copy is corrected to say so.

### 5.3 Removals, and what replaces each one

| Removal | Replaced by | What breaks if removed alone |
|---|---|---|
| R1. `contacts.stage` and `contacts_tenant_stage_idx` | `opportunities.stage_id` | The contact form, the Contacts list and the dashboard read it, so all three are in the same task. |
| R2. The `sync_contact_stage` function and the `opportunities_sync_contact_stage` trigger | Nothing. The stage is never mirrored. | The contact form's stage write becomes a silent no-op, so the write path R3 goes first. |
| R3. `requireStage`, `moveContactToStage`, `moveContactStageAction`, the stage field in `contactInputSchema` and `ContactForm` | The board, which moves a card by its id | The contact form would save a stage that no column holds. |
| R4. The Archived tab, `setOpportunityArchived`, `deleteOpportunity`, their two server actions, and `OpportunityCard.archived_at` | The Leads tabs and the Won, Lost and Later states | The pipeline page passes `archived` to the read, so the read and the page change together. |
| R5. The Stage and Source columns and filters on Contacts | The Leads page, which owns both | The list still reads `row.stage`, so the column R1 goes first. |
| R6. `LeadSource` as a fixed union and `sourceLabel`'s fixed map | The tenant's `lead_sources` rows | The dashboard, the card and the list all format a source, so they change in one task. |

### 5.4 Dead code to delete with the change

- Exports with no caller after the change: `moveContactStageAction`, `requireStage`,
  `moveContactToStage`, `setOpportunityArchived`, `deleteOpportunity`,
  `setOpportunityArchivedAction`, `deleteOpportunityAction`.
- Types: `Contact.stage`, `ContactPatch.stage`, `Opportunity.archived_at`,
  `OpportunityCard.archived_at`, the `LeadSource` union.
- Columns: `contacts.stage`, `opportunities.archived_at`.
- Tests that assert the old behaviour: the stage assertions in `tests/core-crm.test.mjs`, the
  "contact appears on the board at once" assertion, and the archived tab assertions in
  `tests/dashboard-sections.test.mjs`.
- Tasks in `agents/tasks.md` that no longer apply: none today. T-014 (the payment link) and
  T-019 (the phone column) stay.
- Unrelated: this change does not touch the admin face, `audit/` or `agents/reports/`.

### 5.5 The rule for the build

No code is left behind. A task that replaces a thing deletes the old thing in the same task. A
task that cannot delete it yet says why in `agents/status.md`, and the build is not called done
until it is deleted.

## 6. Permissions

Roles today: `client_admin` (the owner), `client_user` (staff), and `praxis_admin` (the platform
admin).

| Thing | client_admin | client_user | Platform admin |
|---|---|---|---|
| See a lead | Yes | Yes | No name, no phone, no email. |
| Add, edit, move a lead | Yes | Yes | No |
| Win a lead, lose a lead, set later | Yes | Yes | No |
| See a contact | Yes | Yes | No |
| Edit a contact | Yes | Yes | No |
| See a company and its people | Yes | Yes | No |
| Edit or archive a company | Yes | Yes | No |
| Add or rename a lead source | Yes | No | No |
| See counts | Yes | Yes | Yes: lead count and contact count only |

The owner's rule holds: a platform admin does not view a tenant's data beyond the name, plan, usage
and errors (D-312). The admin Client Details page may add two usage counts, "Leads" and "Contacts",
and nothing else. The admin does not get a Leads page, a Contacts page or a Companies page.

Every read and write is enforced by RLS on `tenant_id` and by the capability in `lib/auth/roles.ts`.
The server checks the capability on every mutation. RLS is the second lock, never the only one.

## 7. Tests the build must add

One test per approved rule. Each test must fail without the change, and the build report says how
that was seen.

1. `tests/leads-one-record.test.mjs`, rule 1. Creates a lead through `createLead`. Asserts one row,
   `lifecycle = 'lead'`, one card, the row on the Leads query and not on the Contacts query. Fails
   before: the create writes a contact and the Contacts query returns it.
2. `tests/leads-won-keeps-history.test.mjs`, rule 2. Calls `win_lead`. Asserts the person row still
   exists with `won_at` set, the source unchanged, the card gone, the company created or linked, and
   one audit row. Fails before: no `win_lead`.
3. `tests/leads-lost-later.test.mjs`, rule 3. Asserts `close_lead` refuses `lost` with no reason and
   `later` with no date, that both remove the card, and that a later lead comes back on its
   revisit date through `pick_up_later_leads`. Fails before: no such states.
4. `tests/leads-duplicate-check.test.mjs`, rule 4. Adds a lead, then adds a second lead with the
   same phone and with the same email. Asserts the match is returned and no second row is written,
   and that a company with the same phone or email is not created twice at a win. Fails before: the
   second create writes a second row.
5. `tests/leads-next-step-badge.test.mjs`, rule 5. Asserts a card cannot be saved with no next
   step, that a card with no due date saves and stays out of the count, that a Later lead with no
   date is refused, and that the sidebar count equals the number of open leads due today or earlier
   in the tenant's time zone. Fails before: the next step is optional, Later needs no date, and the
   count does not exist.
6. `tests/leads-source-immutable.test.mjs`, rule 6. Asserts an update of `contacts.source` is
   refused, and that a new row in `lead_sources` appears in the filter without a code change.
   Fails before: the source is editable and the list is a fixed union.

Also: `npm run test:rls` covers `lead_sources` and both directions of the company read.

## 8. What this change does not do

- No new source automation. A source is a label and a filter, not a workflow.
- No form builder and no form submission table. The website form intake is still missing, as
  recorded in D-235. This change makes the intake path ready for it.
- No inbound SMS or email route. A reply is still not stored.
- No repeat inquiry as a new lead. A person who is already a contact and comes in again does not
  get a second lead. The staff adds a note. This keeps one record per person.
- No company merge tool. A duplicate company can be archived, as today.
- No lead scoring, no round-robin assignment, no SLA timer.
- No change to quotes, values, currencies, the payment link or billing.
- No change to the admin face beyond two usage counts.
- No change to the public booking page layout or to the booking capacity rule.
- No change to messages, the inbox, reviews or automations.
- No migration of production data. Dev only.

## 9. Choices I made, and why

- The lead is the person row, not a new table. A second table would copy the name, the phone and
  the conversation, and the owner's problem is a list that mixes two things, not a missing table.
  The `lifecycle` column separates the two views.
- The stage stays on the card. The old mirror column on the person wrote the same fact twice and
  needed a trigger to keep them equal.
- The next step lives on the card, because the fields already exist and a next step belongs to
  open work. The due date is optional, because the owner wants a client to be able to store a lead
  for the future without the app calling it late.
- The needs attention count and the Later date use two different rules on purpose. A plain lead
  with no date is stored and quiet. A Later lead must name its revisit date, because a lead put
  aside with no day to come back to is the lead that rots.
- The lost reason and the later date live on the person, because the card is removed at that
  moment and history must outlive it.
- "Won" and "Lost" stay as stages, as drop targets with no cards, so a drag still ends in a
  column the client can see. The real work is the dialog.
- The dedupe check runs at intake, one step earlier than the owner wrote, because a won lead
  creates no new person row. The same check runs for the company at the win.
- The leads count is a work count, not an unread count, so opening the page does not clear it.

## 10. Answers from the owner, 10 Dec 2026

The three questions are answered, and no question is open.

1. The six lost reasons stay as written: Price, No answer, Chose a competitor, Not ready, Out of
   area, and Other with a note.
2. A win may name no company. The checkbox "This person is an individual" is the escape, and it
   clears the company field.
3. The next step on a new lead is "Review this lead". The due date is optional, because a client
   may keep a lead for the future. A lead with no due date does not count as needed attention, and
   it shows under "No date". A Later lead must name its revisit date. The first day backfill sets
   no due date, so nothing is overdue on day one.
