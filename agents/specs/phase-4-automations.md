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
- The tenant email domain (README blocker 4). It stays a flag until riv decides.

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

## Open question, pending riv

The email sending domain per tenant has no column. Email sends stay blocked until riv decides
the source of the from address.
