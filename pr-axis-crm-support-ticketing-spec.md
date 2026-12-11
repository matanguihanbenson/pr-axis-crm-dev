# pr-axis CRM Support ticketing spec (coding-agent build spec)

DRAFT for riv's approval, NOT sent anywhere.

Repo: the pr-axis CRM platform repo (the same repo as the platform spec). This spec adds a support ticketing system: a client submits a ticket from their own app when something is wrong or they need help, and the admin (pr-axis) answers it from the admin app. It adds a Support page to the client app, a Support page to the admin app (with a new sidebar link), a Support tickets section to the Client Details page, two new tables, and a storage bucket for attachments. It does not change any existing page, any existing action, or any existing data, except the admin sidebar gains one link (see §3).

Stack: same as the platform spec §3.6 (Next.js 16.4.5, React 19.3.1, TypeScript, Tailwind CSS 4.3.5, Supabase, Vercel). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time, never Node 20 or 25.

Companion specs: the platform spec (pr-axis-crm-platform-spec.md, the full build spec, §5 has auth and roles, §7 has the client app screens, §8 has the admin app, §11 has the error taxonomy), the Clients page spec (pr-axis-crm-clients-page-spec.md), the Clients, Add Client, and Onboarding admin spec (pr-axis-crm-clients-onboarding-spec.md, the details page this spec extends), the admin sidebar refactor spec (pr-axis-crm-admin-sidebar-refactor-spec.md, the sidebar this spec adds a link to, its §6 is the Workflows page and its §7 is the Reports page), the admin actions spec (pr-axis-crm-admin-actions-spec.md, the details page actions, its §4.7 is Support, its §12 decision 1 was the ticketing system, resolved by riv 28 Nov 2026), the theme spec (pr-axis-crm-theme-spec.md), the toast notification spec (pr-axis-crm-toast-notification-spec.md, every action in this spec shows a toast), rules.md (the full rule set), AGENTS.md (the short version, repo root). Read all of them before writing code. This spec is the authority for the support ticketing system. If it disagrees with the platform spec, the sidebar refactor spec, or the admin actions spec on ticketing, this spec wins and the other spec must be corrected to match.

## 0. How to read this spec (rules for the coding agent, read first)

This spec is the authority for the support ticketing system. If it disagrees with AGENTS.md, rules.md, the platform spec, the sidebar refactor spec, or the admin actions spec on ticketing, this spec wins and those files must be corrected to match.

Read AGENTS.md and rules.md in full before writing code in every build phase (§10). They contain the rules that apply to every file in this repo: version pinning, DRY, comments, security, structure, copy.

Do not invent a table, field, component, route, or endpoint that is not in this spec or the platform spec. If one is missing, flag it, do not create it.

No em-dashes in any user-facing copy. Use commas or periods. American English throughout.

Never invent copy. Every label, heading, button, dialog, and message comes from this spec, the platform spec, or a source riv approved. If copy is missing, flag it, do not write your own.

Every feature covers the full lifecycle and has loading, empty, and error states where it applies.

Use Astryx components for all standard UI. Inventory them via the CLI first and use only confirmed components and props. Pin the version. Record it in the README.

DRY (rules.md §3): before writing a new function, component, or route, search the codebase for one that already does it. If it exists, reuse it. If two methods do the same thing, delete one and update all callers. When you fix a bug, search for the same logic elsewhere and eliminate the duplicate first, then fix it once. There is ONE ticketing system in this repo. No page builds its own ticket list, its own reply box, or its own status change.

Comments (rules.md §1 and §2): a comment explains WHY, not WHAT. Never restate the code. No file-header summaries, no commented-out code, no TODO without an owner and a condition. A comment must be updated or deleted in the same change as the code it describes. Find the root cause first. A timing workaround (setTimeout(..., 0), a forced re-render, an artificial delay) is allowed only when the cause is in a third-party library or a browser quirk, and its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. Never copy a workaround to another component.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project. Do not touch the onboarding repo.

Report progress at the end of each build phase (§10): what was built, what was tested, what failed. Report QA as pass/fail per gate (§11). If any gate fails, say which one and why, and do not claim the work is done.

## 1. What this is

A support ticketing system for the CRM platform. A client (a business owner or their staff) submits a ticket from their own app when something is wrong, or they need help, or they have a question. The admin (pr-axis, riv and Marcus) sees the ticket in a queue, answers it, and tracks it until it is fixed and confirmed. The client and the admin talk in a thread on the ticket, the client can attach a screenshot, the admin can leave an internal note the client never sees, and the ticket has a status, a priority, a category, and an assignee, so nothing falls through the cracks.

The system has three faces. The client face is a Support page in the client app, where the client lists their tickets, submits a new one, reads the replies, and confirms a fix. The admin face is a Support page in the admin app, with a queue of every ticket from every tenant, and a ticket detail view with the full thread, internal notes, assignment, and status controls. The tenant face is a Support tickets section on the Client Details page, showing that tenant's tickets, so the admin can see a client's history while they are already looking at that client.

A ticket is not an email and not a chat message. It is a tracked record with a number (PR-1234), a status, a priority, a category, an assignee, and a thread, so the admin can sort by what needs a reply, see how long a client has been waiting, and prove a fix was delivered. The admin's notification preferences gain two new types for ticketing (see §8), so the admin is told when a ticket arrives and when a client replies.

## 2. Decisions locked (riv, 28 Nov 2026)

A client submits a ticket from their own app, on a Support page in the client app. A ticket has a title, a category, a priority, a description, and optional attachments (up to 5 files, 10 MB each). The client picks the category and the priority (default Normal). The ticket number is PR-1234 (a platform-wide sequence, see §6).

The admin answers from the admin app, on a Support page (/admin/support) with a queue of every ticket from every tenant, and a ticket detail view with the full thread. The admin can also create a ticket on behalf of a client (for example, the client called, the admin logs it).

The sidebar gains one link, "Support", after Clients and before Workflows, so the order is Dashboard, Clients, Support, Workflows, Reports, System. The Support link has a badge showing how many tickets need a reply (see §4.1). The sidebar refactor spec is updated to match this spec.

Ticket statuses are Open, In progress, Waiting on client, Resolved, Closed. A client reply to a Resolved ticket reopens it to Open. A Resolved ticket with no client reply in 7 days auto-closes. The full lifecycle is in §5.

Priorities are Low, Normal, High, Urgent. The client picks one when submitting (default Normal). The admin can change it. The response-time targets are Urgent 4 hours, High 1 business day, Normal 2 business days, Low 3 business days. These are targets, not a contractual SLA, and the queue shows how long a client has been waiting.

Categories are Billing, Technical, Account, Automation, Data, Integration, Onboarding, General. The client picks one when submitting. The admin can change it.

An admin can leave an internal note on a ticket (a message with is_internal = true). The client never sees it. It is marked "Internal" in the thread.

Attachments live in a Supabase Storage bucket ticket-attachments, private, RLS. Max 10 MB per file, max 5 per message. Allowed: images (png, jpg, webp, gif), PDF, CSV, TXT. No executables, no zip in v1.

Every ticket action is audit logged, and shows a toast (per the toast notification spec). The client is notified by email when the admin replies, when a ticket is resolved, and when a ticket is closed. The admin is notified (per their notification preferences) when a ticket is submitted and when a client replies.

A client sees only their own tenant's tickets. They never see another tenant's tickets, never see internal notes, and never see the admin queue. The server enforces this with RLS and with a tenant check on every ticket endpoint, not just the page.

Satisfaction rating, resolved by riv, 28 Nov 2026. After a ticket closes, the client can rate the support, 1 to 5 stars, with an optional comment. One rating per ticket, submitted once, and it stays even if the ticket is reopened and closed again. The rating shows on the ticket detail (both faces), in the admin queue (a Rating column), and in the Reports page (a Support satisfaction section, see §4.5). The close email includes a link to rate it. The rating columns are in §6, the prompt and display are in §4.3, the Reports section is in §4.5.

Knowledge base and FAQ, resolved by riv, 28 Nov 2026. A help centre with guides, built as a separate spec (pr-axis-crm-help-centre-spec.md). The guides are markdown files in content/guides/ in the platform repo, one per topic, in the eight ticket categories. The client Support page links to the Help centre ("Browse guides before submitting a ticket"), and the "New ticket" form suggests up to 3 guides for the category the client picks. The client can read a guide and decide not to submit. The ticket form still has its Submit button.

## 3. Where it lives

Client app, Support page (/support). A new top-level page in the client app, reached from a "Support" link in the client sidebar. The page lists the tenant's tickets (see §4.2), with a "New ticket" button. A ticket detail view (/support/[ticketId]) shows the ticket and its thread (see §4.3). The Support link has a badge showing how many of the tenant's tickets have an unread admin reply.

Admin app, Support page (/admin/support). A new top-level page in the admin app, reached from a new "Support" link in the admin sidebar, after Clients and before Workflows. The sidebar order becomes Dashboard, Clients, Support, Workflows, Reports, System. The Support link has a badge showing how many tickets need a reply (see §4.1). The page is the queue (see §4.1). A ticket detail view (/admin/support/[ticketId]) shows the ticket and its thread (see §4.3).

Client Details page, Support tickets section (§4.12.7 of the admin actions spec, added by this spec). A section on the details page (/admin/clients/[tenantId]), after the Admin actions card and before the Danger zone, showing that tenant's tickets (number, title, status, priority, last update), each linking to the ticket detail, with a "New ticket" button that creates a ticket for this tenant.

No new top-level page outside these three. The ticket detail views are full pages, not modals, not drawers. The "New ticket" form is a full page on the client app (/support/new), and a dialog on the admin app (when creating a ticket for a tenant).

## 4. The admin queue and the client list

### 4.1 The admin queue (/admin/support)

Columns, in order: Ticket (the number PR-1234 and the title, the title links to the ticket detail), Tenant (the business name, links to the Client Details page), Category, Priority, Status, Rating (stars, or "-" if the ticket has not been rated, sortable, highest first and lowest first), Assigned to (the admin's name, or "Unassigned"), Last update (the time of the last message, client or admin), Waiting (how long since the client last replied or since submission, shown as "2h", "1d", "3d", in the error colour when it is past the response-time target for its priority).

Filters: Status (All, Open, In progress, Waiting on client, Resolved, Closed), Priority (All, Low, Normal, High, Urgent), Category (All, and the eight categories), Tenant (a dropdown of all tenants), Assigned to (All, Unassigned, and each admin), and a search box (searches the ticket number, the title, the tenant name, and the message bodies). The URL reflects the filters, so a filtered view can be shared.

Sorting: default "Urgent first, then waiting longest" (priority Urgent, High, Normal, Low, and within each priority, the longest waiting first). The admin can also sort by Last update (newest first) and by Ticket number (newest first). The sort is in the URL.

Pagination: 20 per page. A count at the top says "N tickets" for the current filter.

The sidebar badge: the number of tickets that need a reply, which is the count of tickets in status Open or In progress where the last message is from the client (so the client is waiting for the admin). The badge shows on the Support link, and clears when the admin replies.

The queue has a "New ticket" button (creates a ticket on behalf of a client, see §4.4).

Empty states: "No tickets yet." when there are no tickets at all, and "No tickets match these filters." when the filter matches nothing, with a "Clear filters" button.

Loading: skeleton rows. Error: a detailed error box with a Retry button (per the platform spec §11).

### 4.2 The client list (/support)

The client's tickets, most recent first, as cards (not a table, the client app is for a non-tech business owner). Each card shows the ticket number, the title, the category, the priority (as a coloured badge), the status (as a badge), the last update, and an unread badge ("1 new reply") when the admin replied since the client last opened it.

Filters: Status (All, Open, In progress, Waiting on client, Resolved, Closed), and a search box (searches the title and the ticket number). No priority or category filter on the client side, the list is short.

A "New ticket" button at the top, and a "Browse guides" button next to it, linking to the Help centre (/support/guides), with the copy "Browse guides before submitting a ticket. Your answer might already be there." The Help centre is a separate spec (pr-axis-crm-help-centre-spec.md).

Empty state: "No tickets yet. If something is wrong or you need help, submit a ticket and we will reply." with a "New ticket" button and a "Browse guides" button.

The Support link in the client sidebar has a badge showing how many of the tenant's tickets have an unread admin reply.

### 4.3 The ticket detail (both faces)

The ticket detail is a full page, not a modal. The client view and the admin view share the thread, but the admin view has the controls the client does not.

Header: the ticket number (PR-1234), the title, the status badge, the priority badge, the category, the created date, the tenant (admin view only, links to the Client Details page), the assigned admin (admin view, a dropdown to change it), and the response-time target ("Target reply: within 1 business day", from the priority).

The thread: the messages in order, oldest first, each with the author (the client's name, or the admin's name), the role ("You", "Client", "pr-axis support"), the timestamp, the body, and the attachments (each as a download link with the file name and size). Admin messages are marked "pr-axis support". Internal notes (admin view only) are marked "Internal, the client does not see this" and have a different background. The client's own messages are marked "You" on the client view.

The reply box (both faces): a textarea ("Write a reply"), an attach button (up to 5 files, 10 MB each, with the file list shown before sending), and a Send button. On the admin view, the reply box also has a "Send as internal note" toggle (when on, the message is internal, the client never sees it, and the Send button says "Add internal note"), and a status dropdown ("Set status to" with Open, In progress, Waiting on client, Resolved, Closed) so the admin can change the status when they reply.

Client actions (client view, under the thread): "Mark as resolved" (when the admin resolved it, the client confirms it fixed the problem, sets the status to Closed), "Reopen" (when the ticket is Resolved or Closed and the problem is back, sets the status to Open), "Close" (the client can close their own ticket, sets the status to Closed).

Rating (client view): when the ticket status is Closed and the ticket has no rating yet, a rating card shows under the thread: "How was the support?" with 5 stars (click to select, hover to preview), an optional comment box ("Tell us more, optional", max 500 characters), and a Submit button. On submit, the card shows "Thanks for rating." with the stars they gave and their comment. One rating per ticket, submitted once, and it stays even if the ticket is reopened and closed again. When the ticket already has a rating, the card shows the stars they gave and their comment, with no Submit button.

Rating (admin view): a "Satisfaction" section on the ticket detail, showing the stars (or "Not rated yet"), the comment (if any), who rated it (the client user's name), and when. If the ticket is not closed or not rated, the section says "Not rated yet."

Admin actions (admin view, in the header or a side panel): "Assign to me" (sets the assignee to the current admin and the status to In progress), "Resolve" (sets the status to Resolved, notifies the client to confirm), "Close" (sets the status to Closed, asks for a reason: a dropdown with "Fixed", "Duplicate", "Not a bug", "No reply from client", "Other", and a note field), "Reopen" (sets the status to Open, when a Closed ticket needs work again), and the priority and category dropdowns (to change them).

The ticket detail shows the full history (the status changes, the assignment changes, the priority changes) as small system entries in the thread ("Status changed to In progress by [admin]", "Assigned to [admin]", "Priority changed to High"), so the history is visible without opening the audit log. System entries have no author, are set apart from replies in the thread, and both the client and the admin see them.

### 4.4 Creating a ticket

Client, "New ticket" (/support/new): a form with Title (required, a short summary, for example "My automations stopped sending texts"), Category (a dropdown, required, default General), Priority (a dropdown, required, default Normal, with a note under it: "Urgent means your business is down. Use it only when you cannot work at all."), Description (a textarea, required, with a hint: "Describe what happened, what you expected, and what you already tried. The more detail, the faster we can fix it."), and Attachments (an upload, up to 5 files, 10 MB each, with the file list shown). When the client picks a Category, the form shows up to 3 guides for that category, under the heading "These guides might help:", each a link to the guide page (the Help centre, per the help centre spec). The client can click a guide, read it, and decide not to submit. The Submit button stays. On submit, the ticket is created in status Open, the ticket number is assigned (PR-1234), the client sees a confirmation ("Ticket PR-1234 submitted. We will reply within [target]."), and the admin is notified (per their preferences, see §8).

Admin, "New ticket" (a dialog on the Support page, or from the details page Support tickets section): the admin picks the tenant (a dropdown, or pre-filled when opened from the details page), enters the title, category, priority, and description (on behalf of the client, for example "Client called, their booking page is blank"), and submits. The ticket is created in status Open, assigned to the admin who created it, and the client is notified by email ("A ticket was created for you: PR-1234").

The ticket number is assigned by a platform-wide sequence (support_ticket_number_seq), so numbers never repeat and never have gaps that matter. The number is shown as PR-1234.

### 4.5 Support satisfaction (Reports page)

The Reports page (sidebar refactor spec §7) gains a "Support satisfaction" section, showing how clients rate the support. The time range picker on the Reports page applies to this section too (This week, This month, Last 30 days, All time).

Three cards, in order: Average rating (the average of all ratings in the range, shown as a number out of 5 with stars, for example "4.6"), Rated tickets (the number of tickets rated in the range, and what percentage of closed tickets got a rating, for example "18 rated, 72% of closed tickets"), and Response time (the average first response time in the range, for example "3h 12m", the time from submission to the first admin reply).

A distribution bar chart (one bar per star, 1 to 5, showing how many tickets got each rating), using the Astryx Chart component (the same as the Reports page charts, per the sidebar refactor spec §7).

Two small tables: Average rating by category (one row per category, with the average stars and the number of rated tickets), and Average rating by admin (one row per admin, with the average stars and the number of rated tickets they resolved).

Empty state: "No ratings yet." when no ticket in the range has been rated.

Server function: getSupportSatisfactionSummary(range) (in lib/db/, aggregated server-side from support_tickets, never queries message bodies).

## 5. The lifecycle (statuses and transitions)

Open: the ticket was just submitted, no admin has picked it up. The admin queue shows it, the badge counts it.

In progress: an admin is working on it. Set when an admin assigns the ticket to themself or to another admin, or when an admin changes the status manually. Assigning a ticket sets the status to In progress.

Waiting on client: the admin asked the client a question and is waiting for their reply. Set by the admin, manually, when they reply with a question, or from the status dropdown.

Resolved: the admin believes it is fixed. Set by the admin (the "Resolve" action, or the status dropdown when replying). The client is notified by email ("Your ticket was resolved. Please confirm it fixed the problem."), with a link to confirm (which closes it) or reopen it.

Closed: confirmed fixed, or closed by the admin with a reason. Set by the client ("Mark as resolved", "Close") or by the admin ("Close", with a reason). A Closed ticket can be reopened by the client or the admin.

Reopened: not a status, a transition. A client reply to a Resolved ticket sets the status back to Open, and notifies the admin. A client reply to a Closed ticket sets the status back to Open, and notifies the admin. An admin "Reopen" sets the status to Open.

Auto-close: a Resolved ticket with no client reply in 7 days is automatically set to Closed, with a system entry in the thread ("Closed automatically after 7 days with no reply. Reply to reopen it.") and an email to the client ("Your ticket PR-1234 was closed. If the problem is back, reply to reopen it."). The auto-close runs once a day (a scheduled job, or a check when the ticket is loaded, whichever the agent implements, stated in the build report).

The client cannot set a ticket to In progress or Waiting on client. Only the admin can. The client can set Open (by replying to a Resolved or Closed ticket), Resolved (by marking it resolved), and Closed (by closing it).

Every status change writes a system entry in the thread and a row in the audit log.

## 6. Data

New table support_tickets (id uuid primary key, ticket_number integer not null unique (from the sequence support_ticket_number_seq), tenant_id uuid not null references tenants, created_by uuid not null (the profiles id of the user who submitted it), title text not null, description text not null, category text not null check (category in ('Billing','Technical','Account','Automation','Data','Integration','Onboarding','General')), priority text not null check (priority in ('Low','Normal','High','Urgent')) default 'Normal', status text not null check (status in ('Open','In progress','Waiting on client','Resolved','Closed')) default 'Open', assigned_to uuid null (the profiles id of the praxis_admin assigned, null when unassigned), resolved_at timestamptz null, closed_at timestamptz null, closed_reason text null, rating integer null check (rating in (1,2,3,4,5)), rating_comment text null, rated_at timestamptz null, rated_by uuid null (the profiles id of the client user who rated it), created_at timestamptz not null default now(), updated_at timestamptz not null default now()). RLS enabled. Policies: a client can read and create tickets where tenant_id equals their own tenant, and can update only their own tickets (to reply, to mark resolved, to close, to reopen, to rate). An admin (is_praxis_admin()) can read, create, update, and delete all tickets. No policy lets a client read another tenant's tickets.

New table support_ticket_messages (id uuid primary key, ticket_id uuid not null references support_tickets, author_id uuid null (the profiles id; null only when author_role is 'system'), author_role text not null check (author_role in ('client','admin','system')), body text not null, attachments jsonb not null default '[]' (an array of file references: path, name, size, type), is_internal boolean not null default false, created_at timestamptz not null default now(), and a check that author_id is null exactly when author_role is 'system'). RLS enabled. Policies: a client can read messages where the ticket belongs to their own tenant AND is_internal is false, and can create a message on their own ticket where is_internal is false and author_role is 'client' (so a client can never insert a system entry). An admin can read and create all messages. No policy lets a client read an internal note.

A system entry is the ticket history (a status change, an assignment, a priority change, the automatic close). It is written only by the server, through addSupportTicketSystemEntry, never by a client or an admin directly. It has author_role 'system', author_id null, is_internal false, and an empty attachments array. The client DOES see system entries, on both faces: they are part of the thread. Internal notes stay hidden from the client, system entries do not. The automatic close is a system entry too, with the body "Closed automatically after 7 days with no reply. Reply to reopen it." There is no separate events table and the history is never logged as an internal note.

New sequence support_ticket_number_seq (starts at 1000, so the first ticket is PR-1000). The ticket_number is set from the sequence on insert.

New storage bucket ticket-attachments, private. RLS: a client can upload and download files for their own tenant's tickets, an admin can upload and download all. Max 10 MB per file. Allowed MIME types: image/png, image/jpeg, image/webp, image/gif, application/pdf, text/csv, text/plain. No other types.

The profiles table already has role (client_admin, client_user, praxis_admin) and tenant_id (platform spec §4). The assignee is a praxis_admin's profiles id. No change.

The audit_log table already exists (platform spec §4). Every ticket action writes one row (actor, action, ticket, tenant, timestamp). No new table.

The admin notification preferences gain two types (see §8): "Support ticket submitted" and "Support ticket reply". They are stored in profiles.notification_preferences (jsonb), the same as the existing types (platform spec §5, clients and onboarding spec §14 decision 3). No new table.

Server functions, in lib/db/ (per the platform spec §3.5), one per action in §4 and §5: createSupportTicket, listSupportTickets, listTenantSupportTickets, getSupportTicket, replyToSupportTicket, addSupportTicketSystemEntry, setSupportTicketStatus, assignSupportTicket, setSupportTicketPriority, setSupportTicketCategory, closeSupportTicket, reopenSupportTicket, uploadTicketAttachment, getSupportTicketCounts, rateSupportTicket, getSupportSatisfactionSummary, autoCloseResolvedTickets (the daily auto-close). The ticket detail loads the ticket and its messages in one call.

## 7. Design

Astryx components for all standard UI (buttons, dialogs, inputs, tables, badges, file upload). Inventory via the CLI first, use only confirmed components and props. Pin the version. Record it in the README.

Palette (platform spec §9, and the theme spec §4): the pages use the theme variables (--bg, --surface, --raised, --hairline, --text, --muted, --accent), never a hardcoded colour. The status badges use the semantic colours: Open is trust blue, In progress is amber, Waiting on client is muted, Resolved is green, Closed is muted. The priority badges use: Low is muted, Normal is trust blue, High is amber, Urgent is the error colour.

Type: Inter (self-hosted). The ticket title is 16px, semibold. The message body is 14px, regular. The ticket number is 13px, in the muted colour.

The admin queue is a table (the same table pattern as the Clients page and the Workflows page). The client list is cards (the client app is for a non-tech business owner, cards are easier to read than a table).

The thread is a vertical list, oldest first, each message in a card, with the author, the role, and the timestamp at the top, the body below, and the attachments as download links. Admin messages and client messages look the same, except the role label. Internal notes have a different background (the muted surface) and a clear "Internal" label.

Icons: Lucide, in currentColor, 16px. No emoji as icons, ever.

No AI-slop markers: no gradients, no glow, no stock photos, no fake stats, no lorem ipsum, no placeholder text that ships.

Responsive: desktop-first, but it must not break at 768px or at 390px. On mobile, the admin queue becomes stacked cards, the filters collapse, the thread is full width.

Reduced motion: respect prefers-reduced-motion.

## 8. Notifications

The admin notification preferences (on the admin Profile screen, per the clients and onboarding spec §14 decision 3) gain two types, in v1: "Support ticket submitted" (a new ticket was submitted, by a client or by an admin on behalf of a client) and "Support ticket reply" (a client replied to an existing ticket). Each type has the same channel choice as the other types: Email, SMS, WhatsApp, any combination, or none. Defaults are Email on for both types, SMS and WhatsApp off. The admin's phone number is set in the profile for SMS and WhatsApp delivery.

When a ticket is submitted, the admin is notified per the "Support ticket submitted" preference. When a client replies to a ticket, the admin is notified per the "Support ticket reply" preference. When an admin replies, the client is notified by email (always, not a preference, the client needs to know their ticket was answered), with the reply and a link to the ticket. When a ticket is resolved, the client is notified by email, with a link to confirm or reopen. When a ticket is closed (by the admin, or automatically after 7 days), the client is notified by email, with a link to reopen it, and with a link to rate the support ("How was the support? Rate it here.").

The client notification emails come from the platform (Resend), with the ticket number and title in the subject, for example "Re: [PR-1234] My automations stopped sending texts".

The admin notification for an Urgent ticket says "Urgent" in the subject and the body, so it stands out.

## 9. Errors

Per the platform spec §11 and the toast notification spec §9. A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere, including in a toast.

New error codes for this spec: CRM_TICKET_NOT_FOUND (the ticket does not exist, or does not belong to this tenant), CRM_TICKET_ALREADY_CLOSED (the action cannot be done on a closed ticket, reopen it first), CRM_TICKET_ATTACHMENT_TOO_LARGE (a file is over 10 MB), CRM_TICKET_TOO_MANY_ATTACHMENTS (more than 5 files on one message), CRM_TICKET_INVALID_FILE_TYPE (the file type is not allowed), CRM_TICKET_TITLE_REQUIRED, CRM_TICKET_DESCRIPTION_REQUIRED, CRM_TICKET_NOT_CLOSED (a ticket can only be rated when it is Closed), CRM_TICKET_ALREADY_RATED (the ticket already has a rating, it can only be rated once).

If an action fails, the toast shows the detailed error (per the toast spec §6, "Could not [action]" with the detailed message), the page state does not change, and the failure is audit logged as a failed attempt.

If a client tries to open another tenant's ticket, they get CRM_UNAUTHORIZED, and the attempt is audit logged.

## 10. Build order, step by step for the coding agent

Build in this order. Do not skip a phase. Report progress at the end of each phase (what was built, what was tested, what failed). Read AGENTS.md and rules.md in full before starting each phase.

Phase 0, Data. Create the support_tickets table, the support_ticket_messages table, and the support_ticket_number_seq sequence (per §6), with RLS. Create the ticket-attachments storage bucket (per §6), private, with RLS. Done when: the tables exist, RLS is on, the sequence starts at 1000, and the bucket exists.

Phase 1, Client app. Build the client Support page (/support, the list, §4.2), the "New ticket" form (/support/new, §4.4), and the client ticket detail (/support/[ticketId], §4.3, client view, with the reply box and the client actions). Done when: a client can submit a ticket with a category, a priority, a description, and an attachment, can read the admin's replies, can reply, can mark a ticket resolved, can reopen it, and can close it, and cannot see another tenant's tickets.

Phase 2, Admin queue. Build the admin Support page (/admin/support, the queue, §4.1), the sidebar link (after Clients, before Workflows, with the badge, per §3), and the "New ticket" dialog for the admin (§4.4). Done when: the queue lists every ticket from every tenant, the filters, the search, the sorting, and the pagination work, the badge counts the tickets that need a reply, and the admin can create a ticket on behalf of a client.

Phase 3, Admin detail and the details page section. Build the admin ticket detail (/admin/support/[ticketId], §4.3, admin view, with the thread, the internal notes, the reply box with the status dropdown, the assignment, the priority and category dropdowns, and the Resolve, Close, and Reopen actions), and the Support tickets section on the Client Details page (§3). Done when: the admin can reply (as a message or as an internal note), the admin can assign, change the priority and category, resolve, close with a reason, and reopen, and the details page shows the tenant's tickets with links.

Phase 4, Notifications and auto-close. Wire the notifications (§8, the two new admin preference types, the client emails for reply, resolved, and closed, including the rating link in the close email), and the auto-close (a Resolved ticket with no client reply in 7 days closes automatically, with a system entry and an email). Done when: submitting a ticket notifies the admin, a client reply notifies the admin, an admin reply emails the client, a resolve emails the client, and a Resolved ticket closes automatically after 7 days with no reply.

Phase 5, Rating and satisfaction. Build the rating (the rating card on the client ticket detail, the Satisfaction section on the admin ticket detail, the Rating column in the admin queue, and the Support satisfaction section on the Reports page, §4.5). Done when: a client can rate a Closed ticket once (1 to 5 stars, optional comment), the rating shows on both ticket details, in the queue, and in the Reports page, rating a ticket that is not Closed is refused with CRM_TICKET_NOT_CLOSED, and rating a ticket twice is refused with CRM_TICKET_ALREADY_RATED.

Phase 6, Help centre wiring. Wire the Help centre into the ticketing system (the "Browse guides" button on the client Support page, and the guide suggestions in the "New ticket" form when the client picks a Category, per the help centre spec). The Help centre itself is built from its own spec (pr-axis-crm-help-centre-spec.md).

Phase 7, QA. Run all QA gates (§11) in dev and report pass/fail per gate. Fix what fails. Do not report done until every gate passes.

## 11. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.

The tables exist (support_tickets, support_ticket_messages), RLS is on, the sequence starts at 1000, and the ticket-attachments bucket exists and is private.

A client can submit a ticket with a title, a category, a priority, a description, and an attachment (up to 5 files, 10 MB each), and the ticket is created in status Open with a number PR-1000 or higher. A ticket with no title or no description is refused with the exact error code.

A client sees only their own tenant's tickets on the Support page, and cannot open another tenant's ticket (they get CRM_UNAUTHORIZED). A client never sees an internal note.

The client can reply to a ticket, attach a file, mark a ticket resolved, reopen a Resolved or Closed ticket (by replying or by the Reopen button), and close their own ticket.

The admin queue lists every ticket from every tenant, with the correct columns, and the filters (Status, Priority, Category, Tenant, Assigned to), the search (number, title, tenant name, message body), the sorting (Urgent first, then waiting longest, and Last update, and Ticket number), and the pagination (20 per page) all work. The URL reflects the filters and the sort.

The sidebar badge counts the tickets that need a reply (Open or In progress where the last message is from the client), and clears when the admin replies. The Support link is after Clients and before Workflows.

The admin can assign a ticket (which sets the status to In progress), change the priority and the category, reply as a message or as an internal note (the internal note is marked "Internal" and the client never sees it), resolve a ticket (the client is emailed to confirm), close a ticket with a reason, and reopen a Closed ticket.

A client reply to a Resolved ticket sets the status back to Open and notifies the admin. A client reply to a Closed ticket sets the status back to Open and notifies the admin.

The auto-close works: a Resolved ticket with no client reply in 7 days is set to Closed, with a system entry in the thread and an email to the client.

Attachments: a file over 10 MB is refused with CRM_TICKET_ATTACHMENT_TOO_LARGE, more than 5 files on one message is refused with CRM_TICKET_TOO_MANY_ATTACHMENTS, a disallowed file type is refused with CRM_TICKET_INVALID_FILE_TYPE, and an uploaded file can be downloaded by the client (own tenant) and by the admin.

Notifications: submitting a ticket notifies the admin per the "Support ticket submitted" preference, a client reply notifies the admin per the "Support ticket reply" preference, an admin reply emails the client with the reply and a link, a resolve emails the client, and a close emails the client with a link to reopen it and a link to rate the support. The two new preference types appear on the admin Profile screen, default Email on, SMS and WhatsApp off.

The Support tickets section on the Client Details page shows that tenant's tickets (number, title, status, priority, last update), each linking to the ticket detail, with a "New ticket" button that creates a ticket for this tenant.

The response-time targets are shown (Urgent 4 hours, High 1 business day, Normal 2 business days, Low 3 business days), the Waiting column shows how long a client has been waiting, and it is in the error colour when past the target.

Rating: a client can rate a Closed ticket once (1 to 5 stars, optional comment up to 500 characters), the rating card shows on the client ticket detail, the Satisfaction section shows on the admin ticket detail (stars, comment, who rated, when, or "Not rated yet"), the Rating column in the admin queue shows the stars (or "-"), and the Support satisfaction section on the Reports page shows the average rating, the rated tickets count and percentage, the response time, the distribution bar chart, and the averages by category and by admin. Rating a ticket that is not Closed is refused with CRM_TICKET_NOT_CLOSED, rating a ticket twice is refused with CRM_TICKET_ALREADY_RATED, and a rating stays even if the ticket is reopened and closed again.

Help centre wiring: the client Support page has a "Browse guides" button linking to the Help centre, and picking a Category in the "New ticket" form shows up to 3 guides for that category, with links, and the client can still submit the ticket.

Every action shows a toast on success and on failure, with the exact copy (per the toast spec §6, "Could not [action]" with the detailed message on failure), and writes one audit log row. The ticket history (status changes, assignment changes, priority changes) shows as system entries in the thread.

Security: every ticket endpoint checks the tenant (a client cannot read, reply to, close, or rate another tenant's ticket) and the role (only praxis_admin can see the queue, assign, or add an internal note). RLS is on both tables and the bucket.

No regressions to the rest of the client app or the admin app (the sidebar still has Dashboard, Clients, Support, Workflows, Reports, System, in order, and the details page still works as specced). DRY and structure: one ticketing system, no page builds its own ticket list or reply box, AGENTS.md and rules.md were read before each phase (the build report states this). Mobile 768px and 390px: the queue becomes stacked cards, the thread is full width, console clean. Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 12. Open decisions for riv (not the agent's)

No open decisions remain. Both were resolved by riv on 28 Nov 2026.

A satisfaction rating, resolved, yes. After a ticket closes, the client rates the support, 1 to 5 stars, with an optional comment. One rating per ticket, submitted once, and it stays even if the ticket is reopened and closed again. The rating shows on the ticket detail (both faces), in the admin queue (a Rating column), and in the Reports page (a Support satisfaction section, §4.5). The close email includes a link to rate it. The rating columns are in §6, the prompt and display are in §4.3, the Reports section is in §4.5.

A knowledge base or FAQ, resolved, yes. A help centre with guides, built as a separate spec (pr-axis-crm-help-centre-spec.md). The guides are markdown files in content/guides/ in the platform repo, one per topic, in the eight ticket categories. The client Support page links to the Help centre ("Browse guides before submitting a ticket"), and the "New ticket" form suggests up to 3 guides for the category the client picks. The client can read a guide and decide not to submit. The ticket form still has its Submit button.
