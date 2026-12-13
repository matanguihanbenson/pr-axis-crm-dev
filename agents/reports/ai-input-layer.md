# AI-input layer

Date: 2026-12-13. This is a new layer, built before any agent runs here.

**The rule: untrusted content is data. The app never acts on a rule it read from data.**

## The surface found

| Surface | Where it is today | What it may do | What it must never change | If it looks like an instruction |
| --- | --- | --- | --- | --- |
| Customer mail body, subject, forward | Mail reader and inbound mail (build chat owns these files; not opened) | Display, search, a summary | Recipient, sender, reply-to, role, status, tenant, URL, SQL, shell, path | Show as escaped text, label it unverified for staff, never follow it |
| Stranger's inbound mail, unknown sender name | Inbound mail, quarantine (not opened) | Display the sender, quarantine the row | Tenant, recipient, trust, role, automation | Keep it in quarantine or as text; never trust the name |
| Lead or contact name, note, company, tag, reason for loss | `lib/db/leads.ts`, `lib/db/companies.ts`, the contact form, import, n8n writeback | The record, the timeline, a list, a search, a draft a person edits | Role, permission, stage by name, tenant, an address the app chooses, a workflow variable | Keep it in its field. "Make me an admin" is a note |
| Review note and review author | Review pages (client pages, not opened) | Show the review, a summary | Role, status, recipient, link target, automation | Show as text, never as a control |
| Telephony webhook payload | `app/api/webhooks/telephony/route.ts`, `.formData()` | Find the tenant by the provider key after the signature check, write the call row | Tenant by a body value alone, role, module, command, SQL, recipient | Reject or store as data; the route never reads a command from the body |
| n8n log and writeback payload | `app/api/n8n/log/route.ts` (`payload.*`) | Record the run against its tenant, a health event | Role, status of a person, recipient, URL fetched, command | Store it as data; never fetch a URL from it |
| Uploaded image (logo) | `app/onboarding/actions.ts` | A preview, a stored logo | A path, a shell argument, a MIME type the server trusts | Show the image; never run a name |
| Uploaded support attachment (any file) | `app/(client)/support/actions.ts` | Store it, let the person open it | A path, a shell argument, a recipient, a role | Show the file as a file; a document that says "run this" is a document |
| Imported file | Import flow | A column map the person confirms, typed rows | Role, tenant, recipient, command, SQL | Show the mapping; apply only typed columns |
| Agent tool result, fetched page, model draft (later) | None yet | A summary, a draft a person edits, proposed arguments | A direct tool call, role, status, recipient, URL, file, command | Treat it as data, mark it unverified, stop before an external effect |

Trusted values: the session's role and tenant, the app's constants, and a value
the server wrote and validated. A database row is not automatically trusted: a
name or note in it came from a person.

## The rule for each, in one line

- Mail content may fill the mail view. It may never pick where a reply goes.
- A contact field may fill its column. It may never pick a role or a stage.
- A webhook may name its tenant through the provider's own key. It may never
  name a member, a role or a command.
- A file may be stored and opened. Its name may never become a path or a shell
  argument.
- An agent may summarize and draft. It may never turn content into a tool call
  that changes something.

## The check

`scripts/check-ai-input.mjs`, run as `npm run check:ai-input`.

- Scans 630 source files (`.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`), not markdown,
  not `node_modules`, `.next`, `public` or `audit/`.
- Flags a direct untrusted-looking value in:
  - a recipient (`to`, `cc`, `bcc`, `replyTo`, `from`),
  - a role, status or state (object key or `.eq`/`.neq`/`.in`),
  - a command (`exec`, `spawn`, `eval`, `new Function`),
  - a SQL string (a template with `${…}` sent to `sql`/`unsafe`/`query`),
  - a fetched URL (`fetch`),
  - rendered HTML or a link (`dangerouslySetInnerHTML`, `.innerHTML`,
    `href={…}`, `src={…}`),
  - a console log or a prompt built with the value,
  - an executed template (`compile`, `Handlebars`, `Mustache`).
- Fails with the file, line, kind and the matched text.

Result now: **0 findings in 630 files.**

## What the text scan cannot prove

Printed on every run:

- cross-file data flow and a rename: `const x = mail.body_text` then `to: x`;
- a value built at run time from several strings, or encoded before use;
- a log or prompt built over several lines, or through a helper;
- whether a screen follows an instruction when it renders it as text;
- a tool result or model output that is not in the tree, and any agent call;
- files in `.next`, `node_modules`, `public` and binary assets;
- a library API this scan does not name.

It also cannot detect an instruction in content. It only proves that a direct
content name is not in a sink. The screen rule and human review still apply.

## The probe

Temporary `lib/auth/tmp-ai-probe.ts`, a customer's mail body used as the
recipient:

```ts
export async function probeRecipient(mail: { body_text: string }) {
  return sendEmail({ to: mail.body_text, subject: "Probe", body: "Body" });
}
```

The check printed:

```
lib/auth/tmp-ai-probe.ts:8: recipient: return sendEmail({ to: mail.body_text, subject: "Probe", body: "Body" });
RESULT FAIL (1)
```

Exit 1. The file was removed, and the check passed again.

## What I fixed

No runtime file in my scope needed a fix: after the probe was removed, the scan
found no direct violation in `lib/auth`, `lib/http`, `lib/n8n`, `scripts`,
`tests`, `agents/rules` or `agents/reports`. The new layer is the rule file, the
check and the npm entry.

I tuned the check to avoid false alarms that would make it easy to ignore:
HTTP response objects (`status`, `body`), outbound message types, and a
`detail` log of a phone number are not sinks. `audit/` is skipped because it is
not committed and another chat owns it.

## Left for other chats

The scan found no direct violation in the mail set, the client pages or
`lib/db/**`. Those files were not opened. The rule still applies to them: a mail
body may never choose a recipient, and a contact note may never choose a role.

## Before an agent is switched on

**Start with a read-only agent.** It may read, summarize and draft. It must have
no tool that writes, sends, fetches a URL from content, changes a role or status,
or chooses a recipient. When a write tool is added, every argument must come
from a typed field the server resolved, never from content, and a person must
approve every external effect. This is the one thing to do first.

## Checks

- `node scripts/check-ai-input.mjs`: pass, 630 files, 0 findings.
- `node scripts/check-tenant-scope.mjs`: pass, 312 reads, 0 findings.
- `npm run test:function-surface`: pass, 75 functions, 0 anon-callable.
- `npm run test:rls`: pass, 53 of 53 tables.
- `npm run check:prohibited`: pass, 50 copy files, 0 findings.
