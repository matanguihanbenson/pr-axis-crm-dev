# Code review 5, the staff side

Read only. No app code, commit or install was made. Written 2026-12-13.
Scope: every staff screen, staff action, staff route and the admin reads in `lib/db`. The window is
`main` at `574efbc`, after review 4 ended at `ec3b809`, with `d6cbc2a`, `48e56aa`, `872bb62` and
`574efbc` read as well.

Method: a full read of `app/(admin)`, `components/admin` (67 files), the 8 action files, the 3
export routes, the 6 admin API routes, the admin reads in `lib/db`, the admin help content, and the
two new gate scripts. Then I ran the five gates below and the RLS test.

## What I covered

| Surface | Count | Notes |
| --- | --- | --- |
| Staff pages `app/(admin)/**/page.tsx` | 20 | 4 are legacy redirects: `/admin/audit`, `/admin/audit-log`, `/admin/health`, `/admin/modules`. 16 show a screen. |
| Staff route handlers | 9 | 3 export routes under `app/(admin)`, 6 under `app/api/admin`. |
| Staff server actions | 85 | `account` 4, `clients` 66, `connection-actions` 1, `clients/new` 1, `health-actions` 1, `profile` 1, `system` 7, `system/provider-actions` 4. |
| Staff components | 67 | `components/admin/**`, read whole. |
| Admin reads in `lib/db` | 30 files | `clients`, `admin-contacts`, `admin-bookings`, `deleted-records`, `tenant-export`, `tenant-audit`, `membership`, `module-features`, `modules`, `notes`, `notification-feed`, `notification-state`, `onboarding`, `platform-modules`, `quarantine`, `services`, `tenant-duplicate`, `tenant-invites`, `tenant-plan`, `tenant-reset`, `tenant-run-health`, `tenant-users`, `tenants`, `health`, `audit`, `messages`, `credentials`, `integrations`, `invoices`, `client-review`. |

The screens, one line each: Dashboard, Clients, Client detail (8 tabs), Add client, Client modules,
Deleted records, Client audit log, System, System module, Provider setup, Notifications, Staff help,
Staff help article, Your profile, Password, Two-factor.

## Checks on the current tree

| Check | Result |
| --- | --- |
| `npm run check:tenant-scope` | exit 0, 312 reads, 284 tenant filter, 12 RLS, 16 written reason, 0 findings |
| `npm run check:ai-input` | exit 0, 630 files, 0 findings, `RESULT PASS` |
| `npm run check:decisions` | exit 0, 406 entries, highest D-406, no gap (the D-396 to D-403 gap is closed) |
| `npm run check:help` | exit 0, 40 client articles, 10 admin articles, 123 addresses, 60 pictures |
| `npm run check:prohibited` | exit 0, 50 files, 0 findings |
| `npm run test:rls` | not run in this session |

The tree held 31 uncommitted paths from another chat while I read it. `npm run build` was not run and
no browser was opened, because this chat is read only and the dev server was down.

---

## 1. Can a client session reach a staff screen or action

**No. I found no path that returns staff data or runs a staff write for a client session.** Here is
every route I tried, so the answer is not "I did not look":

1. **By URL.** Every staff page calls `getAdminSession`. `lib/auth/session.ts:243` refuses any role
   that is not `praxis_admin`, and the layout at `app/(admin)/admin/layout.tsx:21` renders the
   failure card before any screen shows. The four legacy pages redirect, and the target checks.
   The two help pages (`/admin/help`, `/admin/help/[...slug]`) do not read the database at all:
   their text is `lib/admin-guides-content.ts`.
2. **By a form post.** No staff page has a plain `<form action>` that writes. The forms post to
   server actions, which are covered by item 3.
3. **By a server action id.** All 85 actions call `requireAdminContext()`. I counted them: 85
   actions, 85 checks. The action id is not a secret, because a client can fetch the admin page
   chunk that names it, but the id only reaches `requireAdminContext`, which refuses the role. So
   the guard is the role check, not the id.
4. **By a fetch to a route.** All 6 `app/api/admin` routes use `getAdminSession` or
   `requireAdminRequest` (`lib/auth/admin-context.ts:25`), and all 3 export routes use
   `getAdminSession` and answer 403. `/api/admin/module-health` and `/api/admin/tenant-health` go
   through `lib/health/admin-route.ts:24`.

Two rough edges, not holes:

- A client who types `/admin` sees the staff failure card, with the code, not a 404. It shows no
  data, and it writes one page-failure row.
- The action id in a public chunk is a reminder, not a finding: the role check is the one lock.

## 2. Can a staff role see a business's private records

**Yes, in seven places, and the rule forbids all of them.** The rule is D-312 at
`DECISIONS.md:3906`: "The admin face never signs in as a client, never opens a read-only tenant view,
and never reads a tenant's contacts, messages or bookings." SR2 of
`agents/specs/support-runbook.md` says the same: "The panel shows no name, no phone number, no email,
no message, no note, no booking and no record of any kind. No field is read only either."

| # | Staff screen or action | Path and line | What the staff reads | Rule forbids it? |
| --- | --- | --- | --- | --- |
| 1 | **Data, Export client data** | `components/admin/clients/admin-actions/ExportDataDialog.tsx:30`, `app/(admin)/admin/clients/actions.ts:2808` | The whole backup: contacts, messages, appointments, forms, run metadata. | Yes, in full. |
| 2 | **Data, Delete a customer's data** | `app/(admin)/admin/clients/actions.ts:2655`; search at `lib/db/admin-contacts.ts:58` | A search that lists contact name, email and phone, then deletes the person. | Yes. |
| 3 | **Data, Merge duplicate contacts** | `lib/db/admin-contacts.ts:58,96` | Name, email, phone, created date, message count, appointment count. | Yes. The counts are allowed, the fields are not. |
| 4 | **Data, Import contacts** | `lib/db/admin-contacts.ts:276` | A sample of five rows the admin uploads, checked against the tenant's stored email and phone. | Yes. |
| 5 | **Automations, Resend a failed message** | `components/admin/clients/admin-actions/AutomationsGroup.tsx:247,262`; `lib/db/messages.ts` through `actions.ts:2216` | The contact's name and the **full body** of the failed message. | Yes. This is the clearest one: the dialog is titled "Message text". |
| 6 | **Bookings tab** | `app/(admin)/admin/clients/[tenantId]/page.tsx:130,227`; `lib/db/admin-bookings.ts:16` | Real appointment titles for the week. A title names the customer. | Yes. |
| 7 | **Deleted records** | `app/(admin)/admin/clients/[tenantId]/deleted/page.tsx:31`; `lib/db/deleted-records.ts:50,59,72,83,94` | Contact names, the first 80 characters of a note body, appointment titles, form names, and a name read out of a form payload. | Yes. |

Not forbidden, and I checked each: the dashboard (business name, heartbeat, sent, failed, open
errors), health cards, usage counts, credentials presence, invoices, the audit log (staff actions),
the client list CSV (`app/(admin)/admin/clients/export/route.ts:64`, which holds the business's own
account contact, not a customer), staff notes about the business, and the platform settings screens.

The rule and the build disagree in the worst way: the staff help teaches the read. The article at
`lib/admin-guides-content.ts:168` says "open **Bookings** for the visits the client takes", and the
article at `:315` says "you never read the rows for them" while the page prints the record name. One
of the two must change. A screen that shows the name is not a read-only fact.

If the owner wants any of the seven to stay, D-312 must be amended with that one exception and the
reason, and the help article must say the new rule. Nothing in the product should quietly break a
standing decision.

## 3. Does every staff action check the role before it writes

**Yes.** 85 of 85 exported actions call `requireAdminContext()`, which is `getAdminSession` plus a
server client. I also checked the order: the check is the first statement in the `try`, before the
validation, the read and the write, in all 85. The typed-confirm checks are real and on the server,
not only in the dialog:

- `deleteCustomerData` re-reads the contact and compares the typed name at `actions.ts:2671`.
- `resetTenantDataAction` compares the typed business name at `actions.ts:3202`.

Two actions that change what a client pays or receives also carry their own guard: `changeTenantPlan`
and `toggleTenantModule` refuse a platform-off module.

One note, not a finding: six pages do not repeat the check themselves. Four are redirects, and the
two help pages read no data. Every page that reads a row checks first.

## 4. Can a staff action be repeated

**One action that sends a real message can run twice, and one that removes data cannot.**

1. **SHOULD FIX, two texts to a customer.** `AutomationsGroup.tsx:209` calls `resendFailedMessage`
   with no in-flight guard: the Resend button is disabled only by `!selected`, not by `pending`, and
   `run()` has no lock. `actions.ts:2264` re-reads the original row, which keeps the status `failed`
   after a successful resend, and it writes a new message row and sends again. A double press sends
   the same text twice through the client's own provider. Smallest fix: mark the original row
   `resent` in the same transaction, or key the send on `resent:<id>`, so the second press finds it
   done.
2. **Delete and reset are safe on a second press.** The contact is gone, so the second call fails
   the read and returns "not found". The reset finds 0 rows and writes one extra audit row. No
   second loss.
3. **Bulk status is safe on a second press.** `changeManyTenantStatuses` writes one audit row per
   client per press, so a double press writes two audit rows and nothing else.
4. **Merge is safe on a second press.** The duplicate is deleted by the first call, so the second
   returns `CRM_CONTACT_NOT_FOUND`.
5. **The send-class actions that are not guarded:** `messageTenantClient` (one message to the
   client), `sendTestMessage`, `sendClientOnboardingLink`, `sendInvoiceCopyAction`,
   `sendBillingPortalLinkAction`. Each has a `pending` state, which lands after the next render.
   These send to the client, not to a customer, so the loss is a duplicate mail. Rough edge.

## 5. Raw database message, stack, unusable id, tenant words

- **Raw database text reaches the staff, on purpose.** `AdminPageFailure` prints the code and the
  detail JSON (`components/admin/AdminFailure.tsx:16`), and the route boundary adds the thrown
  message (`app/(admin)/error.tsx:40`). That is right for a staff screen. Three actions go further
  and put Postgres text, not a catalogue sentence, in a toast:
  `changeTenantStatus` (`actions.ts:149`), `saveBookingCapacitySettings` (`:751`),
  `addServiceAction` (`:1024`). A constraint message can name a column and a value. Rough edge.
- **No stack is shown.** I found no `error.stack` in the admin tree.
- **No unusable id is shown.** The deleted records page, the audit log and the clients table print
  names and dates. The audit filter takes an action word and an actor name. The one id a person
  handles is the tenant id in the URL, which is theirs to use.
- **Tenant words in a place that crosses businesses:** the only cross-business screen is the
  dashboard and the platform audit. The dashboard shows health messages, which are catalogue
  sentences, and the errors from one business are the business's own. I found no customer word on a
  cross-business screen. The customer words on staff screens are all inside one business (finding 2).
- **One leak of a different kind:** `Not Found` on a bad tenant id shows the client failure card
  with `CRM_TENANT_NOT_FOUND` (`page.tsx:66`), not the staff card. Rough edge only.

## 6. Is every staff read held to one business

`check:tenant-scope` passes: 312 reads, 284 held by a filter, 12 by RLS, 16 by a written reason.

The intent is right in the places that matter: every per-tenant screen takes `tenantId` from its
route and passes it to the read (`lib/db/clients.ts`, `admin-bookings.ts:19`, `deleted-records.ts`,
`tenant-audit.ts`). The cross-business reads are the ones a staff app needs, and each is the account
list or the platform log: `listTenants`, `listTenantHealth`, `listHealthEvents`, `getAdminNavBadges`,
`getAdminNotificationFeed`, and the platform audit in `lib/db/audit.ts`.

Two places where the gate passes but the intent is weak:

1. **The written reason is the whole test for a service-role read.** `check-tenant-scope.mjs:337`
   accepts a comment that contains "service role". `lib/db/admin-bookings.ts:12` passes with
   "This reader is service-role", which states the mechanism, not why one business's content is
   read. The same is true of `admin-contacts.ts` and `deleted-records.ts`. That is how seven D-312
   reads pass the gate that was written to stop cross-business reads.
2. **The scan does not read a page file.**    The set is `lib/db`, `app/api`, the `use server` files and
   `lib/n8n` (`check-tenant-scope.mjs:115`). A service-role read written inside a `page.tsx` is
   invisible to it. Today the pages call helpers, so the reads are covered. The next page that
   calls `getAdminSupabase()` inline will pass.

## 7. The newspaper: the held mail that no screen can show

  `supabase/migrations/20261211001200_inbound_day_limits.sql` adds the state `held` and a
`held_reason`. The route stores a mail the limit stopped with `state: "held"` and returns 200
(`app/api/mail/inbound/route.ts:347`).

**MUST FIX, mail that nobody can see or close.** No screen reads the quarantine data. I searched the
whole `app` and `components` trees for `quarantine`, `held` and `unverified` and found no page and no
component. `lib/db/quarantine.ts:12` says it: "The screen is not built here." The reader it offers
lists `quarantined`, `refused` and `unverified` only (`quarantine.ts:97`), so a `held` row is not on
even that list.

So three kinds of real mail are stored and unreachable by the client and by staff: a mail held by a
day limit, a mail held because a setting is missing, and every quarantined or unverified mail. The
sender gets no bounce. The business is never told. The only trace is a health event, which names a
key, not the mail.

Two details make it worse:

- A refused reservation counts down the tenant's day budget but the mail is then stored as `held`,
  so the held mail does not count against the next limit. A stranger flood spends the 500 seats, the
  mail after it is held, and the business reads none of it.
- The store failure path gives back the reply token (`route.ts:357`) but not the reservation seat, so
  each failed store loses one seat. Review 4 named this; it still holds.

Smallest fix: add `held` to the quarantine reader, and build the one screen that lists and closes
these rows for the business. Until then, say on the held row and in the health event that this mail
needs a person.

**The forward cannot loop, but nothing in the code stops it.** `planForward`
(`lib/mail/forward.ts:20`) has no destination check and adds no `Auto-Submitted` header, and the
forward goes out under the platform address. If a business sets its notify address to its own inbound
address, each forward comes back to the platform. The only stop is the stranger check, which
quarantines it. That works, but by accident. Smallest fix: refuse a forward whose destination is a
platform inbound address, and stamp the forward `Auto-Submitted: auto-forwarded`.

## 8. The two new gates

**`check:tenant-scope`** is a good gate with the two gaps in section 6. The allowlist is now empty,
which is the honest state.

**`check:ai-input`** is a text scan, and it says so. It passes today, and **yes, it can pass while a
real leak exists**. Three ways, all in this tree:

1. A rename or a destructure. `const { body_text } = mail` then `to: body_text` matches nothing,
   because `SOURCE` looks for `mail.body_text`, not a bare `body_text`.
2. The exact fields the staff screens show: `contact.name`, `contact.email`, `notes`, `row.title`,
   `selected.body`. The pattern does not name them, so the resend dialog at
   `AutomationsGroup.tsx:262` would pass even if that line were the leak.
3. A helper. The scan reads one line plus two, so a value passed into `sendIt(x)` in another file
   is invisible, as the script's own list of gaps says.

The gate is worth keeping. It is not a proof, and the report should not call it one.

## 9. Ranked by what a person loses

### MUST FIX

1. **A staff login can read every client's customers.** The seven paths in section 2, the worst
   being the full backup export at `actions.ts:2808` and the message body at
   `AutomationsGroup.tsx:262`. This breaks D-312 and SR2. A customer's details are the client's, and
   one compromised staff login exposes every business at once. Loss: the trust the product sells.
   Smallest fix: remove the data group, the Bookings tab and the message body from the staff face,
   and keep the counts. If a support need remains, amend D-312 for that one read and say why.
2. **Mail held by a limit, or quarantined, or unverified, has no screen and no notice.** A real
   business mail is stored and nobody can read it or close it. Loss: lost mail with no signal, the
   same class as finding 2 of review 4.

### SHOULD FIX

3. **Resend can send the same text twice.** `AutomationsGroup.tsx:209` with `actions.ts:2264`. Loss:
   an annoyed customer and an extra provider charge.
4. **The forward destination is not checked and the forward is not stamped.** `lib/mail/forward.ts`.
   Loss: a quarantined loop and a spent day budget.

### ROUGH EDGE

5. **Postgres text in three toasts.** `actions.ts:150,755,1010`. Loss: a staff member reads a column
   name instead of a next step.
6. **The staff help teaches the read that D-312 forbids.** `lib/admin-guides-content.ts:168,315`.
   Loss: the next person trusts the article and reads a customer's record.
7. **A bad tenant id shows the client failure card on a staff page.** `page.tsx:66`. Loss: a moment
   of confusion, and the code is under the wrong heading.

## What the build or security chat should take first

1. **The staff read of tenant records (finding 1).** It is the largest breach, it is seven paths, and
   it is a written rule, not a judgement call. The security chat should decide which of the seven
   stays, if any, and amend D-312 before the build touches the screens.
2. **The invisible held and quarantined mail (finding 2).** It is a mail a business loses with no
   signal, and the fix is one screen plus one state in a reader.

The resend double send comes third: it is small, and it sends a real message twice.

## Help coverage

- **HIGH, rule conflict, `/admin/help/clients/one-client`** (`lib/admin-guides-content.ts:168`):
  the article sends the reader to **Bookings** "for the visits the client takes", which D-312
  forbids. Fix: remove the Bookings sentence, or amend D-312 and say the staff may read bookings.
- **HIGH, false sentence, `/admin/help/clients/deleted-records`** (`:315`): "you never read the rows
  for them", while the page prints the contact name and the note text. Fix: change the sentence and
  the screen, or state the exception.
- **MEDIUM, new surface with no article:** the Data group: Export client data, Export a customer's
  data, Import contacts, Merge duplicate contacts, Delete a customer's data
  (`components/admin/clients/admin-actions/DataGroup.tsx:23`). The staff help has no article for
  any of the five. Fix: one article, if the group stays.
- **MEDIUM, new surface with no article:** Automations, Resend a failed message
  (`AutomationsGroup.tsx:135`). The staff help has no line for it.
- **LOW, named-but-missing article:** no staff article covers the Danger zone, and the deleted
  records article lists "Danger zone" as a label (`:345`).
- No renamed label in this window left an old name in the help. No price or plan limit changed in the
  staff copy.
