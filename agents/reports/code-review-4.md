# Code review 4, the day after the archive

Read only. No app code, commit or install was changed. Written 2026-12-13.
Scope: every commit on `main` after `439823c`, the last commit of review 3, up to and including `501477e`. That is 22 commits, all on 13 Dec 2026.

Method: `git show` for every commit, a full read of the new session, address,
guard, run id, archive, hand-creation, mail and quarantine files, a read of each
new test, the four checks, the new `check:tenant-scope` gate, and five new unit
test files run with `node --test`.

## The window

| Commit | What it did |
| --- | --- |
| `acd4126` | Closes three bypasses in the help stale-line guard. |
| `6bdc760` | Writes the admin help spec, and says no admin help route exists. |
| `85c7e6f` | Logs the support runbook and healthcare exclusion decisions. |
| `651b5b5` | Writes the deal archive rule and settles its two open questions. |
| `8a1fd1d` | Fits dialogs and error cards to every screen, 39 files. |
| `4e39bb4` | Records the screen fix evidence: shots and measurements. |
| `833ff2c` | Adds the prohibited data check to the build. |
| `bb87c8b` | Signs a member out, stops a named-account lock-out, adds one guard per public route, the health digest, and the trigger run id. |
| `f994b95` | Keeps one `check:prohibited` script line; touches contacts, dashboard, pipeline. |
| `0812859` | Records the tree, the business spec and review 1. |
| `72e1197` | Tightens the commit rules so a commit carries one chat's files. |
| `a470928` | Gives the staff screens their own help centre, `/admin/help`. |
| `46589f2` | Pictures the busiest staff articles and checks them. |
| `4eb500b` | Seeds the empty staff screens and pictures their articles. |
| `c8c4b53` | Adds a lead and a deal by hand; moves `RowNavigator` to `components/shared/`. |
| `5c15891` | Matches the client guides to the lead and customer change. |
| `eb52fcd` | Links an archived person only while they still exist. |
| `88bd5a5` | Closes the four session and retry bypasses found in `bb87c8b`. |
| `249cda0` | Adds the tenant-scope check; scopes the trigger run lookup and updates. |
| `1250cf9` | Sends a forwarded mail through the one send path. |
| `9334b27` | Shows an unverified mail on the quarantine list. |
| `501477e` | The security video check report. |

## Checks on the current tree

| Check | Result |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run test:rls` | exit 0, `RESULT PASS` |
| `npm run check:decisions` | **exit 1**, missing ids D-396 to D-403 |
| `npm run check:help` | exit 0, 40 client articles, 10 admin articles, 123 addresses, 60 pictures |
| `npm run check:prohibited` | exit 0, 50 copy files, 0 findings |
| `npm run check:tenant-scope` | exit 0, 311 reads, 280 filtered, 12 RLS, 12 written reason, 7 allowlisted, 0 findings |
| `node --test` on the 5 new session, address, guard and run-id files | 17 of 17 pass |

`npm run build` was not run. The dev server was not up during this review.

One caution: the working tree held 52 modified or untracked paths from the
build chat while these checks ran. The numbers describe that tree, not a clean
`main`.

---

## 1. Session and guard, `88bd5a5`

### What the change does

- `lib/auth/session.ts:39` adds `sessionIsRevoked`, which reads the
  `session_id` claim and asks `session_is_active`. It runs in the client
  loader, the business choice and the admin loader, after `getUser()` and
  before any profile or tenant read.
- `lib/http/address.ts` collapses IPv4, IPv6, port, zone and case forms to one
  key. `resolveClientIp`, `resolveTrustedAddress` and the sign-in `normalize`
  all use it.
- `lib/http/guarded-routes.ts` matches a path whatever the method, and
  `requestNeedsDeclaredSize` makes a body-carrying method declare a size.
- `lib/n8n/run-id.ts` derives the run id from tenant, module, event, subject
  and a 10-minute bucket, so a retry names the same row.

### Does each test prove the claim

`tests/session-revoke-coverage.test.mjs` does not run a request. It reads
`proxy.ts` and `lib/auth/session.ts` and asserts that a call named
`sessionIsRevoked(supabase)` appears between two other strings. That would
pass if the call sat inside an `if (false)` branch, or if the helper always
returned true. It proves the wiring exists, nothing about behaviour.

`tests/session-claims.test.mjs` is sound. It calls the real functions and
checks the value, the flags and five malformed tokens.

`tests/address-key.test.mjs` proves the collapsing well, with one gap. Its last
test greps source text: it asserts that `ip: canonicalAddress(input.ip)` is
present. If someone deleted the pair count in `readSignInAttemptState` and
kept only the email count, every assertion in that file would still pass. No
test signs in five times with five spellings of one address and asserts the
sixth is refused.

`tests/guarded-method.test.mjs` proves the pure functions well, including the
page-route POST case. The last test is a source check that the proxy passes
`request.method`, which is fair because the proxy is hard to call in a test.

`tests/trigger-run-id.test.mjs` proves determinism and that a different event
gives a different id. It does not prove the claim that matters: that a second
call does not POST. That branch is asserted as a string,
`if (opened.alreadyDone) return { delivered: true`, not exercised.

### The finding this area hides

**MUST FIX, silent loss of a customer message.**
`lib/n8n/triggers.ts:235` to `:241` sets the bucket for a contact event to the
current clock bucket, 10 minutes wide. `lib/n8n/client.ts:93` treats an
existing run that is not `failed` as done, and `:138` answers
`{ delivered: true }`.

So a second inquiry, a second missed call or a second new contact from the same
person inside the same 10 minutes opens no run, sends nothing, and is reported
to the caller as delivered. The telephony route then marks that call
processed. The person gets no text back, and nothing records that it did not
go. The same branch also blocks the event forever if the first run was left
`open` by a crash, because only `failed` is retried.

The smallest fix: key the run on the row that caused it (the call id or the
message id) instead of a clock bucket, or return `delivered: false` with a
health event when this call did not post, so the caller knows.

### Also in this area, worth a note

`lib/http/client-address.ts:22` returns `"unknown"` when neither
`x-vercel-id` nor `x-real-ip` is present. On a host that is not Vercel and has
no proxy header, every caller in the world shares one budget per route:
60 requests a minute for all telephony, 20 a minute for all booking queue
traffic, 60 a minute for all client previews. One busy business can stop
another. This is a deploy-shape risk, not an attack.

---

## 2. Tenant scope, `249cda0`

`scripts/check-tenant-scope.mjs` reads every server action, every `app/api`
route and every `lib/db` function, then decides each table read is held by a
tenant filter, a one-business RLS policy, or a written reason. The allowlist
counts matches, so a new read in the same file fails the gate.

It passes on today's tree: 311 reads, 0 findings. That is a real gate.

A later commit, `4f0b9a9`, adds `tests/tenant-scope.test.mjs`, which runs the
script against a fixture with one held read and one bare read and asserts that
only the bare one is named with its line. That is the right kind of proof for a
text gate: it fails if the scan stops reporting.

What it does not prove:

- It is a text scan. A read inside a helper the scan does not visit (a file
  outside `lib/db`, `app/api` and the `use server` set) is invisible. The
  trigger module is covered by a special case, so the next such module needs
  one too.
- A filter on `tenant_id` proves the query is scoped. It does not prove the
  value came from the session. `createOpportunity` and friends take
  `tenantId` as an argument, and the caller supplies it. The gate cannot see
  that the caller read it from `session.tenant.id`.
- "A written reason" is a comment near the call. A wrong reason passes.

The `lib/n8n/client.ts` fix itself is right: the run lookup, the reopen and the
failure update now all carry `tenant_id`. The unique index on `run_id` is
global, but the id is a hash of the tenant, so that is not a collision risk in
practice.

---

## 3. Hand creation, `c8c4b53`

### The three-word answer

`lib/leads.ts` adds `leadAddOutcome`. It turns any unknown or partial action
answer into `refused`, so the panel cannot close on anything but `created`.
`AddLeadDialog` checks `outcome.status !== "created"` before `setOpen(false)`.
That is the right shape, and it fixes a real lie: the old action answered
`{ error: null }` with no lead, and the panel closed.

### The deal picker and the row navigator

`components/shared/RowNavigator.tsx` moves out of the admin folder and is now
used by the Leads table and the admin Clients table. It handles click and Enter
on `[data-row-href]` and ignores controls inside the row.

Gaps:
- A click that ends a text selection inside a row still navigates. Selecting a
  phone number to copy opens the record.
- A modifier click (Ctrl, Cmd, Shift) or a middle click pushes the route in the
  same tab instead of opening a new one.
- The wrapper is a plain `div`. The focus stop is on the row in `DataTable`,
  so Enter works only if that row also has the key handler. It does not; the
  handler is on the wrapper, and a key event on a focused row bubbles to it.
  That works today, but it depends on the row staying inside the wrapper.

### Does the test prove the claim

No. `tests/lead-row-link.test.mjs` is 29 lines of `readFileSync` and
`assert.match`. Every test would pass with `RowNavigator` broken at runtime:
delete both handlers and the strings it looks for still exist. It does not
render the table, click a row, or press Enter.

`tests/deal-by-hand.test.mjs` has one real test, and it calls
`createOpportunity` from `lib/db` directly. It never calls
`createOpportunityAction`, so the role check, the module gate, the Zod schema
and the `NOT_SAVED` mapping are untested. Its other two tests are regex checks
on the dialog and the picker.

`tests/lead-add-by-hand.test.mjs` has one real database test. The "submit
refuses and returns" test asserts the order of two strings in the source. It
passes if the refusal branch never runs, as long as it is written above the
close.

### A write that can run twice

`components/client/OpportunityDialog.tsx` has no in-flight guard beyond
`disabled={pending}`, which applies after the next render. A fast double click
can call `createOpportunityAction` twice and make two cards. The same is true
of `AddLeadDialog`. The server has no idempotency key for either.

---

## 4. Archive person link, `eb52fcd`

`archivePerson` is a good small function: a failed contact read claims nothing,
a missing person keeps the name and gets a note, a live person gets the link.
The page makes one extra read and passes a set.

### The fix misses the delete a client uses

`lib/db/contacts.ts:106` to `:118`, `listContactNames`, filters `tenant_id`
and `id` but not `deleted_at`. The app's own delete is a soft delete
(`setContactDeleted` at `:475`), and `getContact` excludes deleted rows, so the
contact page answers 404.

So when a manager deletes a person who has an archived deal, the archive page
still shows a link, and the link opens a 404. The note
"Removed from your contacts." never appears for that case. The fix covers only
the admin purge, which is a hard delete.

Smallest fix: add `.is("deleted_at", null)` to `listContactNames`. The name in
the archive row is a copy, so it still shows.

### Does the test prove the claim

Partly. The pure function tests are good. The database half removes the person
with `service.from("contacts").delete()`, a hard delete with the service role.
That is the purge path, not the path a person takes in the app, so it passes
while the soft-delete case stays broken. Its last test reads the page source
and asserts a regex.

---

## 5. Mail and quarantine, `1250cf9` and `9334b27`

The forward path is well built: one send path, a message key of
`forward:<provider id>`, and a failed send writes a health event and a failed
outbox row.

**MUST FIX, a forwarded mail can be lost with no retry.**
`app/api/mail/inbound/route.ts:370` sends only when the stored row is
`forwarded` and not a duplicate. On a failed delivery, `:372` sets
`delivery = "failed"`, the row keeps the state `forwarded`, and the handler
returns 200. A provider retry then hits the duplicate branch and sends nothing,
because `!stored.data.duplicate` is false. So one transient send failure ends
the mail: the business never sees it, and the row reads as forwarded.

The smallest fix: on a failed delivery, record a state that is not
`forwarded` (held or failed) and let a retry attempt delivery when no outbox
row exists for the message key.

`close_quarantine_row` takes `p_closed_by` from the caller and does not check
that the member belongs to the tenant. Only the service role can call it, so
this is a data-integrity note, not an open hole.

---

## 6. New findings, ranked by what a person loses

### MUST FIX

1. **A second contact event inside 10 minutes sends nothing and reports
   delivered.** `lib/n8n/triggers.ts:235` and `lib/n8n/client.ts:93,138`. A
   customer gets no reply and the app believes it sent one.

2. **A forwarded mail that fails to send is never retried.**
   `app/api/mail/inbound/route.ts:370` to `:375`. The business never sees the
   mail, and the row says forwarded.

3. **The archive link is still dead for a person the client deleted.**
   `lib/db/contacts.ts:106` to `:118` with `app/(client)/pipeline/archive/page.tsx:75`.
   A manager clicks a name and gets a 404.

4. **`check:decisions` fails on `main`.** `DECISIONS.md:4820` is D-404, and
   D-396 to D-403 do not exist. `npm run check:decisions` exits 1. Every build
   after this one starts with a red gate. Renumber D-404 to D-396, or restore
   the missing entries.

### SHOULD FIX

5. **A timed-out action can still write.** `lib/http/action-guard.ts:62` races
   the action against a deadline. The action keeps running after the refusal.
   A team message can be posted while the sender is told it timed out, and a
   retry posts it twice. Do not put a clock on the write itself.

6. **Every caller shares one budget on a host without a trusted address
   header.** `lib/http/client-address.ts:22`. One business can use up the
   telephony, booking queue or preview budget for all businesses.

7. **A double click can make two cards or two leads.**
   `components/client/OpportunityDialog.tsx` and
   `components/client/AddLeadDialog.tsx`. No in-flight guard and no
   idempotency key on the server.

### ROUGH EDGE

8. **Row navigation ignores modifier clicks and text selection.**
   `components/shared/RowNavigator.tsx:25` to `:36`. Ctrl-click does not open a
   new tab, and selecting text inside a row opens the record.

9. **Admin page failures lost the error code.** `8a1fd1d` replaced
   `ErrorBox showCode` with `AdminPageFailure` on every admin page. If that
   component does not print the code for the admin, the admin loses the one
   thing the code was for. I did not open a page to check.

## 7. Three commits that landed during this review

These came in on `main` after I fixed the window, so they are reviewed here at
a glance, not in depth. The next review starts after `ec3b809`.

- `4f0b9a9 Hold an inbound mail at the three day limits`. Adds
  `lib/mail/inbound-limits.ts`, one database function that counts the business,
  the sender and the whole platform, and a held state with the key that stopped
  the mail. A missing setting holds the mail, which is the safe default. The
  route now asks for a place before it stores a forwarded mail.
  Two notes. A refusal holds the mail, so a limit stops a real customer mail as
  well as a flood; that is the rule, and the held row names the key. A
  reservation is spent before the row is stored, and a failed store does not
give it back, so one budget place is lost per failed store. Finding 2 above
  still stands: a failed forward is still stored as `forwarded` with a 200 and
  no retry.
- `4de7185 help: check each named label against the screen that holds it`.
  Adds `scripts/check-help-labels.ts` and a small guides edit. It is a new
  gate, and `npm run check:help` passes with it.
- `ec3b809 Record which mail rules now have a proof`. Docs only.

## Tests that prove less than they claim

| Test | What it really proves |
| --- | --- |
| `tests/lead-row-link.test.mjs` | That some strings exist in two files. Passes with the navigator broken. |
| `tests/deal-by-hand.test.mjs` | A `lib/db` write. Not the action, not the role check, not the dialog. |
| `tests/lead-add-by-hand.test.mjs` | One `lib/db` write, one outcome function. The close-order test is a string order. |
| `tests/archive-removed-person.test.mjs` | The purge path only. The soft delete a client uses is untested, and broken. |
| `tests/address-key.test.mjs` | The canonical key, well. The last test greps source, so dropping the pair count would still pass. |
| `tests/session-revoke-coverage.test.mjs` | That the call is written in three functions. Not that it refuses anything. |
| `tests/trigger-run-id.test.mjs` | Determinism of the id. Not that a retry avoids the second POST. |
| `tests/mail-quarantine-unverified.test.mjs` | The list and the close. The inbound route that writes `unverified` is not exercised. |
| `tests/guarded-method.test.mjs` | The pure rules, well. The proxy wiring is a source check. |

## Help coverage

- New copy on the archive page, "Removed from your contacts."
  (`lib/db/opportunity-archive.ts:71`), has no sentence in
  `lib/guides-content.ts`. The board article names **Archived deals** at
  `:2209` and `:2240` but not this note. Low severity, one line to add.
- **Add a lead by hand** exists at `lib/guides-content.ts:783` and `5c15891`
  updated it for the new panel. No gap.
- The admin help centre has 10 articles and `check:help` passes. No gap.
- The deal dialog gained a required-person error and a company link note. The
  pipeline article does not mention that a deal needs a person. Low severity.
- No renamed surface in this window left an old name in the help.

## What the build chat should take first

1. The trigger dedupe. It is the only finding where a customer is told nothing
   and the app says it worked.
2. The forward retry. A business loses mail with no signal.
3. The archive link for a soft-deleted person. It is a two-line fix in
   `listContactNames`, and it completes the batch that `eb52fcd` started.
4. The red `check:decisions` gate. It blocks every later build.
