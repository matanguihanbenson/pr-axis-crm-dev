# Phase 4, automation modules, triggers and sends

Phase: 4. Agent: `data`, with `bug` for a defect the run finds. State today: partly. The
write-back endpoint and the provider adapters are done, the triggers are pending.

## Goal

Make an automation run end to end on a dev tenant: the app triggers n8n, n8n sends through the
tenant's provider, and the result comes back as a row in `messages` or `workflow_runs`.

## Steps

1. Read the phase 4 scope in the platform spec and the n8n contract in §14.
2. List every module whose `workflow` feature has no trigger call site.
3. Add the trigger call through the existing `readFeatureEnabled` gate, one call per module, no
   copy of the trigger code.
4. Confirm the write-back path with a real n8n run on a dev tenant, for each provider.
5. Confirm a failed write-back logs its code and does not mark the run successful.

## Files it touches

`features/*/server.ts`, `app/api/n8n/trigger/route.ts`, `app/api/n8n/log/route.ts`,
`lib/workflows/`, `lib/modules.ts` when a workflow entry is wrong.

## Checks

- `npm run typecheck`
- `npm run build`
- One live dev run per provider, with its `workflow_runs` row and its health event.
- `npm audit` reported in the build report.

## Out of scope

- A new module, a new provider, or a workflow builder.
- SMS send from the composer (README blocker 3).
- A second sending domain. One domain serves every client, as the next sections say.

## Recipes, the approved approach

The automation work follows `agents/rules/automation.md` and D-338. The short form: recipes live in
our app, one n8n workflow carries them behind a recipe switch, a client turns a recipe on and
fills in at most three fields, every run writes one row with its run id, and recipes start off.

## The eight recipes, in the client's words

This is the copy the client reads and the copy the seed writes. The numbers count only, and no
number appears in the app. Owner wording, 10 Dec 2026.

1. **Reply to a new lead.** Sends a short welcome message as soon as a lead comes in, so nobody
   waits.
2. **Text back a missed call.** Sends a text when a call is missed, so the caller does not try
   someone else.
3. **Remind before an appointment.** Sends a reminder one day before the visit, so fewer people
   forget.
4. **Ask for a review.** Asks a happy client for a review after the job is done.
5. **Follow up a no-show.** Sends a message when someone misses a visit, and offers a new time.
6. **Follow up a quote.** Sends one reminder when a quote has no answer after three days.
7. **Birthday message.** Sends a short greeting on the client's birthday.
8. **Nudge a quiet lead.** Sends one message when a lead has no activity for seven days.

One channel per recipe for now: a recipe sends by text or by email, not both. A second channel is
a later recipe with its own key and its own run rows. A recipe that needs a channel names it in its
field list, and the client picks it there.

## The wiring contract

This is the contract the build must match. Owner approved it on 11 Dec 2026, D-361. Read it before
you write the workflow and before you write the write-back.

Two calls cross between the app and n8n. Both carry a shared secret in a header. Nothing else
crosses. The secret is the same value on both sides, it lives in environment settings, and it is
never in the repo.

### 1. App to n8n, the send

`POST {N8N_WEBHOOK_URL}/webhook/recipe`

Header: `X-Hook-Secret: {AUTOMATION_HOOK_SECRET}`

Body, JSON:

- `run_id`, minted by the app before the call.
- `recipe`, the recipe key.
- `tenant_id`.
- `channel`, one channel for this run.
- `record`, at least `contact_id`, plus the phone or the email the recipe needs.
- `fields`, at most three, from the recipe settings.
- `attempt`.

It answers 202 at once. The app does not wait for the send.

### 2. n8n to app, the result

`POST {APP_BASE_URL}/api/automation/result`

Header: `X-Hook-Secret: {AUTOMATION_HOOK_SECRET}`, the same value.

Body, JSON:

- `run_id`.
- `status`, `sent` or `failed`.
- `provider_id`.
- `error`, short and plain.

The app writes the run row. On a failure it also writes one notification with the reason.

### Engine rules inside the workflow

- One branch per recipe, read from the body.
- An unknown recipe is refused. Never guess it.
- A run id that was already handled is refused, so a retry sends nothing twice.
- The tenant comes from the body and never from the record.
- One channel per run.
- A missing sender means the recipe stays off, and the workflow says so.
- Read the pause before the send.
- Every run ends with a write-back, so no run is left open.

### Intake

Intake is a separate flow. A booking, a missed call or a social message is carried to the app, and
the app's one writer decides. The intake flow decides nothing.

A client never types an API key, never sees a webhook URL, never builds a step and never maps a
field.

## The sender, and whose name goes out

Owner approved 11 Dec 2026, D-364. This section answers the provider and sender questions. Read it
before you build the sender screen and before you touch the send path.

### Two senders, one winner

A client may use our sender, and may connect their own. Theirs wins the moment it passes, with no
switch to press.

1. Ours is ready at signup: our address with their business name. The app says plainly that it is
   temporary.
2. Once their domain is verified, every recipe uses theirs. Never two senders at once.
3. Never send from an unverified domain. Until it passes, the temporary sender stays.
4. The sender screen always shows which one is live: "Sending from your domain", or "Sending from
   ours until your domain is ready".
5. With ours, replies go to the client's reply address, never to us.

### Email

Resend is the default. The list also holds Postmark, SendGrid, Mailgun, Amazon SES and Brevo. Any
SMTP server works too, because SMTP is one shape, so a custom email server works from day one.

### Text

Twilio is the default. The list also holds Plivo, MessageBird, Vonage, Amazon SNS, Semaphore and
Movider. Semaphore and Movider are on the list because they are strong in the Philippines.

A custom text provider is not automatic, because every provider has its own API. A provider
outside the list is a support job, and we add an adapter when a client needs one. Never promise a
custom text provider in the app before its adapter exists.

### The one place a key is typed

A client types a key only on the sender screen, and only for the provider they chose. That key is
shown once and never back; four characters and a date is enough. It is encrypted at rest, never
written to a log, an error or a run row, replaceable and removable in one press, used only by the
engine for that tenant for sending, and checked with one test message before it sends to a
customer.

This is the one exception to "a client never types an API key". It exists because the owner wants
a client to bring their own sender.

### Other countries

1. The tenant stores its country and time zone in the first setup step. The country decides which
   senders are allowed. The time zone decides quiet hours, the reminder time and the "today" the
   due count uses.
2. A recipe refuses to turn on when its country has no registered sender, and says why in plain
   words. It never fails quietly, and it never sends from the wrong country.
3. Some countries need the client's own registration. The United States needs A2P 10DLC, India
   needs DLT, and Canada and the United Kingdom have their own rules. Where that applies, the
   client's own number or sender ID is the only real path, and the setup list asks for it.
4. The app offers the providers that work for the tenant's country, not the whole list.
5. Store the country code, show the number the way that country writes it, and send a test message
   before the first real one.
6. Message text is stored per tenant, in the client's language, with its merge fields.
7. Say the cost per message where a recipe is turned on, because registration has its own fee and
   prices differ by country.

### What the engine reads before a send

In this order:

1. Is the tenant paused? Stop.
2. Which sender is live? Theirs if it is verified, else ours.
3. Is that sender ready? If not, the recipe stays off and says why.
4. Send, with the run id.
5. Write the result back.

A sender that fails its test, or loses its verification, takes the recipes off automatically and
tells the client in one notification, with the reason.

### Quiet hours

Owner approved the window on 11 Dec 2026, D-365. It applies to recipes only.

1. No text is sent between 9 in the evening and 8 in the morning, in the tenant's own time zone.
2. A text that falls in that window is scheduled for 8 in the morning, in the tenant's time zone.
   It is a scheduled run with its own run id. It is not a retry, and it is not a queue that hides
   a failure.
3. Email is not held. A reminder email at night is harmless, and holding it does more damage than
   sending it.
4. The client may change the window in one place, and may turn it off. The default stands for
   every new tenant.
5. A run that waits says so in the run log, so nobody wonders where the message went.
6. The quiet window never applies to a message a person sends by hand. Only to recipes.

## The shared sending domain

Owner decision D-375. Read this with `agents/rules/mail.md`, which holds the security rules. This
section says what a tenant sends from and what a customer sees.

1. **MA1.** Every tenant sends from one domain that we own, `mail.pr-axisdev.com`. There is one
   domain for every client, not one per client. The domain after the @ stays ours until the client
   verifies a domain of their own.
2. **MA2.** The sender name is the client's business name, exactly as the client wrote it. The
   client may change it in setup and in Settings.
3. **MA3.** The part before the @ is the client's choice. It is 2 to 24 characters: lowercase
   letters, digits, dot and hyphen, and it does not start or end with a dot or a hyphen. A name
   already in use is refused with a plain reason, and the client picks another one. A name that is
   a tenant code is refused too, so one address does not both send and receive.
4. **MA4.** Every tenant has a short tenant code: 6 characters, lowercase letters and digits. The
   app makes it at signup. The client does not choose it and cannot change it.
5. **MA5.** One address receives for that tenant, and the code is in it:
   `{code}@mail.pr-axisdev.com`. A message that arrives is matched to one tenant by the code, and
   by nothing else in the address.
6. **MA6.** The customer never sees the code. It is not in the sender name, the subject or the
   body, and it is not in the address a customer answers. The customer answers the reply address
   in MR1.

## The reply address

1. **MR1.** Every message carries the client's reply address in its reply address field, so a
   customer's answer goes to the client's inbox, not to us.
2. **MR2.** The reply address is verified before it is used: by a link the client opens, or
   because it is the address the client signed up with. The rule is `agents/rules/mail.md`
   outbound rule 5, and the task is T-107. Do not write a second copy of it.
3. **MR3.** A reply address that is not verified is not used. The message still goes out, with our
   own address as its reply address, so an answer comes to us, and the inbound path below records
   it and forwards it. A send is never held for this reason.
4. **MR4.** The client sets the reply address on the sender screen, and a change needs a new
   verification. Until it passes, MR3 holds.

## The client's own domain

1. **MO1.** When the client verifies a domain of their own, both sides swap in the same step: their
   domain sends and their own inbox receives. There is no mixed state. D-364 gives them the send
   side the moment it passes; this section moves the receive side with it.
2. **MO2.** Before the swap, ours sends and ours receives. After it, ours does neither for that
   tenant.
3. **MO3.** A verification that fails or is withdrawn leaves ours live, and the sender screen says
   so in one line, as D-364 item 3 requires.
4. **MO4.** The tenant code address stays reserved for that tenant after the swap, so an old reply
   still finds its tenant.

## Receiving a reply

1. **MI1.** Our domain receives mail for every tenant that has no domain of their own.
   `agents/rules/mail.md` sections "The shape" and "Inbound rules" hold the controls. This
   section says only what the product does with a message that passes them.
2. **MI2.** A received message is recorded once, with its sender, its subject, its body as text,
   its mail check result and its tenant. The app is the one writer. The provider and n8n write no
   row.
3. **MI3.** A message is safe to forward only when it passes `agents/rules/mail.md` inbound rules
   5 and 6: the SPF, DKIM and DMARC result passes, and the sender is a contact of that tenant.
   That file is the one source of the rule. Do not restate it here.
4. **MI4.** A message that passes is forwarded once to the client's reply address, which is the
   client's inbox.
5. **MI5.** A message that fails is quarantined. It is never forwarded, and it writes no contact
   and no second message. The client sees it in the quarantine view, MS3.
6. **MI6.** A forwarded message carries the customer's own address as its reply address, so the
   client answers the customer directly, and not us.
7. **MI7.** A repeated provider call adds no second message and no second forward. The provider
   message id is the key.

## What the client sees

These are the security controls that reach a screen or a button. Each rule in
`agents/rules/mail.md` still holds behind them.

1. **MS1.** The per-tenant outbound limit is read before each send, per minute and per day, from a
   setting and not from code. `agents/rules/mail.md` outbound rules 1 and 2, and T-105.
2. **MS2.** One press stops every send for one tenant. The pause is read before each send, and it
   is the same pause the recipes obey. `agents/rules/mail.md` outbound rule 3.
3. **MS3.** The quarantine view lists an unverified message and a message for an unknown code. It
   shows the sender, the time, the reason in plain words and the body as text. The owner and staff
   may open it. Nothing in it is forwarded and no row in it becomes a contact. T-108.
4. **MS4.** A body shows as text: no remote image, no script, no frame. An attachment shows its
   name and its size, and is never fetched. `agents/rules/mail.md` inbound rule 7, and T-103.
5. **MS5.** A refusal shows a plain reason and writes one health event. The words never say
   whether an address or a tenant exists. `agents/rules/mail.md` section "The rules for all of it".

## Setup and notifications

1. **MU1.** A new tenant gets one setup checklist. Its steps are: the country and the time zone,
   the reply address with its verification, the sender test message, and the first recipe.
2. **MU2.** The checklist hides when every step is done. It does not come back on its own.
3. **MU3.** The client reopens the checklist from Settings in one press. A hidden checklist is
   never lost.
4. **MU4.** One setup notification shows progress, as "Setup is 2 of 4 done. Next: send yourself
   a test message.", with a link to the checklist. There is not one notification per step.
5. **MU5.** A failed automation notification names the recipe, the person and the reason in plain
   words, and links to the run. The reason is one of the six sentences in MU12, never an error
   code. The short plain error from the contract in D-361 decides which one.
6. **MU6.** A notification never says a message was sent when the run failed, and never says a
   setup step is done when it is not. The trust rule of T-084 holds here.
7. **MU7.** The defaults a new tenant gets at signup: our sender is live and named temporary; the
   country and the time zone are empty and the first step asks for them; the reply address is the
   signup address; every recipe is off; the quiet window is 9 in the evening to 8 in the morning;
   one channel per recipe; inbound mail is on and the tenant code is made.
8. **MU8.** No setup step sends a message to a customer. The sender test goes to the client.

### The four setup steps, in words

**MU9.** These are the words. Each step is a short title, one line, and one line of help under it.
The build uses these sentences. It writes no new one, and it adds no second line.

> **Your country and time zone**
> Choose your country and time zone.
> This sets the clock we use when we write to your customers.

> **The address customers answer**
> Add the email address your customers should answer.
> Open the link we sent there. That turns the address on.

> **Your first test message**
> Send yourself a test message.
> Check that your business name looks right.

> **What happens to a new lead**
> Choose what happens when a new lead arrives.
> Nothing sends until you turn it on. You can change it later.

### The progress notification, in words

**MU10.** One notification, two lines at most, with the count and the next step by its own name.

> **Setup is 2 of 4 done.**
> Next: send yourself a test message.

The count is the number of steps done and the number of steps there are. The next step is named
with the same words as its step title above.

### The notice when a run fails, in words

**MU11.** One notice, two lines at most. The first line names the recipe and the person. The second
line names the reason and says what to do next.

> **The review request for Ana Cruz did not send.**
> Her phone number looks incomplete. Fix the number, then run it again.

The recipe is named the way the client sees it in its settings, and the person by the name on their
record. The second line never says only that it failed. It never blames the client.

**MU12.** The reason is one of these six, with its own next step. A reason outside this list is a
defect, not a new sentence. This section is the one home of the six sentences, and the support
runbook in `agents/specs/support-runbook.md` reads them from here.

> Her phone number looks incomplete.
> Fix the number, then run it again.

> Her email address did not work.
> Check the address, then run it again.

> Your sending email is not ready yet.
> Open Setup, finish the email step, then run it again.

> Sending is paused for this business.
> Turn it back on, then run it again.

> The message to Ana Cruz did not arrive.
> The number may be wrong or blocked. Check the number, then run it again.

> The reminder for Ana Cruz did not run.
> The appointment it follows is gone. Nothing to fix here.

**MU13.** A text that waits for the quiet window says so in the run log, in these words.

> **The message for Ana Cruz is waiting until 8 in the morning.**
> We do not send texts at night.

**MU14.** The same thing is said the same way everywhere. One phrase for one idea, and no second
wording of a sentence above. These sentences carry no exclamation mark and no emoji.

## Tests for the mail and setup work

One test per group of rules. Each test fails before its rule and passes after it, and the build
report says how that was seen. `agents/rules/mail.md` asks for one proof per control as well, and
T-111 owns those proofs.

1. `tests/mail-sender-address.test.mjs`, MA1 to MA6. Two tenants get one domain and two different
   addresses, a used local part is refused with its plain reason, a tenant code is 6 characters
   and unique, and no customer facing field carries the code.
2. `tests/mail-reply-address.test.mjs`, MR1 to MR4. A message carries the client's reply address
   when it is verified, an unverified address is not used and the message still goes out, and a
   change needs a new verification.
3. `tests/mail-own-domain.test.mjs`, MO1 to MO4. A verified domain sends and receives for that
   tenant, ours sends and receives before it, a withdrawn verification leaves ours live, and an
   old code address still finds its tenant.
4. `tests/mail-inbound-record.test.mjs`, MI1, MI2 and MI7. One inbound message writes one row with
   its mail result and its tenant, the provider writes nothing, and a repeated provider call
   writes no second row and no second forward.
5. `tests/mail-forward-rule.test.mjs`, MI3 to MI6. A message that passes both rules is forwarded
   once to the client's inbox with the customer as its reply address, and a message that fails is
   quarantined with no forward and no contact.
6. `tests/mail-outbound-limit.test.mjs`, MS1 and MS2. The per-tenant limit refuses the send past
   the setting, and one press stops every send for that tenant.
7. `tests/mail-quarantine.test.mjs`, MS3 and MS4. The quarantine view shows the reason and the
   body as text, with no remote image and no script, and an attachment is listed but not fetched.
8. `tests/setup-checklist.test.mjs`, MU1 to MU4 and MU7. The checklist hides when the steps are
   done, Settings reopens it in one press, one notification carries the count, and a new tenant
   gets the defaults in MU7.
9. `tests/automation-failure-notice.test.mjs`, MU5 and MU6. A failed run writes one notification
   with the recipe, the person and the plain reason, and no notification claims a send that did
   not happen.
10. `tests/notification-copy.test.mjs`, MU9 to MU14. A failed run notice names the recipe, the
   person and one of the six reasons, in the two line shape, and a notice with the recipe or the
   person missing fails the test. A setup step is one line of help or less, and the progress
   notification carries both numbers and a named next step. Fails before: no notice names the
   person.
11. `tests/request-guard.test.mjs` covers MS5, as D-370 records.

## What this phase does not do

- No second sending domain and no domain per client before that domain is verified.
- No inbound text. A text reply is still not recorded.
- No in-app mailbox. The client reads the answer in their own inbox. The app shows only what it
  recorded, forwarded or quarantined.
- No attachment download and no image proxy.
- No auto-reply of any kind. `agents/rules/mail.md` inbound rule 8 forbids it.
- No model reads a message body to decide an action.
- No new provider beyond the list in D-364.
- No change to a recipe, its trigger or the contract in D-361.
- No change to the admin face.

## Open questions

None. The owner answered on 11 Dec 2026: the copy is written by us, under the nine voice rules,
and he strikes out any sentence he does not want. D-381 records it. The words are in MU9 to MU14.
