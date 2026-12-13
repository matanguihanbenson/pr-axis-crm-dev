# Prohibited data, the healthcare exclusion, spec

Status: pending riv. Decision: D-393.

This file records one launch blocker: we do not serve healthcare. Our app does not meet the US
health data rules, and we do not sign their vendor agreement. We must not become a vendor that
holds patient records.

The decision has two halves, and both are needed. The first half is the words a client reads. The
second half is the action we take when a clinic tries to use us anyway. A line in the Terms
protects us only when we also act like it. So this file covers the words and the enforcement.

It adds no screen and no table. It names the words, the removals, the takedown and the tasks.

## 0. The words

1. **PD1.** **Protected health information** is information about a person's health, care or
   treatment that can identify the person.
2. **PD2.** A **covered entity** is a doctor, a clinic, a hospital, an insurer or another
   organisation that the US health rules cover.
3. **PD3.** A **business associate** is a company that handles health information for a covered
   entity, and the US rules apply to it in full.
4. **PD4.** A **BAA** is a Business Associate Agreement, the contract a business associate signs
   with a covered entity. The signature is what makes the company responsible for the health
   rules.
5. **PD5.** **Sensitive personal information** is the name our own law, the Philippine Data Privacy
   Act, gives to data that needs more care, and health data is on that list.
6. **PD6.** A **data privacy officer** is the person a company names to answer privacy questions
   and to speak to the privacy regulator.

## 1. What we may not hold

1. **PD7.** No business may store these in our app, in a field, a note, a message, an attachment, a
   booking answer or an import:
   1. a patient record;
   2. a diagnosis;
   3. a treatment note;
   4. a prescription;
   5. a lab result;
   6. an insurance claim detail;
   7. a note that names a patient's condition.
2. **PD8.** A normal business may still keep what it keeps today: a name, a phone number, an email
   address, an appointment time, and the name of a service the business sells. A dentist's
   receptionist books appointments too, and a booking that says "cleaning, 9:00, Tuesday" is not a
   patient record.
3. **PD9.** The test is one question: does this text say something about a person's health, care or
   treatment? A yes means the text is prohibited. A name, a phone number and a time are not
   health data, even when the business is a clinic.
4. **PD10.** A business may not use the app to run a clinic, a dental practice, a therapy practice,
   a laboratory or any other health service, and it may not sign up as one. The kind of business is
   the first check, and the data is the second.

## 2. The public words

Three places carry the rule. Each has the exact text, and one line on what it is for. A lawyer
reads them before they go live.

1. **PD11.** The Terms of Use clause. It goes in a section called "Health information", or in
   "What you may not do" when the Terms hold one.

> You may not put protected health information in this service. Protected health information is
> information about a person's health, care or treatment that can identify the person. It includes
> a diagnosis, a treatment note, a prescription, a lab result and an insurance claim. We do not
> sign a Business Associate Agreement, and we are not a business associate under the US health
> rules. If an account holds this data, we suspend it, and then we end it, as our prohibited data
> policy says.

   What it is for: it tells a clinic the answer before signup, and it gives us the written ground
   to suspend.

2. **PD12.** The Acceptable Use clause. It goes in the Acceptable Use Policy, and the Terms point at
   it.

> Do not use this service to store or send protected health information, as the Terms of Use define
> it. Do not use it to run a clinic, a dental practice, a therapy practice or another health
> service. We may suspend or end an account that does.

   What it is for: it is the rule an admin reads before a suspension, and it names the health
   trades in plain words.

3. **PD13.** The signup sentence. It is one tick box above "Create account", and the tick is
   required.

> I will not store patient records or any other health information in this service. I have read the
> Terms of Use.

   What it is for: the client says yes once, at the door, in their own words, so a later removal is
   not a surprise and is not a dispute.

4. **PD14.** The three texts change together, and a lawyer reads all three before launch. A change
   to one is a change to all three in the same task, because a client must not read a weaker rule
   in one place than in another.
5. **PD15.** The words are English only, as the rest of the app is. A translation is a later
   change, and it needs a lawyer too.

## 3. What we remove

The default is no health anywhere a client or a visitor can see it. These are the places to check.

1. **PD16.** The industry picker. No health industry is in it, and no health trade is a choice in
   Setup, in onboarding or in the Add a business dialog. The list does not exist yet: D-205 and
   D-213 defer `lib/niches.ts`, and the businesses spec B6 uses it when it lands. The rule binds
   that list on the day it is written. No clinic, dentist, doctor, therapy, laboratory, pharmacy or
   hospital entry.
2. **PD17.** The templates. No onboarding template, module default or seed uses a clinic, a dentist,
   a therapy practice or a medical office. The examples name a normal trade.
3. **PD18.** The demo and the previews. The demo tenant, `/preview/[slug]` and
   `/client-preview/[slug]` show no patient, no diagnosis and no clinic. A demo person is a made up
   customer of a normal business.
4. **PD19.** The marketing copy. No landing page, signup page, login page, page title, meta
   description, email or social post names health, patient records, HIPAA or a clinic as something
   we do. The repo holds no landing page today: `app/page.tsx` sends the visitor to `/dashboard`.
   The rule binds any page added later.
5. **PD20.** The help. No client help article and no admin help article shows a clinic, a patient or
   a health example, and no article tells a client how to set up a health practice. The help
   articles live in `lib/guides-content.ts` and the runbook lives at `/admin/help`. This spec does
   not edit either.
6. **PD21.** The screenshots and reports. No image, no demo video and no report in `agents/reports/`
   or `docs/` shows a patient or a clinic as a customer of ours.
7. **PD22.** Setup itself is not a health setup. The four setup steps, the sender screen and the
   sending copy use a normal business. A clinic that reaches Setup is already at the wrong door, and
   PD29 stops it there.

## 4. What happens when we learn

We learn it from the client's own words, not from their records. The steps are in order, and the
next step waits for the one before it.

1. **PD23.** **Who may see it.** Nobody new. No person here opens the record, the note, the message,
   the attachment or the booking to check the claim. The facts in SR1 of
   `agents/specs/support-runbook.md` are the only facts a support person reads, and that rule does
   not change for this case. The owner reads the client's message or listens on the call, and reads
   the public words on the client's own site.
2. **PD24.** **Which SR1 fact shows it.** None of the seven does. The seven facts are the business
   name, the plan, whether sending is on, the failed run count, the last failure reason, the setup
   count, and the health state. None of them carries a record. So we learn it in one of four ways
   that need no look at data:
   1. the client says so on a call, in ticket text or in an email;
   2. the client writes it in an onboarding answer;
   3. the client asks us to sign a BAA;
   4. the client's own public page or advert says it is a clinic, or names a health service.
   The person who hears it writes the sentence the client used, and no record. The owner confirms
   it, and the call becomes a takedown, not a support case.
3. **PD25.** **Stop the flow.** On the same working day, before any talk about the data, the admin
   turns sending off and closes the public booking page for that business. No new record arrives
   after that minute. Nothing is deleted yet, because the client must take their own data out.
4. **PD26.** **The notice.** The owner sends these words, with the date filled in:

> We have learned that this account holds patient health information. Our Terms of Use do not allow
> that, and we do not sign a Business Associate Agreement.
>
> Sending is off and your public booking page is closed from today.
>
> Please export what you need and delete the health records. You have 14 days, until <date>.
>
> On that date we end the account and delete its data. We cannot keep it.
>
> We can help you move a normal business record set to another tool. We cannot read or move a
> patient record.

5. **PD27.** **The window.** The client has 14 days from the notice to export and delete. We give no
   help that reads a record, and we take no copy. We check one thing only: whether the business
   still holds data, which the panel already shows as a count.
6. **PD28.** **The termination.** On day 14 the account ends and the data is deleted. The 30 day
   keep window in B27 of `agents/specs/businesses.md` does not apply here, because the reason for
   the removal is the data itself, and the client has had 14 days to export. The note in the audit
   log says "removed: prohibited data" and holds no record.
7. **PD29.** **The door.** A clinic that asks to sign up is refused at the door with the words in
   PD31, not taken in and removed later. A signup that names a health business is refused on the
   server, and the refusal writes a health event with the cause only.
8. **PD30.** **The runbook link.** The person on the call follows `agents/specs/support-runbook.md`
   for the call itself. This section adds no access and no screen. The runbook gains one call for
   the clinic that rings to sign up, and one line that points at PD35 and PD26. That is task T-140.

## 5. The Philippine angle

1. **PD31.** Our own law applies whatever the US rules say. The Data Privacy Act of 2012 treats
   health information as sensitive personal information, so we keep the basics below for every
   client, clinic or not.
2. **PD32.** The basics, and where we stand today:
   1. **Encryption in transit. We have it.** `next.config.ts` sets Strict-Transport-Security, and
      the host serves the app over HTTPS only.
   2. **Encryption at rest. We have it.** The database host encrypts its storage, and the app
      encrypts provider credentials and tokens with `lib/utils/crypto.ts` before it stores them.
   3. **Access control. We have it.** Row Level Security is on every table, as `rules.md` requires,
      and a session reads one tenant only. The admin face reads metadata, never a client record.
   4. **A privacy policy. We do not have it.** No `/privacy` route exists in this repo.
   5. **A person named for privacy questions. We do not have it.** No name and no contact address
      for a data privacy officer is in this repo.
3. **PD33.** Two tasks cover the two gaps: T-141 writes the privacy policy page, and T-142 names the
   privacy person and puts the contact in the policy and in the footer.
4. **PD34.** A privacy request from a person in a client's list is the client's to answer, because
   the client is the one who collected the data. Our part is the hard delete in the admin face,
   which `pr-axis-crm-admin-actions-spec.md` section 4.4.5 already builds. We do not become the
   handler of that person's data.

## 6. What we say to a clinic

1. **PD35.** On a call, in a chat or in an email, use these words and do not add to them:

> We do not serve clinics or any health practice. Our service is not built for patient records, and
> we do not sign a Business Associate Agreement. So I cannot take your signup.

2. **PD36.** When the clinic presses, use these words:

> No. That will not change. If you need a CRM for a clinic, you need one that signs a BAA. We do not.

3. **PD37.** Do not apologise, do not offer a waitlist, and do not say "not yet". Say no once, then
   say no again if asked. Do not explain the law, and do not name a competitor.
4. **PD38.** Do not offer to take the clinic's data "just for setup" and remove it later. That is the
   vendor role we refuse.

## 7. Later, before we serve healthcare

1. **PD39.** Serving healthcare is closed until all of these are true, and the owner reopens it in
   `DECISIONS.md` with a new entry:
   1. a separate tier for health businesses, priced and sold on its own;
   2. separate storage for that tier, so a patient record never sits beside a normal client's data;
   3. a signed BAA with each health client;
   4. a named data privacy officer with a contact address;
   5. a written risk review, kept in the repo, that lists the risk and the control for each one.
2. **PD40.** A partial answer is no answer. A signed BAA without separate storage, or a tier without
   a privacy officer, does not open the door.

## 8. What this does not do

1. **PD41.** This spec does not make us compliant with HIPAA or with any other health rule. It keeps
   us out of the role that would need that compliance.
2. **PD42.** It does not stop a determined user. A person can type a diagnosis into a note today. We
   act when we learn it, and PD23 to PD28 are that action.
3. **PD43.** It is not legal advice. A lawyer reads the three texts in section 2 before they go live,
   and the owner signs off.

## 9. Checks

1. `tests/prohibited-data-terms.test.mjs`, PD11, PD12 and PD13. The three texts are on the pages and
   in the signup form, word for word from this file, and the signup form cannot submit without the
   tick. Fails before: no Terms page and no tick.
2. `tests/prohibited-data-no-health.test.mjs`, PD16 to PD21. No health trade, template, demo,
   landing copy or help article matches the health word list. Fails before: no such check.
3. `tests/prohibited-data-takedown.test.mjs`, PD25 and PD28. A takedown turns sending off, closes
   the public booking page, writes the notice date, ends the account on day 14, deletes the data,
   and writes no record or name in the audit note. Fails before: no takedown path.

## 10. What this change does not do

- No app code, no migration and no new screen. This file is the decision and the words.
- No edit to the client help, to `lib/guides-content.ts` or to another spec. The runbook gains its
  call through T-140, and the help gains its wording through T-139.
- No refund and no credit rule for a takedown. A refund is a conversation with the owner, and the
  notice says nothing about money.
- No block on a client who is a clinic but holds no health data. PD10 refuses the trade, and PD9
  decides the data.
- No change to the seven facts in SR1 and no read access for support.

## 11. Questions for the owner

None. The owner decided the exclusion, the no BAA rule and the enforcement on 11 Dec 2026. D-393
records it. The 14 day window in PD27 and the day 14 ending in PD28 are my call, because the owner
named the steps and left the number open. The health word check in section 9 is the owner's
"enforce it, not just write it down", and it is T-143.
