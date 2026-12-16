# Code review 3, the help batch and the deal archive

Read only. No app code, commit or install was changed. Written 2026-12-13.
Scope: the four commits after the baseline, `51809c4`, `d88d7eb`, `e7092ed` and
`439823c`. His 17 earlier commits stay as they are.
Method: `git show` for each commit, `git diff 837be8f..439823c`, a read of the
new SQL, page, db module and tests, a probe of the stale-line guard, and four
checks.

Checks on the current tree:

| check | result |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run test:rls` | exit 0, RESULT PASS |
| `npm run check:decisions` | exit 0, 389 entries, highest D-389 |
| `npm run check:help` | exit 0, 39 articles, 12 topics, 12 not-built sentences, 1 of 1 exemption used |

`npm run build` was not run. The dev server is up.

---

## 1. The archive

### Where the trigger fires

`supabase/migrations/20261211001100_opportunity_archive.sql:73` adds
`before delete on public.opportunities for each row`.

- A single delete fires it. The lead paths run
  `delete from public.opportunities where contact_id = p_contact_id`, so every
  deal of that person is archived one row at a time.
- A bulk delete fires it. `public.delete_pipeline` at
  `20261209000200_pipeline_delete_order.sql:32` runs
  `delete from public.opportunities where pipeline_id = p_pipeline_id`. The
  trigger is `for each row`, so each card is archived.
- A cascade fires it. Postgres fires row triggers on rows removed by
  `on delete cascade`. `opportunities.contact_id` is
  `references public.contacts (id) on delete cascade`, so the admin path
  `delete_tenant_customer_data` (`lib/db/admin-contacts.ts:322`) deletes the
  contact, the cascade removes the deals, and the trigger archives them.
- It writes in the same transaction. A trigger cannot commit alone and an error
  in it aborts the whole delete. So a delete cannot land without its archive
  row.

The one path that skips the trigger is a direct `truncate opportunities` or a
`drop`. No app code runs either. A trigger that is disabled also skips.

### Can a client write the archive

No.

- `:31` turns on row level security.
- `:35` adds one policy, `for select`, gated on
  `tenant_id = public.app_current_tenant_id()`.
- `:39` to `:41` revoke all from `public` and `anon`, revoke insert, update and
  delete from `authenticated`, and grant select only to `authenticated`.
- There is no insert or update policy, so a write is refused twice.

### Can a client read another tenant's row

No. The policy uses `app_current_tenant_id()`, defined at
`20261129000000_membership_choice_gate.sql:42`. It returns the stored
`active_tenant_id` only when the caller has an unsuspended membership in that
same tenant. A client cannot point it at a tenant they do not belong to.
`listArchivedDeals` also filters `.eq("tenant_id", tenantId)` with the session
tenant, and the page reads through the user client, so RLS applies twice.

### Is the function safe from a caller swap

Yes. `:47` marks it `security definer` and `:48` sets
`search_path = public`, so the caller cannot redirect the table names. The
owner of the function is the migration role, which bypasses RLS, so the insert
succeeds even though a client has no insert right.

### Is the actor the signed-in person

Yes. `archived_by` is `auth.uid()` and `archived_by_role` is
`app_current_role()`. Both read the request JWT claim that PostgREST sets. A
client cannot set either value. A service-role call has no JWT, so its row
would have a null actor; the app path uses the user client, and the passing test
asserts `archived_by = userId` and `archived_by_role = client_admin`.

### Can a caller make the archive lie

No. `row` is `to_jsonb(old)`, the real deleted row. `stage_name` and
`contact_name` are read from the real tables in the same statement.

### The one soft spot

`opportunity_archive.tenant_id` is `on delete cascade` (`:8`). If the platform
ever hard deletes a tenant row, the cascade removes the opportunities, the
trigger inserts archive rows that point at the tenant being removed, and the
foreign key check at the end of the statement can fail. The delete would fail,
it would not lose a deal. No app path deletes a tenant today.

## 2. The archive page

- Role: `app/(client)/pipeline/archive/page.tsx:54` calls
  `if (!can(role, "settings.write")) notFound();`. `client_user` has only
  `contacts.write` and `messages.send` (`lib/auth/roles.ts:21`). A Member who
  types the address gets a 404, not the page. The button on the Pipeline page
  (`app/(client)/pipeline/page.tsx:126`) uses the same test, so the press and
  the page agree.
- Paging: `PAGE_SIZE = 50`, `range(offset, offset + limit - 1)`, a `Pagination`
  control and a "Showing x to y of z" line.
- Count: `count: "exact"` on the tenant-filtered query, so the total is the
  tenant's rows, not every tenant's.
- Feature gate: `requireFeatureEnabled(tenant.id, "core_crm", "pipeline")` at
  `:55`, which 404s when the module feature is off.

## 3. D-389 and the two copy lines

Correct.

- `DECISIONS.md` gains D-389 once, before `## Corrections`.
- `git diff 837be8f..439823c -- DECISIONS.md` shows no removed line. The entry
  is appended, not edited.
- The Outcome line records the copy flag in plain words: "the empty and failure
  lines on the Last test card have no spec row". That is the right place, and
  it does not claim riv's approval. Status stays `pending riv`.
- `check:decisions` warns that 4 entries follow a higher id, first at line 3891
  (D-311). The warning is older than this batch and no line was removed here.

## 4. The stale-line guard

The guard reads at `scripts/check-help.ts:201` and `:223`. It fails a sentence
that says a thing is missing when the sentence names a live route, a sidebar
label, or the article's own live route.

I ran the real functions against four shapes, plus a control:

```
control, same line:     caught=true
line break inside:      caught=false
lowercase label:        caught=false
table cell:             caught=false
fenced block:           caught=false
```

So it passes three sentences it should fail:

1. A line break inside the sentence. `There is no\nCompanies page.` splits into
   `There is no` (no trailing space, so no shape match) and `Companies page.`
   (no shape). The guard reads each line alone at `:204`.
2. A different casing. `There is no companies page.` matches the shape but not
   the label, because the regex at `:231` has no `i` flag and the nav label is
   `Companies`.
3. A route or label in a table cell. `:209` skips every line that starts with
   `|`, and a fenced block is skipped too.

The fenced and table skips are deliberate, but they are also a hole: a table is
a normal place to list what is not built. A client could read a stale sentence
and the gate still prints pass.

## 5. The test message finish

- Tenant scope: `lib/db/messages.ts` `getLastTestMessage` filters
  `.eq("tenant_id", tenantId)` and `.eq("is_test", true)`, then takes one row.
  The page passes `tenant.id` from the session. Cross-tenant read is not
  possible.
- Failed read still renders: the page tests `last && !last.ok` at
  `app/(client)/settings/test-message/page.tsx:67` and shows "The last test
  could not be read. Send a new one." So a read error does not blank the card.
- A stored error is text, not HTML: the error goes through
  `{last.data.provider_error ?? ...}` at `:83`. React escapes it. There is no
  `dangerouslySetInnerHTML` on the page. A value such as `<b>x</b>` shows as
  characters.

Soft spot: `:24` sets `last` to `null` when `supabase` is null, so a missing
config shows "No test has been sent yet". That is a false statement, not an
error line.

## 6. The small things

- `npm run check:prohibited` does not exist. `package.json` has no such script,
  and T-143 is still open at `agents/tasks.md:164`. Any note that says this gate
  passed is false.
- Style and safety in the four diffs: no AI attribution, no literal em-dash
  (the one hit is the escape sequence for the dash inside the check itself), no secret
  value, no `px` length in the new TS.
- The working tree has 152 paths (`git status` count): 96 modified, 53 untracked
  entries, 2 deleted. Grouped:
  - Inbound mail set, ours: `lib/mail/address|checks|headers|quarantine.ts`,
    `lib/db/mail.ts`, `lib/db/mail-senders.ts`, `lib/db/quarantine.ts`,
    `app/api/mail/`, `lib/http/`, migrations `20261211000100` to
    `20261211000700`, `proxy.ts`, and the `tests/mail-*`, `tests/request-*`
    files.
  - Login and session set, ours: `lib/auth/login-attempts.ts`,
    `lib/auth/session-security.ts`, `lib/auth/actions.ts`,
    `lib/db/request-attempts.ts`, `tests/login-*`, `tests/session-*`,
    `tests/telephony-webhook.test.mjs`, `tests/turnstile-missing-key.test.mjs`.
  - Admin surface: 13 files under `app/(admin)/`, 12 under `components/admin/`,
    `lib/db/admin-contacts.ts`, `lib/db/tenant-export.ts`.
  - Client surface: 14 under `app/(client)/`, 8 under `components/client/`,
    5 under `components/shared/`, `lib/db/dashboard.ts`, `follow-up.ts`,
    `opportunities.ts`, `pipeline.ts`, `lib/guides-content.ts`.
  - Integrations: `lib/n8n/`, `lib/oauth/`, `app/api/n8n/`, `app/api/oauth/`,
    `app/api/webhooks/telephony/route.ts`.
  - Reports and specs: 11 under `agents/reports/`, 4 under `agents/specs/`,
    `agents/decisions-one.txt`.
  - Help pictures: 3 folders under `public/help/`.
  - Scratch: `scripts/tmp-shots.mjs`, `scripts/tmp-shots2.mjs`,
    `scripts/tmp-shots3.mjs`.
  - Package and config: `package.json`, `package-lock.json`.
  - Deleted, not by him: `components/client/ContactCreatePanel.tsx`,
    `lib/n8n/auth.ts`.
  - `DECISIONS.md` is modified in the tree, not committed.
- No comment or file-header problem in the new files. No px, no gradient, no
  emoji icon.

---

## Findings

### MUST FIX

1. `scripts/check-help.ts:204`, `:209`, `:231`. The stale-line guard passes a
   sentence when it wraps a line, when a label has different casing, or when it
   sits in a table cell. A client could read "There is no Companies page" and
   the gate prints pass. Fix: join wrapped lines before splitting, test labels
   with the `i` flag, and scan table cells.

### SHOULD FIX

2. `lib/db/opportunity-archive.ts:48`. The search escapes `%`, `_` and `,` but
   not `(` or `)`. A client who types a bracket makes PostgREST reject the
   filter, and the page shows a load failure. Fix: strip or escape brackets
   before `.or()`.
3. `app/(client)/settings/test-message/page.tsx:24`. A missing Supabase config
   shows "No test has been sent yet", which is not true. Fix: show the read
   failure line when the client is null.
4. `app/(client)/pipeline/archive/page.tsx:98`. The person links to
   `/contacts/{id}`. The admin path `delete_tenant_customer_data` hard deletes
   the contact, so an archived row can point at a contact that is gone. Fix:
   show plain text when the contact no longer exists, or keep a contact
   tombstone.
5. `tests/opportunity-archive.test.mjs`. There is no test that an authenticated
   client cannot insert or update the archive, and none for the pipeline-delete
   path. Fix: add both. The RLS is correct in the SQL, but the test does not
   prove it.
6. `supabase/migrations/20261211001100_opportunity_archive.sql:8`. The tenant
   cascade can make a future hard tenant delete fail, because the trigger
   inserts new archive rows during that same cascade. No app path does this
   today. Fix: decide now, or make the archive tenant key `on delete set null`
   with no tenant filter.
7. `package.json`, `agents/tasks.md:164`. There is no `check:prohibited` script
   and T-143 is open. Fix: build the gate or stop citing it as passed.

### LOOKS FINE

- Trigger on every delete path: one row, a bulk pipeline delete, an FK cascade,
  and the same transaction.
- RLS, grants and the read-only design of `opportunity_archive`.
- `security definer` with a fixed `search_path`, and the actor from
  `auth.uid()`.
- The archive page role test, feature gate, paging and tenant count.
- D-389 appended, with the copy flag recorded and no riv claim.
- Test message tenant scope, the failed-read line, and the escaped error text.
- Help coverage for the new archive: the pipeline article names
  **Archived deals** and the route `/pipeline/archive` at
  `lib/guides-content.ts:2152` and `:2155`.
- Typecheck, RLS and decisions checks.

## Help coverage

`check:help` passes at 39 articles and 12 topics. The five stale claims in the
baseline are gone, the Companies article exists, and every client route has an
article. The guard's holes above are the only help risk in this batch. No new
client screen from these four commits lacks an article.

## Closing

- MUST FIX: the stale-line guard's three bypasses.
- A deal cannot be lost by any app delete path now, because the trigger writes
  in the same transaction. A direct truncate or a disabled trigger is the only
  way past it.
- A client cannot reach another tenant's archived row. RLS and the query filter
  both hold.
- 152 uncommitted paths: the inbound mail set, login and session work, admin and
  client surfaces, integrations, reports and specs, help pictures, three
  `scripts/tmp-shots*.mjs` scratch files, and two deleted files.
- For benny: apply the archive migration everywhere before the next deploy; the
  guard fix; the tenant cascade choice; whether an archived row should survive a
  purged contact with a dead link; and the missing `check:prohibited` gate.
