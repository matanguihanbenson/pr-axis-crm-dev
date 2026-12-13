# Businesses and the business switcher, spec

Status: pending riv. Decisions: D-382, D-383.

This file is the build spec for one change: let a client add a second business, say what the
switcher shows and what it does not, and fix the limit and the owner rule.

It replaces the switcher rules of `pr-axis-crm-tenant-membership-spec.md` section 6 where the two
differ. The rest of that spec stands. It does not override `rules.md`, `AGENTS.md`, the platform
spec or `agents/specs/phase-4-automations.md`.

## 0. The words

- A **business** is one tenant. The two words mean the same thing, in the app and in the code.
- A **member** is a person with a `tenant_members` row for that business.
- The **owner** is the member with the `client_admin` role. A business has exactly one owner.
- A **business with records** has at least one contact, message, appointment or invoice.

## 1. What the switcher is

1. **B1.** The switcher lists only the businesses the person is a member of. It never lists a
   business the person cannot enter. The server checks the membership on every switch, so a call
   with a business the person is not a member of fails and changes nothing.
2. **B2.** The switcher changes which business the person looks at. It changes the business name,
   the data and the theme. It never changes the person, their role in another business, or the plan
   they hold.
3. **B3.** A person with one business does not see a switcher. The sidebar shows the business name
   only. One item in a menu is noise, and a menu with one item invites a press that does nothing.
4. **B4.** A person with two or more businesses sees the switcher, the list, the active business
   marked, and the last item is "Add a business".

## 2. Adding a business

1. **B5.** Only the owner sees "Add a business". A staff member does not see the item, and a direct
   call is refused on the server. Adding a business changes what the person pays, so only the person
   who pays may do it.
2. **B6.** The item opens a dialog with two fields: the business name and the kind of business. The
   kind is a choice from the shared list of trades in `lib/niches.ts` (D-205), because the kind
   decides which modules the new business starts with.
3. **B7.** On "Create" the app makes the business, makes the person its owner, and opens the
   new business with its own setup checklist. The person does not leave the app and does not sign
   in again.
4. **B8.** The new business starts with what a new tenant gets: our sending name with its own
   business name, the same four setup steps, its own tenant code for inbound mail, its own daily
   sending limit, and every recipe off. See MU7 in `agents/specs/phase-4-automations.md`.
5. **B9.** The new business is active at once. It does not wait for us, because the person already
   has an account and the business is theirs.
6. **B10.** The new business carries the plan of the business it was added from. Adding a business
   is not a plan change.

## 3. The limit and the slots

1. **B11.** A plan includes a number of businesses: 1 on the entry plan, 3 on the next plan. The
   plans are the two that exist today: the entry plan is `crm_system`, the next plan is
   `full_automate`.
2. **B12.** Above that number, the client buys a slot in the app, in one press. The slot is theirs
   at once, and the business can be added in the same minute. A slot purchase has no message to us,
   no approval and no wait, and it is not a plan change. No card form appears, and no card is
   charged at the moment of the purchase. The $25 is a line on the monthly invoice.
3. **B13.** A slot costs $25 once, and it is the client's to keep. It does not expire. An empty
   slot costs nothing, and the client may hold one for as long as they like.
4. **B14.** While a business uses a paid slot, the client pays $15 a month. The charge starts on
   the day the business is created, or on the day a business goes back into a slot the client
   already owns.
5. **B15.** The numbers live in one place, `public.system_settings`, in one key each:
   `business_slot_price` and `business_slot_monthly`, beside the limit keys
   `business_limit_crm_system` and `business_limit_full_automate`. Each price is stored as a whole
   number of US cents and shown in dollars. The server reads the keys at the charge and on the
   screen. No number is copied into code, into a screen, or into this file twice.
6. **B16.** The server reads the plan's number at the add, so a direct call cannot go past that
   number plus the slots the client bought. A plan change is the only human step in this path, and
   it is ours.
7. **B25.** A removal in the middle of a month stops that business's charge on that day. The unused
   days appear as a credit line on the same monthly invoice. No money goes back to a card, because
   the slot takes no card. The app shows the amount before the client confirms.
8. **B26.** A paused business still uses its slot and still costs $15 a month, because its data
   stays. To stop paying, the client removes it.
9. **B27.** A removed business keeps its data for 30 days. It can be restored free in that window,
   because the slot is already the client's. A restore starts the $15 again on the day of the
   restore. After the 30 days the data is deleted, and that cannot be undone.
10. **B29.** One invoice a month carries every charge, in this order: the plan of each business, the
    $15 for each slot in use, the $25 for any slot bought in that month, and then any credit from a
    removal. A charge never appears on an invoice before the thing it pays for: a slot bought in a
    month is charged in that month, and a business's $15 starts in the month it is created. A part
    month is charged or credited by its day count, by the same rule as B25.

## 4. Rename

1. **B17.** The owner renames a business in Settings, with one field and one button. The name is
   written in one place, and the switcher, the sidebar, the sender name and the setup copy read it
   from there.
2. **B18.** A rename changes no other thing: not the plan, not the limit, not the data, not the
   tenant code, not the sending domain, and not a message already sent.

## 5. Leaving a business, and removing one

1. **B19.** A staff member may leave a business they do not own. The confirm says what stops when
   they do.
2. **B20.** The owner cannot leave the business they own. A business with no owner can reach no one.
3. **B21.** There is no owner transfer screen in this change. To change the owner, or to remove the
   last owner, the person asks us and we move the owner role.
4. **B22.** A business with records is never deleted in one press. The owner removes it, and the
   confirm shows what stops, the credit for the unused days, and the 30 day window in which a
   restore is free. The business keeps its data for those 30 days, as B27 says.
5. **B23.** A business that nobody can reach any more, because it has no active owner or because it
   was offboarded, stops sending and stops its recipes at once. It is flagged to us in the admin
   face. Its staff may still read its records and may not write.
6. **B24.** A suspended business stays in the switcher with the reason, and a switch to it is
   refused, as `pr-axis-crm-tenant-membership-spec.md` section 6 and D-048 already say.
7. **B28.** The bill is the sum of the businesses, each on its own plan, plus any slot. A person
   may hold a business on each plan at once, for example a salon on the entry plan and a bakery on
   the next plan. A raise changes only the business it is raised for, and the other businesses keep
   their plan.

## 6. The words on the screen

These follow the voice rules in D-381. The owner strikes out any sentence he does not want.

**B30.** A client reads these sentences in one place only: the Help centre at `/support/guides`.
The articles live in one file, `lib/guides-content.ts`, and the app renders them from that file.
That file is the only source. The `guides` table is not read at launch, and it holds nothing today.
Removing the table is its own task, and that task stays open, because other code still reads it:
the support page, the guide views and the vote records. `/help` is deleted, not redirected, and
`features/help/content.ts` is deleted with it. The rail Help link points at `/support/guides`. A
link to a removed address is a defect. A help article changes with the code, in the same change,
and is reviewed like code. That is why it lives in the repo. The approved page
`billing-help-page.md` is the source of the sentences below.

**B31.** Which text is the master depends on the disagreement, and only one way is allowed.

1. On a fact, such as a price, a limit, a rule or a step, this spec is the master. The article is
   wrong and is fixed in the same change.
2. On a sentence a client reads, the article is the master, because the article is what the client
   sees. This spec points at the article and does not repeat the sentence.

**B32.** Admin help is its own tree, at `/admin/help`, with its own articles. The two trees share no
article, so a client never reads how we suspend a client. Same address family, different tree.

**B33.** A support call never needs data access. The person on the call follows the runbook steps,
and the app shows the client's plan, usage counts and error counts only. No tenant data, not even
read only. This is the owner's standing rule. The steps are in `agents/specs/support-runbook.md`,
and that file is where a new call is added.

### The item and the dialog

> **Add a business**

> **Add a business**
> Business name
> Kind of business
> We set up the parts that suit this trade. You can change them later.
> [Create] [Cancel]

> **Business added**
> Northline Plumbing is ready. Finish its setup to start sending.

### The limit and the slot

> **You have used all 3 businesses on this plan.**
> Add a slot for $25, then $15 a month while a business uses it.
> [Add a slot] [Cancel]

The number is the setting for that plan, and the prices are the two price settings. All three are
written as numerals. The sentence for one business says "1 business", not "1 businesses". The
message never asks the client to message us, because buying a slot needs no message.

> **Add a slot**
> This slot is yours to keep. It costs $25 once.
> You pay $15 a month while a business uses it. An empty slot costs nothing.
> [Buy a slot for $25] [Cancel]

> **Slot added**
> You can add one more business now.

The three button words are fixed: `[Add a slot]` opens the dialog, `[Buy a slot for $25]` buys, and
the toast says `Slot added`. Do not write a fourth name for the same press.

### Rename

> Business name
> [Save name]

> **Name saved**

### Leaving

> **Leave Northline Plumbing?**
> You will lose access to its contacts and messages. The business stays for everyone else.
> [Leave business] [Cancel]

> **This business needs an owner.**
> Ask us to move it to someone else.

### Removing

> **Remove Northline Plumbing?**
> Your payment for this business stops today. We keep its data for 30 days, and a restore is free
> in that time.
> You will be credited $9.00 on your next bill.
> [Remove business] [Cancel]

The credit line carries the amount the app worked out from the days not used. The example above is
12 days used of a 30 day month, at $15 a month.

> **Business removed**
> Northline Plumbing is kept for 30 days. You can restore it free until then.

### Pausing

> **Pausing keeps your data.**
> Nothing sends while a business is paused. It still uses its slot and still costs $15 a month.
> To stop paying, remove it.
> [Pause business] [Cancel]

### Restoring

> **Restore Northline Plumbing?**
> It comes back with its data and its setup. The $15 a month starts again today.
> [Restore business] [Cancel]

> **Business restored**
> Northline Plumbing is back with its data.

## 7. Tests the build must add

One test per rule. Each test fails before its rule and passes after it, and the build report says how
that was seen.

1. `tests/businesses-switcher-isolation.test.mjs`, B1 and B2. A person who is a member of two
   businesses reads the first business's contacts only while it is active, and the second
   business's contacts only after a switch. A switch leaves the person, their role elsewhere and
   the plan unchanged. Fails before: no switch path.
2. `tests/businesses-switcher-list.test.mjs`, B1, B3 and B4. The list holds the memberships and
   nothing else. A direct switch to a business the person is not a member of fails and changes
   nothing. A person with one business sees no switcher. Fails before: the list has no membership
   filter test.
3. `tests/businesses-add-owner-only.test.mjs`, B5 and B7. A staff member sees no item, and a direct
   call is refused. An owner adds one, and the new business has that person as its only
   `client_admin` member. Fails before: no add path.
4. `tests/businesses-add-defaults.test.mjs`, B8, B9 and B10. The new business is active at once, carries
   the plan of its parent, has our sending name with its own business name, four setup steps, its
   own tenant code, its own daily sending limit, and every recipe off. Fails before: no such row.
5. `tests/businesses-limit.test.mjs`, B11 to B16. The entry plan refuses the second business and the
   next plan refuses the fourth. The refusal names the number and the price of a slot, and never
   asks for a message. A changed limit or price in `system_settings` changes the refusal and the
   charge with no code change. A direct call cannot go past the number plus the slots bought.
   Fails before: no limit read.
6. `tests/businesses-rename.test.mjs`, B17 and B18. A rename changes the switcher, the sidebar, the
   sender name and the setup copy, and changes nothing else. Fails before: no rename path.
7. `tests/businesses-leave.test.mjs`, B19 to B24. A staff member leaves and loses the business. The
   owner cannot leave. A removal deletes nothing at once and keeps the data. A business with no
   active owner stops sending and keeps its records readable. A suspended business shows with its
   reason and a switch to it is refused. Fails before: no leave path.
8. `tests/businesses-slot-purchase.test.mjs`, B12 to B15. One press buys a slot with no approval row,
   no card form, no card charge and no waiting state, and the business can be added in the same
   minute. The charge is $25 once, an empty slot costs nothing, and a repeated press does not buy a
   second slot. A changed price key changes the line written and the price shown. Fails before: no
   slot path.
9. `tests/businesses-removal-credit.test.mjs`, B25 to B27. A removal on day 12 of a 30 day month
   stops the charge that day and credits the 18 unused days, and the amount is shown before the
   confirm. A pause keeps the $15 charge. The data is readable for 30 days, a restore inside the
   window is free and starts the $15 that day, and a read after day 30 finds no data.
10. `tests/businesses-billing-sum.test.mjs`, B28. Two businesses on two plans bill as the sum of
   their own plans plus a slot, a raise moves one business only, and the other business keeps its
   plan and its price.
11. `tests/businesses-invoice.test.mjs`, B29 and B25. One invoice lists the plans, the $15 for each
   slot in use, the $25 for a slot bought that month, and the credit, in that order. A charge
   never appears before the thing it pays for, a part month is charged by its day count, and a
   removal writes a credit line on the same invoice and no card refund. Fails before: no invoice
   model.

Also: `npm run test:rls` covers the membership read that the switcher uses.

## 8. What this change does not do

- No payment provider and no card form in this change. A slot takes no card. A card payment for
  the whole invoice is a later phase, and it does not change B12 to B16 or B25 to B29.
- No refund to a card. B25 writes a credit line on the same invoice.
- No promise about paying in another way. If a client asks, that is a conversation with us.
- No owner transfer screen. B21 sends that request to us.
- No move of records from one business to another, and no merge of two businesses.
- No change to the invite flow, to the staff role, or to the choose-business gate.
- No change to the module registry, to a module default, or to a niche template.
- No change to the sending domain, the tenant code, or the mail rules.
- No delete button that skips the 30 day window. B27 keeps the data for 30 days.
- No change to the admin face beyond the flag in B23.
- No new list of business kinds. B6 uses the trade list in `lib/niches.ts` (D-205), which D-213
  deferred. If that list is not on at build time, the kind is stored and applies no module
  template, and the build report says so.

## 9. Choices I made, where the owner left the detail open

- The plan is per business in the database today, so a new business carries the plan of the
  business it was added from, and each business is billed on its own plan. The bill is the sum
  (B28), and no plan column has to move from the business to the person.
- The two prices are held as whole cents in settings, so a price change needs no code change and no
  rounding in a screen. A dollar figure typed as a decimal in the admin face is shown back in
  dollars and stored in cents.
- The kind of business uses the existing trade list in `lib/niches.ts`, because that list already
  decides a tenant's first modules. A second list of kinds would drift from it.
- A new business is active at once and does not wait for approval, because the person adding it is
  already a known client and the owner asked for a second shop without a wait.
- A business with no active owner stops sending rather than staying fully open. A business nobody
  pays for and nobody owns should not keep writing to customers.
- A business added in the middle of a month is charged from its creation day to the end of that
  month, by the same day count the credit uses (B29). The owner said the $15 starts on the creation
  day, and the credit rule implies a day count in both directions.
- The copy above is written under D-381, and its sentences follow the approved help page
  `billing-help-page.md`. The toast sentences are now rows in
  `pr-axis-crm-toast-notification-spec.md` section 6, so that spec is their one home. The limit
  sentence is not a toast: it is the message inside the Add a business dialog, and it is written in
  section 6 above.
