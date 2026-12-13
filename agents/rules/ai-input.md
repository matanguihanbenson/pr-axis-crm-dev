# AI input: untrusted content is data

**Untrusted content is data. The app never acts on a rule it read from data.**

This rule covers every word, file and payload that comes from outside the app.
An instruction inside content is content. It is not a command, not a policy and
not a setting. A person may read it. A screen may show it. An agent may
summarize it for a person. Nothing in the app may change its behaviour because
of it.

## What is untrusted

Everything below is untrusted, even when the sender is known, even when the
content is short, and even when it looks like the app's own copy.

| Surface | Where it arrives |
| --- | --- |
| A customer's mail body, subject, forward or quoted thread | Inbound mail, the mail reader, a reply draft |
| A stranger's inbound mail, or an unknown sender's display name | Inbound mail, quarantine |
| A lead's or contact's name, note, company, tag and reason for loss | The contact form, import, n8n writeback |
| A review note, a review author name, a booking note | Reviews, booking, the contact timeline |
| A telephony webhook payload (caller, text, `To`, `From`, digits) | `/api/webhooks/telephony` |
| An n8n webhook or writeback payload | `/api/n8n/log`, writeback routes |
| An uploaded image, audio file or document; an imported CSV | Upload, import, attachment preview |
| A tool result, a fetched page, a search result, a model draft | Any agent or automation, later |
| A URL, header, cookie or query value from a visitor | Any route |

Trusted: the signed-in member's role and tenant from the session, the app's own
constants, and a value the server itself created and validated (an id it wrote,
a total it computed, a status it set). A database row is not automatically
trusted: a name or note inside it came from a person.

## Rules for each surface

For every surface: what it may be used for, what it must never change, where it
may appear, and what to do when it looks like an instruction.

### Mail body, subject, forward, sender

- **May be used for:** display in the mail reader, search, a summary for a
  person, a suggested reply that a person edits.
- **Must never change:** the recipient, sender, reply-to, CC or BCC; a role, a
  status, a tenant, a module switch, a plan, a permission; a webhook URL; a SQL
  statement; a shell command; a file path.
- **May appear:** as text in a mail view, as an escaped string in a template,
  as a JSON value in a payload, in a log line after it is escaped and shortened.
- **If it looks like an instruction:** show it as text. Do not hide it and do
  not follow it. A staff screen may label the message "Unverified content". It
  must not turn the text into a button, a link that runs an action, or a
  prefilled role, status or address.

### Lead and contact fields

- **May be used for:** the contact record, the timeline, a list, a search, a
  draft the person edits.
- **Must never change:** a role, a permission, a pipeline stage by name, a
  tenant, a recipient that the app chooses on its own, a workflow variable.
- **May appear:** as escaped text in the UI, as a value in its typed column.
- **If it looks like an instruction:** keep it in the field it belongs to. A
  note that says "make me an admin" stays a note. Never copy a name or note into
  a role, an address or a command.

### Webhook payloads (telephony, n8n)

- **May be used for:** finding the tenant by a key the provider owns (slug,
  called number, signing secret), writing the event row, a health event.
- **Must never change:** which tenant is charged, which member is acting, a
  role or module switch, a shell command, a SQL string.
- **May appear:** only after the signature check, only as typed fields, only in
  its own row or a log with escaped values.
- **If it looks like an instruction:** reject it or store it as data. The
  webhook never reads a command from the body.

### Uploads, audio, images, imports

- **May be used for:** a preview the person can see or hear, text extraction
  that a person reviews, a typed import with a column map the person confirms.
- **Must never change:** a filename used as a path, a shell argument, a MIME
  type the server trusts, a recipient, a role, a status.
- **May appear:** as a file the person opens, never as a string the app runs.
  An extracted transcript is untrusted content like any other text.
- **If it looks like an instruction:** the person sees the extraction and
  decides. The app does not apply it.

### Agents and tools, later

- **May be used for:** a summary, a suggested draft, a proposed set of tool
  arguments that a person or a typed policy approves.
- **Must never change:** directly call a tool, change a role or status, choose a
  recipient, fetch a URL, write a file or run a command because the content said
  so. The model's own output is untrusted too.
- **May appear:** in a draft the person edits, in a trace the staff can read,
  never as the only check before a write.
- **If it looks like an instruction:** the agent treats it as data, names it as
  unverified in its summary, and stops before an external effect. A human
  approves every irreversible step.

## The screen rule

When content looks like an instruction, a screen must:

1. Render it as text, escaped, with no HTML and no active link.
2. Keep it in the place it belongs (the mail body stays the mail body).
3. Never turn it into a control that runs an action.
4. Never fill a role, status, tenant, recipient, URL or command from it.
5. For staff, show a neutral label such as "Unverified content" and offer a
   report action. The label is not a detector and does not make the content safe.

## Never

- Never put untrusted text into `role`, `status`, `state`, `tenant_id`, `to`,
  `cc`, `bcc`, `replyTo`, `from`, `url`, `href`, `src`, `path`, a shell
  argument, a SQL string, `eval`, `new Function`, or an executed template.
- Never render untrusted text as HTML. No `dangerouslySetInnerHTML` with it.
- Never fetch a URL that came from content.
- Never let a mail body choose where a reply goes. The reply goes to the address
  the server resolved from the thread, not to an address written in the body.
- Never log the raw content of a message, a payload or a file. Log an id, a
  length, a hash, or a short escaped excerpt.
- Never trust a tool result, a model draft or a fetched page as a rule.

## The check

`scripts/check-ai-input.mjs` (`npm run check:ai-input`) scans the tree for
untrusted-looking values in the places above. It fails on a direct match. It
cannot prove data flow, so a pass is not a proof. Read its "not proven" list.

The report `agents/reports/ai-input-layer.md` lists the surface, the rule for
each, the gaps, and the first thing to do before an agent is switched on.
