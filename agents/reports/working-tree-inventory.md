# Working tree inventory

Read only. Written 2026-12-13. No file was deleted, restored or committed, and no
app code was changed. The only new file is this report.

Snapshot: `git status --porcelain` at the start of this read, 13 Dec 2026.
**151 entries: 95 modified, 54 untracked, 2 deleted, plus `DECISIONS.md` inside
the 95.** The brief said 152. The tree is still moving while I read it: seven
`scripts/tmp-*` files appeared and were then deleted by another chat during this
read, and a new `D-391`, `lib/guides-content.ts` edit and two help picture
folders arrived near the end. The table below is the snapshot, and I say where a
row is newer than the rest.

Method: `git status`, `git diff`, `git diff -U0`, `git log`, `git show HEAD:`,
a read of every untracked source, migration, test, spec and report, and
`npm run typecheck`. The baseline report (`agents/reports/agent-changes-baseline.md`)
and review 3 (`agents/reports/code-review-3.md`) were read first.

## Who is who, and how I know

The tree is not one person's work. It is six streams, interleaved in the same
files:

| stream | the proof I used |
| --- | --- |
| **benny's, from another agent** | His 20 commits after `f15941b`, all `matanguihanbenson`. No path in this table is uncommitted benny work; his files appear here only where another stream edited them. |
| **leads/contacts lifecycle, another agent** | D-346, `riv approved 2026-12-10`, `agents/specs/leads-companies.md`. The diff removes `contacts.stage` everywhere and deletes the Archive and "Delete permanently" presses. |
| **security and session, another agent** | T-088 (SEC-101) and T-090 (SEC-103) are ticked at `agents/tasks.md:142` and `:144`. `agents/rules/mail.md` "Where each part lives" names `lib/http/*` exactly as the tree has it. |
| **inbound mail, another agent** | `agents/rules/mail.md` "Built as of 11 Dec 2026" lists each file and test name; the tree matches it. |
| **UI fixes, another agent** | `agents/reports/ui-fix-3.md`, `ui-fix-4.md`, `ui-fix-5.md` name their own files and their own captures. `ui-fix-6/` is pictures only. |
| **help chat, uncommitted** | `D-390` and `D-391` in the working `DECISIONS.md`, `agents/reports/dev-seed-data.md`, and `lib/guides-content.ts` + `public/help/` added during this read. |

Column meanings:

- **State**: modified, untracked, deleted.
- **Done?**: finished, half-done, abandoned, or evidence.
- **Client**: the one user-facing thing, or "nothing a client sees".
- **Needs**: the one gate before a commit; a test, a check, a help line, a decision.

## The 151 paths

### Records, reports and specs (19)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `DECISIONS.md` | modified | help chat's, uncommitted | finished | nothing a client sees | D-391 is appended above `## Corrections`. `check:decisions` must run again because D-391 arrived after my D-389 was committed. |
| `agents/decisions-one.txt` | modified | help chat's leftover | half-done | nothing a client sees | The counter says `highest=390`, but D-391 now exists. Regenerate it, or the watermark lies. |
| `agents/reports/agent-changes-baseline.md` | untracked | review chat's | finished | nothing a client sees | Commit with the review records. It is the map the user asked for last turn. |
| `agents/reports/code-review-1.md` | untracked | review chat's | finished | nothing a client sees | Commit with the review records. |
| `agents/reports/code-review-3.md` | untracked | review chat's | finished | nothing a client sees | Commit with the review records. Its MUST FIX (the stale-line guard) is still open in `scripts/check-help.ts`. |
| `agents/reports/dev-seed-data.md` | untracked | help chat's, uncommitted | finished | nothing a client sees | Commit with the help pictures. It lists dev rows to remove later, including ticket PR-1163. |
| `agents/reports/review-standing.md` | untracked | review chat's | finished | nothing a client sees | Commit with the review records. |
| `agents/reports/ui-check-2/` | untracked | ui chat's | evidence | nothing a client sees | 99 files: `measurements3.json`, `probes2.json`, `shots/`. Keep beside the UI batch, or delete once the batch is committed. |
| `agents/reports/ui-fix-3.md` | untracked | ui chat's | finished | nothing a client sees | Commit with the modal and popover width change it describes. |
| `agents/reports/ui-fix-3/` | untracked | ui chat's | evidence | nothing a client sees | 15 files of captures for the same change. Commit with the report. |
| `agents/reports/ui-fix-4.md` | untracked | ui chat's | finished | nothing a client sees | Commit with the admin tab and width change. |
| `agents/reports/ui-fix-4/` | untracked | ui chat's | evidence | nothing a client sees | 21 captures. Commit with the report. |
| `agents/reports/ui-fix-5.md` | untracked | ui chat's | finished | nothing a client sees | Commit with the failure-card change it describes. |
| `agents/reports/ui-fix-5/` | untracked | ui chat's | evidence | nothing a client sees | 103 captures. Commit with the report. |
| `agents/reports/ui-fix-6/` | untracked | ui chat's | evidence | nothing a client sees | Pictures only, no report. A short report is missing, or say the pictures stand alone. |
| `agents/specs/businesses.md` | untracked | another agent's, uncommitted | finished | nothing a client sees | Cites D-382 and D-383, and both exist. Status `pending riv`, so it can be committed as a proposal. |
| `agents/specs/phase-4-automations.md` | modified | mail chat's, uncommitted | finished | nothing a client sees | +381 lines: the wiring contract, the sender, the shared domain, the reply address, the client domain, receiving, what the client sees, and the test list. Commit with the mail set, not before it. |
| `agents/specs/prohibited-data.md` | untracked | another agent's, uncommitted | half-done | nothing a client sees | Cites **D-400, which does not exist** in `DECISIONS.md`. Write the decision or fix the cite. |
| `agents/specs/support-runbook.md` | untracked | another agent's, uncommitted | half-done | nothing a client sees | Cites **D-393, which does not exist**. Same gate. |

### Admin pages and admin components (25)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `app/(admin)/admin/account/password/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | The swap to `AdminPageFailure` is mechanical and typecheck passes. Needs one browser look at an admin error, then a commit with `AdminFailure.tsx`. |
| `app/(admin)/admin/account/two-factor/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/clients/[tenantId]/audit-log/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/clients/[tenantId]/deleted/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/clients/[tenantId]/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Also adds `min-w-0`. Same gate. |
| `app/(admin)/admin/clients/new/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/layout.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/notifications/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/profile/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/system/modules/[moduleId]/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/system/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Same gate. |
| `app/(admin)/admin/system/provider-setup/page.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Also adds `CopyButton`. Same gate. |
| `components/admin/AdminFailure.tsx` | untracked | ui chat's | finished | nothing a client sees | It is the new shared admin failure card, with `PageError` and `PanelError`. It must land before the 13 pages that import it, or the tree breaks. |
| `components/admin/clients/AdminActionsCard.tsx` | modified | ui chat's (fix 3) | finished | nothing a client sees | Width `520` becomes `32.5rem`. Commit with `Modal` and `Popover`. |
| `components/admin/clients/ClientDetailTabs.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | The seven-tab strip wraps below its column. Same admin commit. |
| `components/admin/clients/ConnectionsCard.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | One wrapping action row. Same admin commit. |
| `components/admin/clients/TenantDetailsView.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | The tab strip wraps on a phone. Same admin commit. |
| `components/admin/clients/admin-actions/ExportDataDialog.tsx` | modified | ui chat's (fix 3) | finished | nothing a client sees | Width in rem. Commit with `Modal`. |
| `components/admin/clients/admin-actions/ImportContactsDialog.tsx` | modified | ui chat's (fix 3) | finished | nothing a client sees | Width in rem, and the import summary copy moves into `importSummary`. Needs the lifecycle batch, because `lib/contact-import.ts` changes too. |
| `components/admin/clients/admin-actions/MergeContactsDialog.tsx` | modified | ui chat's (fix 3) | finished | nothing a client sees | Width in rem, and the `stage` field leaves the merge line. Needs the lifecycle batch. |
| `components/admin/system/AuditLogPanel.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Swap to `AdminPanelFailure`. Same admin commit. |
| `components/admin/system/ModuleSummaryCard.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Four numbers fit only at `lg`. Same admin commit. |
| `components/admin/system/ModulesPanel.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | Swap to `AdminPanelFailure`. Same admin commit. |
| `components/admin/system/SystemTabs.tsx` | modified | ui chat's (fix 4) | finished | nothing a client sees | The four tabs wrap. Same admin commit. |

### Client pages (14)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `app/(client)/booking/details/[id]/page.tsx` | modified | ui chat's (fix 5) | finished | A booking that fails to load now shows the shared client failure card | Commit with `ClientFailure` and the UI batch. |
| `app/(client)/contacts/[id]/edit/page.tsx` | modified | lifecycle agent's | finished | The edit rail no longer lists a stage | Commit with the lifecycle batch. The `listStages` read is gone. |
| `app/(client)/contacts/[id]/page.tsx` | modified | ui + lifecycle | finished | A contact page that fails says what failed and keeps the rest | Two changes in one file: `PageError`/`PanelError`, and the stage read removed. Stage it as one commit with the lifecycle batch, and say both facts. |
| `app/(client)/dashboard/page.tsx` | modified | ui + lifecycle | finished | The dashboard failure card is shared | Setup checklist kept; `stage` removed from the attention read. Same gate as the contact page. |
| `app/(client)/layout.tsx` | modified | ui chat's (fix 5) | finished | A client area failure is one card, not a logger per page | Commit with the UI batch. |
| `app/(client)/messages/actions.ts` | modified | security agent's | finished | A member who presses too fast reads one plain refusal | Replaced its own limiter with `guardAction`. Needs `tests/request-guard.test.mjs`, which exists. |
| `app/(client)/messages/page.tsx` | modified | ui chat's (fix 5) | finished | A failed messages read is one card | Commit with the UI batch. |
| `app/(client)/notifications/page.tsx` | modified | ui chat's (fix 5) | finished | A failed notifications read is one card | Same gate. |
| `app/(client)/pipeline/actions.ts` | modified | security + lifecycle | finished | The deal actions are behind one guard, and the archive presses are gone | Two streams in one file. The archive press removal is right, because `/pipeline/archive` now covers it. Needs the lifecycle commit, and a re-read against `439823c`. |
| `app/(client)/reviews/page.tsx` | modified | ui chat's (fix 5) | finished | A failed reviews read is one card, with no code shown to a client | Same gate. |
| `app/(client)/settings/page.tsx` | modified | ui chat's (fix 5) | finished | A failed settings read is one card | Same gate. |
| `app/(client)/support/[ticketId]/page.tsx` | modified | ui chat's (fix 5) | finished | A failed ticket read is one card | Same gate. |
| `app/(client)/support/new/page.tsx` | modified | ui chat's (fix 5) | finished | Same | Same gate. |
| `app/(client)/support/page.tsx` | modified | ui chat's (fix 5) | finished | Same | Same gate. |

### API routes (15)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `app/api/admin/n8n/test-key/route.ts` | modified | security agent's | finished | Nothing a client sees | The hand-rolled limiter becomes `guardRequest` + `refusalLog`. Needs `tests/request-guard.test.mjs` and the migration set. |
| `app/api/admin/n8n/test/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/admin/provider-apps/test/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/admin/resend/test/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/booking/queue/route.ts` | modified | security agent's | finished | A public booking burst gets one plain refusal | Same gate. |
| `app/api/cron/health-digest/route.ts` | untracked | security agent's | finished | Nothing a client sees | SEC-107 owner digest. Needs `tests/health-digest.test.mjs` and `HEALTH_ALERT_EMAIL` in the env. |
| `app/api/mail/inbound/route.ts` | untracked | mail chat's, uncommitted | half-done | A customer reply is recorded, but it is never forwarded to the client | See the drift answer below. Needs the forward, the inbound limits, and the quarantine rows the spec promises. |
| `app/api/n8n/log/route.ts` | modified | security agent's | finished | A repeated run cannot write twice | +96/-30: the open-run write moves here, the key compare uses the guard, a repeat is 409. Needs `tests/n8n-writeback-contact.test.mjs`. |
| `app/api/n8n/trigger/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. `lib/n8n/auth.ts` is deleted and this is its replacement. |
| `app/api/oauth/[provider]/manual/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/oauth/[provider]/start/route.ts` | modified | security agent's | finished | Nothing a client sees | The limiter moves to the proxy precheck. Same gate. |
| `app/api/oauth/whatsapp/exchange/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/oauth/whatsapp/start/route.ts` | modified | security agent's | finished | Nothing a client sees | Same gate. |
| `app/api/webhooks/telephony/route.ts` | modified | security agent's | finished | A caller who sends a huge body gets one plain refusal | The 16 KiB cap replaces the 60-request throttle. Needs the rewritten `tests/telephony-webhook.test.mjs`. |
| `app/booking/[slug]/actions.ts` | modified | security agent's | finished | A public booking form has one size cap and one burst rule | `guardAction` with the address and slug as the key. Same gate. |

### Components, client and shared (13)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `components/client/BookingSettingsPanel.tsx` | modified | ui chat's (fix 3) | finished | Nothing new; the dialog width is in rem | Commit with `Modal`. |
| `components/client/ContactCreatePanel.tsx` | **deleted** | lifecycle agent's | finished (on purpose) | Add person on Contacts replaces it | Do not restore. No file references it, and `app/(client)/contacts/actions.ts:61` now exports `createPersonAction` for the Add person panel. |
| `components/client/ContactFilters.tsx` | modified | lifecycle agent's | finished | The Contacts filter names Company and Tag, not Stage | Needs the lifecycle commit, with `lib/db/companies.ts` and the page. |
| `components/client/ContactForm.tsx` | modified | lifecycle agent's | finished | The edit form has no Stage or Source field | It now calls `updateContactAction` from `contacts/actions.ts`, which exists. Needs the lifecycle commit. |
| `components/client/ContactIdentityCard.tsx` | modified | lifecycle agent's | finished | The badge reads Contact, not the old stage | Same commit. |
| `components/client/ContactOverview.tsx` | modified | lifecycle agent's | finished | The page says "Came in from X on date. Won on date." | Same commit. |
| `components/client/ManagePipelinesDialog.tsx` | modified | ui chat's (fix 3) | finished | Nothing new; width in rem | Commit with `Modal`. |
| `components/client/OpportunityDialog.tsx` | modified | lifecycle agent's | finished | A deal card has no Archive or Delete press | -57 lines. This is the collision file the baseline names. Keep the removal, because `/pipeline/archive` replaces it, and re-read against `439823c`. |
| `components/shared/ConfirmDialog.tsx` | modified | ui chat's (fix 3) | finished | Nothing new; width in rem | Commit with `Modal` **first**, because it takes the new type. |
| `components/shared/HeaderUtilities.tsx` | modified | ui chat's (fix 3) | finished | Same | Same order. |
| `components/shared/Modal.tsx` | modified | ui chat's (fix 3) | finished | Nothing new; a caller can pass a rem width | This one must land before every caller that sends a string. |
| `components/shared/Popover.tsx` | modified | ui chat's (fix 3) | finished | Nothing new; the width maths reads a rem string | Same order. |
| `components/shared/WorkspaceShell.tsx` | modified | ui chat's (fix 5) | finished | A long name wraps in the footer instead of being cut | Same UI commit. |

### Library and schema (32)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `lib/auth/actions.ts` | modified | security agent's | finished | The sign-in wait is one sentence for a known and an unknown email | Calls `readSignInAttemptState`. Needs `tests/login-rate-limit.test.mjs`, rewritten here. |
| `lib/auth/login-attempts.ts` | modified | security agent's | finished | One address can no longer lock a named member out | +65/-4: the pair count is added; the email/ip read is kept for sign-up. Needs `tests/login-lockout-pair.test.mjs` and migration `20261210000900`. |
| `lib/auth/session-security.ts` | untracked | security agent's | finished | A member is signed out within 12 hours, not 400 days | SEC-101. Needs migration `20261210000800` and `tests/session-cookie.test.mjs`. |
| `lib/contact-import.ts` | modified | lifecycle agent's | finished | An import row says "had no name" in plain words | Also drops `stage`. Same lifecycle commit. |
| `lib/db/admin-contacts.ts` | modified | lifecycle agent's | finished | The admin import writes a lead through the one writer | Calls `createLead`; the stage column leaves the read. Same commit. |
| `lib/db/dashboard.ts` | modified | lifecycle agent's | finished | Nothing new; the attention read stops selecting stage | Same commit. |
| `lib/db/follow-up.ts` | modified | lifecycle agent's | finished | Nothing new; the archived filter leaves the read | Same commit. |
| `lib/db/mail-senders.ts` | untracked | mail chat's, uncommitted | finished | No screen yet; the reply target is stored from a verified message | Needs `tests/mail-reply-verification.test.mjs`, which is committed. |
| `lib/db/mail.ts` | untracked | mail chat's, uncommitted | finished | No screen yet; one writer and one duplicate rule | Needs the inbound test and the forward gap closed. |
| `lib/db/opportunities.ts` | modified | lifecycle agent's | finished | The board has no archived filter left | -35 lines. Same lifecycle commit. |
| `lib/db/pipeline.ts` | modified | lifecycle agent's | finished | Nothing new | Same commit. |
| `lib/db/quarantine.ts` | untracked | mail chat's, uncommitted | half-done | No quarantine screen exists yet | The reader is done; `MS3` needs a screen and the `unverified` rows it excludes. |
| `lib/db/request-attempts.ts` | untracked | security agent's | finished | A burst is refused before the handler reads a body | Needs migration `20261211000100` and `tests/request-attempts.test.mjs`. |
| `lib/db/tenant-export.ts` | modified | lifecycle agent's | finished | The export carries the customer list only, with company and won date | Same lifecycle commit. |
| `lib/db/types.ts` | modified | lifecycle agent's | finished | Nothing new; `Contact` gains `lifecycle`, `won_at`, `lost_at`, `later_until` | Same commit. It is the type the whole batch depends on. |
| `lib/guides-content.ts` | modified | **help chat's, live** | half-done | Pictures on Messages and Support articles | Arrived during this read (D-391). Needs `check:help` and a commit with `public/help/`. It is still being edited. |
| `lib/health/digest.ts` | untracked | security agent's | finished | Nothing a client sees | SEC-107. Needs `tests/health-digest.test.mjs`. |
| `lib/http/` (5 files) | untracked | security agent's | finished | One plain refusal for every public route | The one guard, the arrival check, the action form, the trusted address and the refusal log. Needs `tests/request-guard.test.mjs`. |
| `lib/mail/address.ts` | untracked | mail chat's, uncommitted | finished | A bad address in a header is refused, never cleaned | Needs `tests/mail-address.test.mjs`. |
| `lib/mail/checks.ts` | untracked | mail chat's, uncommitted | finished | A message that fails SPF, DKIM or DMARC is not forwarded | Needs the quarantine answer below. |
| `lib/mail/headers.ts` | untracked | mail chat's, uncommitted | finished | No header injection from a subject | Needs `tests/mail-outbound.test.mjs`, committed. |
| `lib/mail/quarantine.ts` | untracked | mail chat's, uncommitted | finished | One plain sentence per quarantine reason | Needs the screen, not this file. |
| `lib/n8n/auth.ts` | **deleted** | security agent's | finished (on purpose) | Nothing a client sees | Do not restore. `tests/request-guard.test.mjs:209` asserts the file is gone, and both n8n routes now compare through `lib/http/request-guard.ts`. |
| `lib/n8n/client.ts` | modified | security agent's | finished | A retry cannot send the same message twice | T-110: the app mints `runId` before the call. Needs migration `20261211000400`. |
| `lib/n8n/triggers.ts` | modified | lifecycle agent's | finished | Nothing new; the payload no longer carries stage | Same lifecycle commit. |
| `lib/n8n/types.ts` | modified | lifecycle + security | finished | Nothing new | Stage leaves the payload; `runId` is added by the client. Same commit as `client.ts`. |
| `lib/oauth/callback.ts` | modified | security agent's | finished | Nothing a client sees | The limiter moves to the proxy precheck. Same gate as the OAuth routes. |
| `lib/supabase/server.ts` | modified | security agent's | finished | The session cookie keeps the same short life on a server refresh | SEC-101. Same gate. |
| `lib/utils/validation.ts` | modified | security agent's | finished | Nothing a client sees | `runId` is required; `stage` leaves the intake schema. Same gate. |
| `package.json` | modified | **cannot tell** | half-done | Nothing a client sees | Only the `lucide-react` sort order, and it is not benny's and not this turn's. No script changes. Leave it out of a commit until someone claims it. |
| `package-lock.json` | modified | **cannot tell** | half-done | Nothing a client sees | The `node` engine range gains `>=26.13.1`. Same: someone must claim it. It is not needed by any of these streams. |
| `proxy.ts` | modified | security agent's | finished | A revoked session is refused on the next request, not in a year | +57/-15: cookie life, session check, and the durable arrival check. Needs the migrations and the two session tests. |

(29 rows in this section. Use the rows.)

### Migrations and tests (31)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `supabase/migrations/20261210000700_create_lead.sql` | modified | lifecycle agent's | finished | Nothing new | One comment line added (T-046, D-346). Commit with the lifecycle batch. |
| `supabase/migrations/20261210000800_session_is_active.sql` | untracked | security agent's | finished | Nothing a client sees | `session_is_active(user, session)`. Apply to dev, staging and production, in order. |
| `supabase/migrations/20261210000900_login_lockout_pair.sql` | untracked | security agent's | finished | Nothing a client sees | The pair index. Apply in order. |
| `supabase/migrations/20261211000100_request_attempts.sql` | untracked | security agent's | finished | Nothing a client sees | The durable route budget. Apply in order. |
| `supabase/migrations/20261211000200_workflow_run_id.sql` | untracked | security agent's | finished | Nothing a client sees | The unique `run_id`. Apply in order. |
| `supabase/migrations/20261211000300_mail_messages.sql` | untracked | mail chat's, uncommitted | finished | A client reads only its own mail rows | Apply in order; it comes after the run-id migration. |
| `supabase/migrations/20261211000400_open_runs.sql` | untracked | security agent's | finished | Nothing a client sees | Adds the `open` run state. Apply in order. |
| `supabase/migrations/20261211000500_mail_limits.sql` | untracked | mail chat's, uncommitted | finished | A client sees one of three plain limit sentences | Apply in order. Settings are empty on purpose, so every send is refused until an admin sets five values. |
| `supabase/migrations/20261211000600_reply_verification.sql` | untracked | mail chat's, uncommitted | finished | A reply token is single use | Apply in order. |
| `supabase/migrations/20261211000700_quarantine_data.sql` | untracked | mail chat's, uncommitted | finished | No screen yet | Apply in order. |
| `tests/contacts-customers.test.mjs` | untracked | lifecycle agent's | finished | Nothing a client sees | Run it before the lifecycle commit. |
| `tests/core-crm.test.mjs` | modified | lifecycle agent's | finished | Nothing a client sees | Rewritten to drop `createContact` and `stage`. Run it. |
| `tests/health-digest.test.mjs` | untracked | security agent's | finished | Nothing a client sees | Run it with the security batch. |
| `tests/lead-page.test.mjs` | modified | lifecycle agent's | finished | Nothing a client sees | Reads the new won line shape. Run it. |
| `tests/lead-writer.test.mjs` | modified | lifecycle agent's | finished | Nothing a client sees | The header comment and the stage cases change. Run it. |
| `tests/login-lockout-pair.test.mjs` | untracked | security agent's | finished | Nothing a client sees | Reads migration `20261210000900` from disk. Run it. |
| `tests/login-rate-limit.test.mjs` | modified | security agent's | finished | Nothing a client sees | The lock reason changes from `email` to `pair`. Run it. |
| `tests/mail-address.test.mjs` | untracked | mail chat's, uncommitted | finished | Nothing a client sees | Pure function proofs. Run it. |
| `tests/mail-inbound.test.mjs` | untracked | mail chat's, uncommitted | half-done | Nothing a client sees | It proves the row and the duplicate, not the forward. The forward has no test because it has no code. |
| `tests/mail-limits.test.mjs` | untracked | mail chat's, uncommitted | finished | Nothing a client sees | Includes twenty parallel sends that take exactly the limit. Run it. |
| `tests/mail-loop-guard.test.mjs` | untracked | mail chat's, uncommitted | finished | Nothing a client sees | Pure function proofs. Run it. |
| `tests/mail-quarantine.test.mjs` | untracked | mail chat's, uncommitted | finished | Nothing a client sees | Proves the data a screen will read. Run it. |
| `tests/mail-outbound-types.test.ts` | untracked | mail chat's, uncommitted | finished | Nothing a client sees | A compile-time proof; `typecheck` runs it. |
| `tests/module-features.test.mjs` | modified | lifecycle agent's | finished | Nothing a client sees | The Contacts route is found by href now. Run it. |
| `tests/n8n-writeback-contact.test.mjs` | modified | security agent's | finished | Nothing a client sees | +91/-10: the run id, the repeat 409, and the two-session check. Run it. |
| `tests/request-attempts.test.mjs` | untracked | security agent's | finished | Nothing a client sees | Reads migration `20261211000100`. Run it. |
| `tests/request-guard.test.mjs` | untracked | security agent's | finished | Nothing a client sees | One case per refusal, plus the assert that `lib/n8n/auth.ts` is gone. Run it. |
| `tests/session-cookie.test.mjs` | untracked | security agent's | finished | Nothing a client sees | The 12-hour cookie and its flags. Run it. |
| `tests/session-revoke-immediate.test.mjs` | untracked | security agent's | finished | Nothing a client sees | A revoked session fails on the next request. Run it. |
| `tests/telephony-webhook.test.mjs` | modified | security agent's | finished | Nothing a client sees | The 61st-request case is replaced by the 16 KiB case. Run it. |
| `tests/turnstile-missing-key.test.mjs` | modified | security agent's | finished | Nothing a client sees | Mocks `readSignInAttemptState`. Run it. |

### Pictures (2)

| path | state | whose | done? | client | needs |
| --- | --- | --- | --- | --- | --- |
| `public/help/account/support/` | untracked | help chat's, uncommitted | finished | Four Support steps at 1440 and 390 | Commit with `lib/guides-content.ts`; `check:help` counts them. |
| `public/help/inbox-messages/messages/` | untracked | help chat's, uncommitted | finished | Five Messages steps at 1440 and 390 | Same gate. |

## Safe to delete now

**None are left.** The scratch files the brief names were deleted by another
chat *while I was reading*: `scripts/tmp-check.mjs`, `scripts/tmp-seed.mjs`,
`scripts/tmp-seed2.mjs`, `scripts/tmp-seed3.mjs`, `scripts/tmp-seed-probe.mjs`,
`scripts/tmp-shots4.mjs`, `scripts/tmp-shots5.mjs`. I saw them in a snapshot at
13:46 and they were gone by 13:52. Nothing under a `.tmp` name exists now.

Two judgement calls, not deletions:

- `agents/reports/ui-check-2/` is measurement evidence, not scratch. Delete it
  only after the UI batch is committed.
- `agents/reports/ui-fix-6/` is pictures with no report. Keep it with the batch,
  or add the missing two lines.

## Ready to commit, in one batch

Order matters, because three new shared files must land before their callers:

1. **UI base**: `components/shared/Modal.tsx`, `Popover.tsx`, `ConfirmDialog.tsx`,
   `HeaderUtilities.tsx`, `WorkspaceShell.tsx`, `components/admin/AdminFailure.tsx`.
2. **UI callers**: the 13 admin pages, the 11 admin components, the 9 client pages
   that only swapped a failure card, and the 7 dialogs that pass a rem width.
3. **UI records**: `agents/reports/ui-fix-3.md` with its folder, `ui-fix-4.md`
   with its folder, `ui-fix-5.md` with its folder, `ui-fix-6/`, `ui-check-2/`.
4. **Security base**: `lib/http/` (5), `lib/db/request-attempts.ts`,
   `lib/auth/session-security.ts`, `lib/health/digest.ts`, `lib/n8n/client.ts`,
   `lib/n8n/types.ts`, `lib/utils/validation.ts`.
5. **Security wiring**: `proxy.ts`, `lib/supabase/server.ts`, `lib/auth/actions.ts`,
   `lib/auth/login-attempts.ts`, the 12 API routes, `app/api/cron/`,
   `lib/oauth/callback.ts`, `app/booking/[slug]/actions.ts`,
   `app/(client)/messages/actions.ts`.
6. **Security schema and proofs**: migrations `20261210000800`,
   `20261210000900`, `20261211000100`, `20261211000200`, `20261211000400`, then
   the 10 tests and the one `.ts` proof.
7. **Lifecycle**: `lib/db/types.ts` first, then `lib/db/opportunities.ts`,
   `pipeline.ts`, `dashboard.ts`, `follow-up.ts`, `admin-contacts.ts`,
   `contact-import.ts`, `tenant-export.ts`, `lib/n8n/triggers.ts`, then the two
   deleted files, `ContactForm.tsx`, `ContactFilters.tsx`,
   `ContactIdentityCard.tsx`, `ContactOverview.tsx`, `OpportunityDialog.tsx`,
   `contacts/[id]/edit`, `contacts/[id]`, `dashboard/page.tsx`,
   `pipeline/actions.ts`, migration `20261210000700`, then the 6 tests.
8. **Records**: `agents/reports/agent-changes-baseline.md`, `code-review-1.md`,
   `code-review-3.md`, `review-standing.md`.

That is 120 paths. Every one is finished by content and typecheck passes. It is
**not** one commit: it is five commits, and the order above is the safe order.

## Not ready, and why

Biggest first.

1. **The inbound mail set (about 18 paths).** Four spec rules have no code:
   the forward, the inbound daily limits, the `unverified` row on the screen the
   spec promises, and the unknown-code row on that same screen. Details in the
   second answer below. `T-111` ("one proof per rule") is still open at
   `agents/tasks.md:120`.
2. **Two specs that cite decisions that do not exist.** `prohibited-data.md`
   cites D-400 and `support-runbook.md` cites D-393. `DECISIONS.md` has neither.
   Anyone who reads the spec finds a dangling decision.
3. **`lib/guides-content.ts`, `public/help/**`, `DECISIONS.md` D-391, and
   `agents/reports/dev-seed-data.md`.** The help chat is editing these right
   now. A commit taken mid-edit would be half a change.
4. **`package.json` and `package-lock.json`.** Nobody has claimed the
   `lucide-react` sort or the node engine range. No stream needs them.
5. **Two deleted files.** Both look deliberate. The proof is in the table:
   nothing references `ContactCreatePanel.tsx`, `contacts/actions.ts:61` has its
   replacement, and `tests/request-guard.test.mjs:209` asserts `lib/n8n/auth.ts`
   is gone. A commit that includes the deletions is safe; a restore is not.
6. **The stale-line guard (review 3, MUST FIX).** `scripts/check-help.ts` passes
   a missing-page sentence that wraps, one with different casing, and one in a
   table cell. Not in this tree as a change, but it is the gate the help chat is
   about to pass with.
7. **`agents/decisions-one.txt`.** It says 390 while D-391 exists.

## Question 1: is the uncommitted login and session work a second version?

**No. It is the same work, and it is the only version.** It is SEC-101 and
SEC-103 themselves, uncommitted, edited into the committed files.

The evidence:

- `git log --all --grep="SEC-10"` prints nothing. There is no commit that lands
  SEC-101 or SEC-103.
- `git ls-tree -r HEAD --name-only | grep session-security` prints nothing, so
  `lib/auth/session-security.ts` is new.
- `git show HEAD:proxy.ts` has no `cookieOptions` and no `isSessionActive`; the
  committed proxy only refreshes. The working `proxy.ts` adds both, at the
  `createServerClient` call and after `getUser()`.
- The committed `lib/auth/login-attempts.ts` (HEAD) holds only `EMAIL_LIMIT` and
  `IP_LIMIT`. The working file adds `PAIR_LIMIT` and `readSignInAttemptState`
  (`lib/auth/login-attempts.ts:12` and `:120`), and **keeps**
  `readLoginAttemptState` for sign-up, so nothing is duplicated.
- Both tasks are already ticked: `agents/tasks.md:142` (T-088, SEC-101) and
  `agents/tasks.md:144` (T-090, SEC-103).

So: one implementation of the rule, not two. The committed baseline was the
older email-or-ip lock and the unset cookie life; this edit is the change that
fixes them. A second version would be a new module that repeats the check, and
none exists.

## Question 2: does the inbound mail set still match the spec?

**Mostly yes, with four drifts.** The controls match; the product behaviour does
not, in four places.

What matches:

- Constant-time shared secret that fails closed when unset:
  `app/api/mail/inbound/route.ts:139` and `lib/http/request-guard.ts:141`, rule
  "The rules for all of it" 1 and inbound rule 2.
- 16 KiB cap and a 10 s wall clock before the parse: same route, inbound
  rules 3.
- One row per message, keyed on the provider message id: `lib/db/mail.ts:71`,
  MI2 and MI7.
- SPF, DKIM and DMARC must all pass; a stranger is quarantined:
  `lib/mail/checks.ts:55`, MI3 and inbound rule 6.
- Body stored as text, no HTML path: `lib/db/mail.ts:9` comment and the columns.
- Refusals are health events: `lib/http/refusal-log.ts:13` and the
  `logHealthEvent` calls in the route, inbound rule 10 and "The rules for all of
  it" 4.
- The reply token is stored as a hash, is single use, and dies after 30 days:
  `20261211000600_reply_verification.sql` and `20261211000700_quarantine_data.sql`,
  outbound rule 5.

What has drifted:

1. **No forward.** MI4 and MI6 (`agents/specs/phase-4-automations.md:245` and
   `:249`) say a passing message is forwarded once to the client's reply
   address, with the customer as its reply address. The route stores the row and
   returns; it never calls a send. `lib/mail/forward.ts` exists and is committed,
   and nothing calls it from the inbound path.
2. **A failed mail check is invisible to the client.** The route stores it as
   `unverified` (`app/api/mail/inbound/route.ts`, the `state === "unverified"`
   branch). MS3 (`agents/specs/phase-4-automations.md:269`) says the quarantine
   view lists "an unverified message". `lib/db/quarantine.ts:75` reads only
   `quarantined` and `refused`, so the row never reaches the screen the spec
   describes. Inbound rule 9 has the same shape: a guessed code is stored as
   `failed` with no tenant, and MS3 says the view lists it too.
3. **No inbound daily limits.** Inbound rule 4 asks for a per-sender and a
   per-tenant daily limit. `20261211000500_mail_limits.sql` holds only the
   outbound ledger, and the route counts nothing per sender.
4. **The proofs are not one per rule yet.** T-111 is open
   (`agents/tasks.md:120`), and the spec's own test names
   (`tests/mail-inbound-record.test.mjs`, `tests/mail-forward-rule.test.mjs`,
   `:391` to `:425`) do not exist. The tree has `tests/mail-inbound.test.mjs`,
   which covers the row and the duplicate but not the forward.

One more, smaller: outbound rule 3 says the client reads one of three
sentences, and those sentences are the ones the committed test message screen
already uses. That part matches.

## Typecheck

`npm run typecheck` (`tsc --noEmit`) exits **0**. The tree is not broken as it
stands, including the two deleted files and the new module graph.

## Summary

- **Ready: 120** paths, in five ordered commits (UI base and callers, security
  base and wiring, security schema and proofs, lifecycle, records).
- **Safe to delete: 0.** The seven scratch scripts were removed by another chat
  during this read.
- **Not ready: 31** paths, in 7 groups above.
- **Three biggest blockers**: the inbound mail set (no forward, no inbound
  limits, invisible unverified rows); the two specs that cite D-393 and D-400
  which do not exist; and the help batch that is mid-edit right now (pictures,
  guides, D-391) with a stale `decisions-one.txt`.
- **Q1**: same work, not a second version.
- **Q2**: matches on the controls, has drifted on the forward, the quarantine
  states, the inbound limits and the per-rule proofs.
- **Typecheck**: exit 0.
