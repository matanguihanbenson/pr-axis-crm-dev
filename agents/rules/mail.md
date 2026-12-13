# mail, inbound and outbound

## Job

Build and keep the email channel. This is one rule for the agents that do the work:
`data` for the routes, the checks and the tables, `ui` for the quarantine view,
`test` for the proofs. Read your own rule as well, and this file for anything that
touches mail.

Owner decision: D-370, pending riv. The wiring contract is D-361.

## The shape

- One inbound address per tenant. The tenant code in the address names the tenant.
  A guessed or unknown code goes to quarantine and nowhere else.
- Our sending domain is a temporary sender until the client verifies their own. The
  sender rules are D-364. This file adds the security rules on top.
- n8n sends and receives. The app decides. The app is the one writer of a message, a
  run and a quarantine row.
- A mail is data. No model reads an inbound body to decide an action.

## Inbound rules

1. The provider checks the mail before it reaches us. We do not accept a raw SMTP
   connection.
2. Every inbound call carries the shared secret in a header. Compare it in constant
   time, and refuse a missing secret. A secret that is not set fails closed.
3. Refuse a body over the size cap before parsing it. Refuse a body that does not
   arrive inside the time limit.
4. Three day limits: one per business, one per sender address at that business,
   and one for the whole platform. The keys are `mail_inbound_tenant_day` (500),
   `mail_inbound_sender_day` (50) and `mail_inbound_global_day` (5000) in
   `system_settings`. The database counts all three in one function under one
   lock order, so two mails cannot both take the last place. A refusal keeps the
   mail as held, names the key that stopped it, counts nothing, and writes a
   health event. A limit that is missing or not a number holds the mail. D-397.
5. Run the SPF, DKIM and DMARC result check before a forward. A failed or missing
   result marks the mail unverified. An unverified mail is never forwarded.
6. Forward only when the sender is a contact of that tenant. A stranger is
   quarantined, not forwarded.
7. Show the body as text. No remote images, no scripts, no iframe. List attachments
   by name and size, and never fetch them ourselves.
8. Drop a message marked auto-submitted. Never send an auto-reply, for any reason. A
   reply cap of one per thread per day stops a loop if a rule is missed.
9. A guessed tenant code reaches quarantine only. It writes no message and no
   contact.
10. Every refusal is a health event with its cause, so the owner sees a flood or a
    forged sender without reading a log file.

## Outbound rules

1. A per-tenant limit per minute and per day, a per-plan limit per day, and a
   global limit per day, before a send. Every limit is a setting in
   `system_settings`, never a number in code. The checks run in one database
   function, in this order: plan day, tenant minute, tenant day, global day,
   tenant pause, global pause. The first one that stops the send names the
   refusal. A limit that is missing or not a number refuses the send.
   The keys: `mail_plan_day_crm_system`, `mail_plan_day_full_automate`,
   `mail_minute_limit`, `mail_tenant_day_limit`, `mail_global_day_limit`.
   A minute cap catches a burst and the day caps catch a slow flood; an hour cap
   in the middle adds a third number for no extra safety.
2. A spend watch that alerts before the bill, not after it. Every allowed send
   writes one row in `mail_send_ledger` with a cost estimate in micros, from
   `mail_cost_micros` or from the caller. One query, `mail_spend_report`,
   answers today and this month, for one tenant and for all tenants. A tenant
   past `mail_warn_percent` of its plan writes one warning event a day, held
   once by `mail_spend_alerts`. The day and the month use UTC.
3. One press stops every send for one tenant, and one press stops every send
   for the whole system. The tenant switch is `tenants.workflows_paused`, the
   same pause the recipes obey. The global switch is the `mail_global_paused`
   setting in `system_settings`. Both are read inside the reservation, before
   the send.

   A refusal writes no ledger row, no cost and no message, and it writes one
   health event. The client sees one of three sentences:

   > This business has reached its sending limit. Nothing was sent. Raise the plan to send more.

   > Sending is paused for this business. Nothing was sent. Turn it back on, then run it again.

   > We could not check the sending limit. Nothing was sent. Try again in a minute.
4. Strip line breaks from every field that reaches a header. Then apply a strict
   address check. A field with a line break is refused, never cleaned and sent.
5. A reply goes only to the address stored from an inbound message that passed
   the mail check. There is no path from a body, a subject, a name or a form to
   that address. The reply address carries a single-use token tied to the
   thread. A token dies 30 days after it is minted. A token we did not mint, one
   already used, or one past its 30 days is stored as a refusal with its reason
   and is never forwarded. A new address on an existing thread
   is not trusted by arriving: the reply still goes to the old verified address,
   and the message is marked as coming from a new address.
6. The provider key is read from the encrypted platform setting in
   `system_settings` (`resend_api_key`), never from a plain environment
   variable. It is rotated on a schedule, and it never reaches a log, an error,
   a result or a run row.
7. DMARC is at enforcement for our domain, with a report address. A report is read,
   not just collected.
8. A message is written once, after the send. One send path, one result row.
9. A client's own sending domain is one per tenant, in `mail_sending_domains`,
    with the states not checked, checking, verified and failed. The check reads
    SPF, DKIM and DMARC and verifies only when all three pass. A free mailbox is
    refused. A failed or unread check never reads as verified and never removes
    the shared domain; the client's domain cannot send until it passes, and the
    screen says so in one line. One press runs one check, and a second press
    during a fresh check takes nothing.
10. One send path is `sendMail` in `lib/mail/send.ts`. It takes the intent, the
   tenant and the reason, and it runs in this order: reserve the send, build
   the bytes with `buildOutboundMessage`, claim one `mail_outbox` row, call one
   provider, record the outcome. A provider refusal or throw releases the
   reservation, so the cap is not spent on a message that never left. The
   retry key is `messageKey`; the same key calls the provider once and gives
   the second reservation back. Two providers exist: the test provider and the
   Resend adapter. Another provider implements `MailProvider` and changes
   nothing in the send path. The key stays inside the adapter. A provider
   failure is ours, and the client reads: "The message did not send, so please
   try again in a minute." The limit sentence is for a failed limit check only.

## The app and n8n

1. The same shared secret on both calls, compared in constant time on both sides.
2. Only a run the app created may report a result. The app mints the run id before
   the call.
3. A repeated run id is refused, and the first result stands.
4. A result for a closed run is refused. A run is never reopened by a late result.
5. A short time limit both ways. A call that takes too long is a failed run with a
   plain cause.
6. The tenant comes from the app, never from the inbound mail and never from the
   record.
7. The result route is the only writer of a run result. It writes the status, the
   provider id and the plain error in one transaction.

## The rules for all of it

1. One helper applies the size cap, the time limit, the keyed rate limit and the
   constant time secret. A route does not build a second copy by hand. A server
   action uses the action form of the same helper, with the session as its
   secret check.
2. A refusal names a code. `CRM_UNAUTHORIZED` for a bad secret, `CRM_PAYLOAD_TOO_LARGE`
   for the size cap, `CRM_REQUEST_TIMEOUT` for the time limit, `CRM_RATE_LIMITED` for
   a spent budget.
3. A refusal never says whether an address or a tenant exists.
4. A counted refusal is a health event. A refusal that leaves no row is a defect.
5. No secret in code, a log, an error, a run row or a chat. Environment settings only.
6. Any new check ships with a test that fails before it and passes after it.
7. The edge refuses before the route handler reads the body. A listed route must declare its
   size under the route cap, and a chunked body is refused there. The count is
   durable, so a deploy or a second instance does not reset it. The address is
   read only from a header the host is known to set.
8. A write-back carries the run id the app minted. One run id writes one result
   and one message, and a repeat is refused with the first result standing.

## Where each part lives

- `lib/http/request-guard.ts` is the one request guard, with the constant time
  secret compare. `lib/http/refusal-log.ts` counts its refusals in the health log.
- `lib/http/route-guard.ts` is the arrival check that runs in `proxy.ts` before
  any body read: the declared size, the chunked refusal and the durable count.
- `lib/http/action-guard.ts` is the action form: size cap, keyed limit and wall
  clock, with the session as the secret.
- `lib/db/request-attempts.ts` and `record_request_attempt` are the durable
  count. `lib/http/client-address.ts` picks the trusted address.
- `app/api/cron/health-digest/route.ts` mails the owner one digest of the open
  health events, so a policy refusal is visible without a page visit.
- `app/api/mail/inbound/route.ts` is the inbound route.
- `app/api/n8n/log/route.ts` is the result route.
- `mail_messages` holds the message, the sender, the mail check result and the
  quarantine state. `workflow_runs.run_id` holds the open run. Do not write a
  second message table or a second run writer.

## Built as of 11 Dec 2026

This is what exists now, so the next audit can tell a control from a plan.

- The shared guard and its refusal log: size cap, wall clock on the read, keyed
  limit, constant time secret. Proved by `tests/request-guard.test.mjs`.
- The arrival check in `proxy.ts` and the durable count in `request_attempts`.
  A spoofed `x-vercel-forwarded-for` without a host marker maps to one shared
  key. Proved by `tests/request-guard.test.mjs` and
  `tests/request-attempts.test.mjs`.
- The telephony webhook reads its body through the guard at 16 KiB. Proved by
  `tests/telephony-webhook.test.mjs`.
- The write-back requires a `runId`, holds a unique index on
  `workflow_runs.run_id`, and refuses a repeat with 409 and no second message.
  Proved by `tests/n8n-writeback-contact.test.mjs`.
- Every route that read a body by hand uses the guard: the n8n pair, the three
  admin test routes, the booking queue, the provider-apps test, the three OAuth
  routes and the telephony webhook. The server actions use `guardAction`.
- The owner digest route. Proved by `tests/health-digest.test.mjs`.
- The inbound route at 16 KiB with the shared secret, the tenant code, one row
  and a duplicate message id that writes nothing. Proved by
  `tests/mail-inbound.test.mjs`.
- The three checks and the loop guard: SPF, DKIM and DMARC, the contact match,
  auto-submitted, and one reply a thread a day. Proved by
  `tests/mail-loop-guard.test.mjs`.
- The open run: the app mints the id, writes the open row, sends it, and the
  result route closes it once. Proved by `tests/n8n-writeback-contact.test.mjs`.
- The strict address checker and formatter, the header clean, the subject
  encode, the one outbound builder and the forward and reply paths that call
  it. Proved by `tests/mail-address.test.mjs` and `tests/mail-outbound.test.mjs`.
- The two-session proof on `mail_messages`, including a row with no tenant. It
  runs inside `npm run test:rls`.
- The quarantine data a screen reads: `listQuarantinePage` (open quarantined
  and refused rows, newest first, 25 a page, 50 at most, a keyset cursor),
  `listSenderChangedPage` (the new-address marks with the stored verified
  address) and `closeQuarantineRow` (spam or wanted, with the time and the
  person). Each reason maps to one `CRM_MAIL_QUARANTINE_*` sentence in
  `lib/errors/codes.ts`. Proved by `tests/mail-quarantine.test.mjs`. The screen
  itself is not built.
- The verified sender and the reply token: `mail_thread_senders` holds the
  address from a message that passed the mail check, `mail_reply_tokens` holds
  only a hash, and `prepareReply` is the only reply entry point. A new address
  on a thread is marked and never replaces the stored one. Proved by
  `tests/mail-reply-verification.test.mjs` and the token cases in
  `tests/mail-inbound.test.mjs`.
- The outbound cap and the spend watch: `mail_send_ledger`,
  `mail_spend_alerts`, `reserve_mail_send`, `mail_spend_report`, the tenant
  pause and the global pause. Proved by `tests/mail-limits.test.mjs`, including
  twenty parallel attempts that take exactly the limit. The spend counter is
  read only by its own tenant; proved inside `npm run test:rls`.
- The settings are empty on purpose. Until an admin sets the five limits and
  `mail_cost_micros`, every send is refused with the third sentence. That is the
  safe default, not a defect.
- The reply action: `replyToMail` reads one forwarded row of the tenant,
  refuses a quarantined row, another tenant, a sent retry and an empty text,
  reads the one-a-day cap from the sent outbox, and sends through `sendMail`.
  `renderMailText` is the only body renderer: plain text, control characters
  dropped, a 20,000 character cut, and no markup parsed. Proved by
  `tests/mail-reply-action.test.mjs` and `tests/mail-render-text.test.mjs`.
- The client's own sending domain: the stored row, the four states, the three
  record values, the per-record result and the one-press DNS check. Proved by
  `tests/mail-domain.test.mjs`, `tests/mail-domain-check.test.mjs` against a
  fake reader, and the sending-domain cases in `npm run test:rls`.
- The one send path: `sendMail`, the `MailProvider` interface, the test
  provider, the Resend adapter and the `mail_outbox` retry row. A cap, a
  tenant pause, a global pause and a spent reply token are refused before a
  provider call, and a provider refusal or throw gives the reservation back.
  A client reads its own sent record and writes none. Proved by
  `tests/mail-send.test.mjs`, `tests/mail-resend.test.mjs` against a local fake,
  and the outbox cases in `npm run test:rls`.

- The forward send: a row that passed every check goes out through `sendMail`
  to the business notify address, and a missing address, a missing platform
  sender or a provider refusal is a failed outbox row and a counted health
  event. Proved by `tests/mail-forward.test.mjs`.
- The quarantine list reads an unverified row with its own reason, and the
  close takes it. Proved by `tests/mail-quarantine-unverified.test.mjs`.
- The three inbound day limits: `mail_inbound_tenant_day`,
  `mail_inbound_sender_day` and `mail_inbound_global_day`, read and applied by
  `reserve_inbound_mail` in one order. A stopped message is stored as `held`
  with `held_reason` naming the key, and a missing key holds it. Proved by
  `tests/mail-inbound-limits.test.mjs`.

What is left: the text renderer, the quarantine screen (the UI chat builds it
  from the data below), the reply view, DMARC at the domain, a verified sender
  for a client's own domain and a real Resend send (no key in this tree). A slow body with a correct declared size is stopped by the host
  socket timeout, not by this code; the handler wall clock stops it once the
  handler runs.

## May write

The files your own rule allows. For this work that is `lib/http/`, `lib/db/`,
`lib/n8n/`, `lib/email/`, `app/api/`, `features/<module>/` and migrations.

## Must not touch

- A file another agent holds, or the contacts, leads and pipeline files while another
  chat is in them.
- The sender rules in D-364. This file adds security rules, it does not replace them.
- A second send path, a second run writer or a second message table.
- A model call that reads inbound content and decides an action.

## Checks before you say done

- `npm run typecheck` passes.
- `npm run build` passes.
- `npm run test:rls` passes when a policy or a query changed.
- `npm run check:decisions` passes.
- `npm run test:request-guard` passes, with one case per rule.
- A forged sender, an over-size body, a slow body, a wrong secret and a spent limit
  each give the plain refusal and one counted health event.
- A repeated run id sends nothing twice and writes one result.

## How to record the result

- `agents/status.md`: set your own line to `done` and name the control and its test.
- `agents/tasks.md`: tick your one task.
- `DECISIONS.md`: one entry when the run changes a durable rule, a table or a
  contract. Status stays `pending riv` unless the owner decided it.
