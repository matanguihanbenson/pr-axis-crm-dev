# Agent changes baseline

Read only. No app code, commit or install was changed. Written 2026-12-13.
Scope: every commit after `f15941b`, plus the uncommitted tree.
Method: `git fetch --all`, `git branch -a`, `git stash list`, `git log --all`,
`git show` for each commit, `git diff` of the working tree, `npm run typecheck`
(exit 0), `npm run check:help` (exit 0).

## The shape

- 17 commits after `f15941b`. All are benny's (`matanguihanbenson`), 12/12/2026.
- 101 different files in those commits.
- `stash list` is empty. There is one branch, `main`, and one remote branch, `origin/main`.
- The last 10 commits are NOT pushed. `origin/main` stops at `27425e5`.
  A pull from another computer cannot show them.
- The working tree holds 145 uncommitted paths. They are our chats' work, not his.

## His work, do not undo

### Leads: one lead, or a selection (`e6ac4a1`, `97b8915`, `688587c`, `fe02a79`)
Files: `app/(client)/leads/actions.ts`, `app/(client)/leads/page.tsx`,
`app/(client)/leads/[id]/page.tsx`, `components/client/LeadActions.tsx`,
`components/client/LeadBulkActions.tsx`, `components/client/AddLeadDialog.tsx`,
`lib/db/leads.ts`, `lib/leads.ts`, `lib/toast.ts`, three migrations,
`tests/lead-actions.test.mjs`, `tests/leads-fixes.test.mjs`, `tests/lead-copy.test.mjs`.
A client picks one lead or several, presses Mark won, Mark lost, Set later or Edit,
and now the lead changes state with a confirm, a won date, a lost reason or a
revisit date, and a toast.
A client presses Add lead and now gets a new lead from a panel on the Leads page.

### Companies and Add person (`27425e5`, `8afd09d`)
Files: `app/(client)/companies/page.tsx`, `app/(client)/companies/[id]/page.tsx`,
`app/(client)/companies/actions.ts`, `components/client/AddPersonDialog.tsx`,
`components/client/CompanyEditDialog.tsx`, `lib/db/companies.ts`, `lib/companies.ts`,
`lib/people.ts`, `tests/companies.test.mjs`.
A client opens Companies and now sees every company with its people count.
A client opens one company and now sees its people and one Edit press.
A client presses Add person on Contacts and now gets one person with the same
duplicate rule as Add lead.

### Activity pagination (`8afd09d`, `fe02a79`)
Files: `components/shared/ActivityFeed.tsx` (moved), `lib/activity-cursor.ts`,
`app/(client)/companies/[id]/page.tsx`, `app/(client)/contacts/[id]/page.tsx`,
`app/(client)/leads/[id]/page.tsx`, `lib/db/contacts.ts`.
A client scrolls a long history and now gets stable pages of 50.

### Pipeline and pickers (`688587c`, `a36bcb3`, `837be8f`, `fe02a79`)
Files: `components/client/PipelineView.tsx`, `components/client/OpportunityDialog.tsx`,
`components/shared/SearchablePicker.tsx`, `components/ui/PhoneInput.tsx`,
`components/ui/Input.tsx`, `app/(client)/pipeline/*`, `lib/db/companies.ts`,
`lib/db/contacts.ts`, `lib/db/opportunities.ts`, `components/booking/BookingForm.tsx`.
A client works the board and now closes a lead from the card with the same Won,
Lost and Later dialogs, and sees open leads only.
A client types a country code in a phone field and now gets a split phone field.
A client picks a contact or a company in a deal and now gets a search on demand.

### Help page (`989d598`, `88cbf4a`, `884ce6d`, `593d9e4`, `2b7f825`, `c969953`, `85a9ed9`)
Files: `features/help/components/HelpTree.tsx`, `HelpFrame.tsx`, `HelpRail.tsx`,
`HelpStepPlayer.tsx`, `app/(client)/support/guides/[...slug]/page.tsx`,
`lib/guides-content.ts`, `scripts/check-help.ts`, `agents/rules/help-page.md`,
`public/help/leads/win-a-lead/*.png`.
A client opens Help and now gets a sticky tree with its own scroll, a tick
column, a right rail for Related, article order in Previous and Next, a step
player with screenshots, and articles that match the shipped lead actions.

### Test message and setup (`4f5688f`)
Files: `app/(client)/settings/test-message/page.tsx` and `actions.ts`,
`components/client/TestMessageForm.tsx`, `components/client/SetupChecklist.tsx`,
`components/shared/ClientFailure.tsx`, `lib/mail/test-message.ts`, `lib/db/setup.ts`,
`app/(client)/settings/page.tsx`, `app/(client)/dashboard/page.tsx`,
`tests/test-message.test.mjs`, `tests/setup-checklist.test.mjs`.
A client opens Settings and now sends one test email to an address they type,
and sees a four step setup checklist that counts a sent test as done.

### Inbox and records (`0386ebb` and every commit)
`components/shared/NotificationsInbox.tsx`, `components/client/AppointmentMonth.tsx`.
A client reads the inbox and now gets one filter way, and an empty calendar
that puts its help line in place.
Every commit appends to `DECISIONS.md` and updates `agents/tasks.md`,
`agents/status.md`, `agents/decisions-one.txt`.

## Our stopped work, named apart

The paths named in the request are NOT uncommitted. All of them are tracked and
clean in the working tree, and benny committed them:

| path | commit |
| --- | --- |
| `features/help/components/HelpStepPlayer.tsx` | `85a9ed9` |
| `lib/guides-content.ts` | `85a9ed9`, then `884ce6d` |
| `app/(client)/support/guides/[...slug]/page.tsx` | `c969953`, `85a9ed9` |
| `scripts/check-help.ts` | `85a9ed9`, then `593d9e4` |
| `lib/mail/test-message.ts`, `app/(client)/settings/test-message/**`, `components/client/TestMessageForm.tsx`, `components/client/SetupChecklist.tsx`, `lib/db/setup.ts`, `tests/test-message.test.mjs` | `4f5688f` |

`scripts/tmp-capture*.mjs` and `scripts/tmp-verify*.mjs` do not exist on disk and
are not in git. So nothing half-done is left in those paths. A revert of his
commits would remove them.

The stopped work that IS uncommitted is the inbound mail set:
`lib/mail/address.ts`, `checks.ts`, `headers.ts`, `quarantine.ts`, `lib/db/mail.ts`,
`lib/db/mail-senders.ts`, `lib/db/quarantine.ts`, `app/api/mail/**`,
`lib/http/**`, seven migrations from `20261211000100` to `20261211000700`,
and their tests. It is not his. Do not commit it as his work.

## The collision list

Files his commits and our uncommitted tree both change:

1. `package.json` and `package-lock.json`
2. `agents/status.md`, `agents/tasks.md`
3. `components/client/OpportunityDialog.tsx`
4. `lib/db/opportunities.ts`
5. `app/(client)/pipeline/actions.ts`
6. `components/client/ContactForm.tsx`
7. `app/(client)/contacts/[id]/page.tsx`
8. `app/(client)/dashboard/page.tsx`
9. `app/(client)/settings/page.tsx`

What the collision does now, in one line each:

- `package.json`: he adds `lucide-react` sort order and test scripts; we add
  `test:test-message` and move `lucide-react`. Both sides touch the same block.
- `OpportunityDialog.tsx` and `pipeline/actions.ts` and `lib/db/opportunities.ts`:
  our tree deletes the Archive and "Delete permanently" presses and their actions.
  His `688587c` and `a36bcb3` edit the same dialog. A merge keeps one side only.
- `ContactForm.tsx` and `app/(client)/contacts/[id]/page.tsx`: his `27425e5`
  moved contact creation to Add person; our tree edits `ContactForm.tsx` and the
  contact page. Confirm our form still reaches a live action. Typecheck passes,
  so no broken import today.
- `app/(client)/dashboard/page.tsx`: his `4f5688f` took 48 lines out for the
  setup checklist; our tree rewrites the page (+73 lines).
- `app/(client)/settings/page.tsx`: he adds the test message row; we change 4 lines.
- `agents/status.md`, `agents/tasks.md`: both sides edit the same lists.
- `agents/reports/`: his tracked `ui-check-2.md` sits next to our untracked
  `ui-check-2/` folder, and our `ui-fix-3/` to `ui-fix-6/` folders are untracked.

## Risk pass

### MUST FIX

1. `lib/guides-content.ts:391` and `:398`. The article `setup/send-a-test-message`
   says "This step is not in the app yet" and "Only pr-axis can send it today".
   `4f5688f` shipped the screen at `/settings/test-message`. Fix: rewrite the
   article with the field, the press and the three failure lines.
2. `lib/guides-content.ts:1179` and `:1243`. Two articles say "There is no
   **Companies** page". `27425e5` shipped `/companies` and `/companies/[id]`.
   Fix: replace the notBuilt sentence in both.
3. `lib/guides-content.ts:1091` and `:1107`. The article says "there is no button
   to add a contact by hand" and "There is no add contact button on **Contacts**".
   `27425e5` shipped Add person. Fix: rewrite the article around Add person.
4. `lib/guides-content.ts:288`. The article says "Adding a lead by hand from the
   Leads page is coming". `e6ac4a1` shipped Add lead. Fix: delete that clause.
5. `lib/guides-content.ts`. No article names `/companies`. A new shipped page has
   no help. Fix: add one article under Contacts and companies for the company list.
6. `supabase/migrations/20261211000000_leads_review_fixes.sql:68` and `:142`, and
   `supabase/migrations/20261211000600_close_lead_note.sql:71`. Winning, losing
   or setting a lead later now runs `delete from public.opportunities where
   contact_id = p_contact_id`. The deal rows, their value and their stage history
   are gone, with no archive and no audit row for them. Our uncommitted tree also
   removes the Archive press, so a client cannot bring them back. Fix: decide with
   benny if a won lead keeps its deal, and if not, write the deal into the audit
   row before the delete.

### SHOULD FIX

1. `scripts/check-help.ts` passes (exit 0) while the five stale claims above are
   in the tree. It reads routes and labels only. Fix: make it fail when a
   `notBuilt` sentence names a route that exists.
2. `agents/decisions-one.txt:1-2` is a two line counter (`highest=385`,
   `lines=4776`), rewritten by 5 of his commits. It is scratch state in git.
   Fix: benny decides to keep it or ignore it.
3. `pr-axis-crm-toast-notification-spec.md` is a draft spec at the repo root and
   not under `agents/specs/`. Fix: move it, or say it is a root file on purpose.
4. The last 10 commits are local only. Fix: benny pushes when he is ready.

### LOOKS FINE

- Tenant scoping: every new reader and writer in `lib/db/companies.ts`,
  `lib/db/contacts.ts`, `lib/db/leads.ts`, `lib/db/setup.ts` and
  `lib/mail/test-message.ts` takes a `tenantId` and filters on it. Both SQL
  functions check `v_contact.tenant_id is distinct from v_tenant`.
- Secrets: no key or secret value in the 17 diffs. Only env var names in tests.
- `DECISIONS.md`: 17 entries appended, no line removed (`git diff` shows no `-` line).
- Attribution and dash: no AI attribution and no em-dash in his 17 messages or diffs.
- px: no `px` length in his TS or CSS. The two hits are a 1 px grid hairline and
  the check string for it, which is right for a divider.
- `close_lead` has a `drop function if exists` for the old 4 argument signature
  and a `create or replace` for the new one. That is a correct upgrade, not a break.
- `npm run typecheck` exits 0 on his commits plus our tree.

## What to tell the next chat

His work is 17 commits and 101 files, and 10 commits are not pushed. Do not
revert or rewrite his commits. The 9 files in the collision list are the only
places where a merge can lose work. The help text is the largest open item:
five articles describe screens that now exist.
