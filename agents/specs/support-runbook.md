# Support runbook, the call, not the app

Status: pending riv. Decision: D-392.

This file is the runbook for the person who takes a support call. It answers one question: how do you
fix a client's problem without opening the client's records.

B33 in `agents/specs/businesses.md` sets the rule: support happens on a call, and no data access is
needed. This file is the steps behind that rule. It is not app code, and it adds no screen. It says
what a person reads, checks and says.

Owner's standing rule, quoted from B33: a support call never needs data access, and the app shows
the client's plan, usage counts and error counts only, with no tenant data, not even read only.

## 0. The words

- A **call** is a live conversation with the client, by phone or by voice.
- The **panel** is the admin client page, which shows facts about a business and never its records.
- A **run** is one automation attempt, with its own run id, as D-361 defines it.
- A **defect** is something the app or the runbook did wrong, not something the client did wrong.

## 1. What the person on the call may see

1. **SR1.** The panel shows these seven facts for one business and nothing else:
   1. the business name;
   2. the plan, in plain words;
   3. whether sending is on or off;
   4. the number of failed runs in the last 24 hours;
   5. the last failure reason, in plain words;
   6. whether setup is finished, as a count of steps done;
   7. the health state and the last heartbeat.
2. **SR2.** The panel shows no name, no phone number, no email, no message, no note, no booking and
   no record of any kind. No field is read only either. A support call reads facts, not customers.
3. **SR3.** The person reads the panel. The person does not ask the build team to look, and does not
   open the database, a backup, a log with a message in it, or the client's own screen.

## 2. The calls we get

Each call has four parts: what to ask first, what to check in the panel, what to tell the client to
do on their side, and when to escalate. Ask first. Check second. Tell third. Escalate last.

### Call 1. A reminder did not send

1. **SR4.** Ask: which reminder, for whom, and which day was the visit. Write the answer in the
   client's words. Do not ask for the customer's record.
2. Check: failed runs in the last 24 hours, the last failure reason, and whether sending is on. A
   paused business sends nothing, and the reason line says so.
3. Tell the client: the four reason sentences in `agents/specs/phase-4-automations.md` say what to do
   for each one. Read the line the panel shows, then give the matching instruction. A phone number
   that looks incomplete is the client's own field to fix.
4. Escalate when the run says sent and the client says nothing arrived, or when the reason is not one
   of the four. That is a defect, and it goes to the build as SR18 to SR21 say.

### Call 2. Texts are not arriving

1. **SR5.** Ask: is it every text or one customer, and did the client's own phone get the test
   message from setup.
2. Check: whether sending is on, the failed run count, and whether setup is finished. A business
   that never sent its test message has no live sender, and the reason line says so.
3. Tell the client: send the test message from the sender screen. If the test arrives, the channel
   works and the problem is one customer's number. If the test does not arrive, the client checks
   their number with their own phone company, and we do not.
4. Escalate when the test message arrives at the client but a customer reports nothing, in the same
   hour, twice. That is a delivery defect.

### Call 3. A customer says the booking confirmation did not arrive

1. **SR6.** Ask: did the customer book on the public page, and did they get the screen that says the
   booking is in.
2. Check: failed runs in the last 24 hours and the last failure reason. The confirmation is one run,
   like any other send.
3. Tell the client: ask the customer to check the spam folder first, then read the booking back on
   the phone. A booking that exists in the calendar is a delivery problem, not a booking problem.
4. Escalate when the booking exists and no run for it exists. That is a missing trigger, and it is a
   defect.

### Call 4. The client cannot sign in

1. **SR7.** Ask: what the screen says, word for word, and whether the person signed in before on this
   device.
2. Check: the plan and whether the business is paused. A paused business can still sign in, so a
   pause is not the cause, and the panel must not be read as one.
3. Tell the client: use the password reset link on the sign-in page, and check the address they type.
   After five wrong tries the screen asks them to wait 15 minutes. Never ask for the password, and
   never set one for them.
4. Escalate when the reset link does not arrive, or when a good password still fails. That is a
   defect, and it is urgent.

### Call 5. The client is over their sending limit

1. **SR8.** Ask: what the screen said, and whether the client sent a lot today by hand.
2. Check: the plan, the failed run count and the last failure reason. The limit is a setting, and a
   refused run says so in plain words.
3. Tell the client: the limit protects their number and their bill. A recipe that waits sends when
   the window opens, and a hand sent message skips the window. If they need a higher limit, that is a
   plan change, and it is ours to make.
4. Escalate when the client is under the limit and still refused, or when the limit refused a run
   that a person sent by hand.

### Call 6. Two businesses look mixed up

1. **SR9.** Ask: which business they were in, and what they saw that belongs to the other one. Get the
   screen name, not the record.
2. Check: both business names and both plans on the panel. The switcher changes one business at a
   time, and each business keeps its own data, as D-383 says.
3. Tell the client: switch to the other business, then back, and look again. A stale page is the
   common cause, and a reload fixes it.
4. Escalate at once, before anything else, when a real record from one business shows in the other.
   That is the one defect that stops the call and starts the build. Do not ask for the record. Ask
   for the two business names and the screen name only.

### Call 7. A customer got the same message twice

1. **SR10.** Ask: which message, and how far apart the two arrived. A second text minutes later is a
   repeat run. A second text a day later is a second recipe.
2. Check: the failed run count and the last failure reason. A repeated run id sends nothing twice, as
   D-361 says, so a true repeat is a defect.
3. Tell the client: two recipes can both write to the same person, and the client can turn one off.
   That is a setting on their side.
4. Escalate when the client shows two texts from the same recipe on the same day. That is a defect.

## 3. When the client asks us to look at their data

1. **SR11.** Use these words, and do not add to them.

> Thanks for telling me. I cannot open your records, and nobody here can. That keeps your customers'
> details safe.
>
> Here is what I can do. I can check your plan, whether sending is on, and the last thing that
> failed. Then I will tell you the next step.
>
> If that does not fix it, I will write it for the team that builds the app today, and we will call
> you back.

   When the reason is a known defect, the last paragraph is replaced by the line in SR26, so the
   client is not promised a call the team cannot keep.

2. **SR12.** The answer is the same for every request, including a request from the owner of the
   business, a screenshot they offer, and a password they offer. Say no once, then offer the next
   step. Do not argue, and do not explain the security model.
3. **SR13.** Never promise a fix time on the call. Say that the team will call back, and write the
   defect down before the call ends.

## 4. What the person never asks for

1. **SR14.** Never ask the client to send a password, a one time code, a card number, or a copy of a
   customer's record, note, message, booking or invoice. Not in a chat, not by email, not as a
   screenshot.
2. **SR15.** Never read a value back to the client from a field of theirs that the panel does not
   show. If the client reads a phone number to us, that is their choice, and we do not write it down.

## 5. Escalation

1. **SR16.** A case is a defect when the app did something the spec says it does not do, when a run
   says sent and nothing arrived, when a record shows in the wrong business, or when the reason is
   outside the four in `agents/specs/phase-4-automations.md`.
2. **SR17.** The person writes five things and nothing more: the time of the call, the business name,
   the screen name, the run id when the panel shows one, and the plain reason. No customer name, no
   phone number, no message text, no screenshot.
3. **SR18.** The note becomes a task line in `agents/tasks.md`, with the `bug` agent, in the order the
   build chats read it. That is where the build sees it. A defect that shows a missing rule also gets
   one line in the Gaps section of `DECISIONS.md`.
4. **SR19.** A record from one business in another business is escalated in the same call, before any
   other step, because it is a security defect. It gets a task line and it names the two business
   names only.

## 6. Where the runbook lives, and what it is not

1. **SR20.** The runbook is published in the admin help tree at `/admin/help`, as B32 in
   `agents/specs/businesses.md` says. It is not in the client help, and a client never reads it.
2. **SR21.** The runbook holds no client's data. It holds no password, no key, no card number and no
   example taken from a real call. An example uses a made up business and a made up person.
3. **SR22.** The runbook does not replace `agents/rules/mail.md`, `agents/rules/automation.md` or the
   phase 4 spec. Where a step here and a rule there disagree, the rule wins and this file is fixed.

## 7. The six reasons

1. **SR23.** A failed run has one reason, from the list of six, and one next step. The words are in
   `agents/specs/phase-4-automations.md` MU12, and that section is their one home. Do not repeat
   them here. Read them there. Each one names the person by the name on their record, and the recipe
   as the client sees it in its settings.

2. **SR24.** A reason outside these six is a defect, not a new sentence. The person does not make up
   a seventh. The call is escalated as SR16 to SR19 say.

## 8. The callback

1. **SR25.** The owner makes the callback. We call back the same working day when the call ends
   before 4 in the afternoon. We call the next working morning before 11 when the call ends at 4 or
   later. The clock is the client's own time zone. A call that lands on a weekend waits for Monday
   morning.
2. **SR26.** When the reason is a defect we already know about, the person says so plainly and does
   not promise a call: "We already know about this one. We are fixing it." The defect is still
   written down as SR17 says, so the count of calls behind it is known.

## 9. What this file does not do

- No app code and no new screen. The panel facts in SR1 are the ones the admin face already holds.
- No support chat, no ticket queue and no call recording. The call is a call.
- No read access for support, not even read only, and no admin impersonation.
- No new table. A defect is a task line, not a new record.
- No client facing copy. The refusal script is spoken on a call, and it is not published.

## 10. Questions for the owner

None. Both open items were answered on 11 Dec 2026: the sixth reason sentence and the callback
rule. The six reason sentences are in `agents/specs/phase-4-automations.md` MU12, and SR23 points
at them. The callback is in SR25 and SR26. D-392 records it.
