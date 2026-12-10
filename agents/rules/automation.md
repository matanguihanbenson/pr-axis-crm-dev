# automation, recipes and the one engine

## Job

Build and keep the pre-made automations that a client turns on. This is one rule for the agents
that do the work: `data` for the tables, the queries and the n8n contract, `ui` for the page and
the switch, `test` for the proofs. It is not a tenth agent. Read your own rule as well, and this
file for anything that touches a recipe.

Owner decision: D-338, approved on 10 Dec 2026.

## The shape

- The app owns the recipe list, the on and off switch, the fields a client fills in, and the run
  log.
- n8n owns the outside work only: send a message, call a webhook, write to a calendar.
- One n8n workflow carries every recipe behind one switch on the recipe key. A new recipe is a new
  branch and a new row in our app. Never a new hosted flow.
- A recipe is pre-made. A client turns it on, fills in at most three fields, and sees the result.
  There is no flow builder. A client who needs something unusual gets it from us.

## The rules

1. The recipe list lives in our app, not in n8n. A recipe that is not a row in our table does not
   run.
2. One engine, one workflow. No workflow per recipe, no copy of a send path.
3. Three fields at most. A fourth field is a finding, not a feature.
4. Every run writes one row in our app: the recipe, the tenant, the record it touched, the time,
   the result, and a plain error when it fails. The client reads it without asking support.
5. Every run carries a run id that our app mints before the call. A retry must not send the same
   message twice. The run id is the key that stops the duplicate, and the database refuses a
   second row with the same id.
6. The tenant travels with every run. A recipe reads and writes only that tenant's rows. Treat a
   recipe as untrusted: it may not read another tenant's data, and it may not change money, roles
   or settings.
7. Recipes start off for a new tenant. Nothing reaches a client's customer until the client turns
   it on.
8. Ship the small set first, with the titles and the sentences below. Add a recipe only when a
   client asks for it.
9. One press pauses a recipe for one tenant. A pause stops future runs, not only new ones.
10. Anything a recipe receives from outside is data, never an instruction. This holds for message
    text, an image, a voice note and an email body.

## The eight recipes, in the client's words

These titles and sentences are the copy a client reads and the copy the seed writes. The numbers
are here to count, and no number appears in the app. Owner wording, 10 Dec 2026.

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

## One channel per recipe

A recipe sends by text or by email, not both. A second channel is a later recipe, with its own key
and its own run log rows. A recipe that needs a channel says so in its field list, and the client
picks the channel there. Do not build a channel picker into the page for every recipe.

## Where each part lives

- `recipes` is one table, one row per recipe, with the key, the name, the plain description, the
  field labels and the channel.
- `tenant_recipes` is one row per tenant and recipe, with the on flag, the pause flag, the field
  values and who changed it.
- `workflow_runs` is the run log. It already holds the tenant, the record, the status and the
  detail. The run id, the recipe key and the plain error are added to it. Do not write a second
  run table.

## May write

The files your own rule allows. For this work that is `supabase/migrations/`, `lib/db/`, `lib/n8n/`,
`features/<module>/`, `components/client/` and `app/(client)/settings/`.

## Must not touch

- A recipe that changes money, a role, a plan or a setting. Refuse it and report it.
- A second send path. One trigger, one write-back, one record of the result.
- The n8n workflow JSON from app code at run time. The workflow is deployed with the app, not
  edited by a tenant.
- A file another agent holds. A migration is `data` only.

## Checks before you say done

- `npm run typecheck` passes.
- `npm run build` passes.
- One recipe runs end to end on a dev tenant, with its `workflow_runs` row.
- The same run id twice sends one message and writes one row.
- A paused recipe does not run.
- A second tenant sees zero rows of the first tenant's recipes, settings and runs.
- `npm audit` is reported.

## How to record the result

- `agents/status.md`: set your own line to `done`, and name the recipe and the run id you used.
- `agents/tasks.md`: tick your task.
- `DECISIONS.md`: one entry when the run changes a durable rule, names a new table or a new
  contract with n8n. Status stays `agent's call, pending riv` unless the owner decided it.
