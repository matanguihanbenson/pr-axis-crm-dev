# pr-axis CRM Help centre spec (coding-agent build spec)

DRAFT for riv's approval, NOT sent anywhere.
Repo: the pr-axis CRM platform repo (the same repo as the platform spec). This spec adds a help centre: guides the client can read before submitting a ticket, so their answer might already be there. It adds a Help centre page to the client app, a guide detail page, a search, and the guide suggestions in the "New ticket" form. It does not change any existing page, any existing action, or any existing data. The guides are markdown files in the repo, the same pattern as the blog spec (`content/blog/`). The admin does not edit guides in the app in v1, they are edited in the repo.
Stack: same as the platform spec §3.6 (Next.js 16.4.5, React 19.3.1, TypeScript, Tailwind CSS 4.3.5, Supabase, Vercel). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time, never Node 20 or 25.
Companion specs: the platform spec (`pr-axis-crm-platform-spec.md`, the full build spec, §7 has the client app screens), the blog spec (`pr-axis-crm-blog-spec.md`, the markdown rendering pattern this spec follows for the guide body), the support ticketing spec (`pr-axis-crm-support-ticketing-spec.md`, the Help centre is linked from the client Support page and the "New ticket" form suggests guides by category, its §12 decision 2 was the knowledge base, resolved by riv 28 Nov 2026), the guide editor spec (`pr-axis-crm-guide-editor-spec.md`, the admin creates, edits, publishes, and deletes guides in the app, the `guides` table is defined in this spec §6), the theme spec (`pr-axis-crm-theme-spec.md`), the toast notification spec (`pr-axis-crm-toast-notification-spec.md`), `rules.md` (the full rule set), `AGENTS.md` (the short version, repo root). Read all of them before writing code. This spec is the authority for the help centre. If it disagrees with the platform spec, the blog spec, the ticketing spec, or the guide editor spec on the help centre, this spec wins and the other spec must be corrected to match.

## 0. How to read this spec (rules for the coding agent, read first)

1. This spec is the authority for the help centre. If it disagrees with `AGENTS.md`, `rules.md`, the platform spec, the blog spec, or the ticketing spec on the help centre, this spec wins and those files must be corrected to match.
2. Read `AGENTS.md` and `rules.md` in full before writing code in every build phase (§9). They contain the rules that apply to every file in this repo: version pinning, DRY, comments, security, structure, copy.
3. Do not invent a table, field, component, route, or endpoint that is not in this spec or the platform spec. If one is missing, flag it, do not create it.
4. No em-dashes in any user-facing copy. Use commas or periods. American English throughout.
5. Never invent copy. Every label, heading, button, and message comes from this spec, the platform spec, or a source riv approved. The guide content itself (the 8 launch guides in §5) is written by riv and Marcus, not by the agent. If guide content is missing, flag it, do not write your own.
6. Every feature covers the full lifecycle and has loading, empty, and error states where it applies.
7. Use Astryx components for all standard UI. Inventory them via the CLI first and use only confirmed components and props. Pin the version. Record it in the README.
8. DRY (rules.md §3): before writing a new function, component, or route, search the codebase for one that already does it. If it exists, reuse it. If two methods do the same thing, delete one and update all callers. When you fix a bug, search for the same logic elsewhere and eliminate the duplicate first, then fix it once. There is ONE help centre in this repo. The guide list, the guide detail, and the search share one guide loader. No page builds its own guide list.
9. Comments (rules.md §1 and §2): a comment explains WHY, not WHAT. Never restate the code. No file-header summaries, no commented-out code, no TODO without an owner and a condition. A comment must be updated or deleted in the same change as the code it describes. Find the root cause first. A timing workaround (`setTimeout(..., 0)`, a forced re-render, an artificial delay) is allowed only when the cause is in a third-party library or a browser quirk, and its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. Never copy a workaround to another component.
10. Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project. Do not touch the onboarding repo.
11. Report progress at the end of each build phase (§9): what was built, what was tested, what failed. Report QA as pass/fail per gate (§10). If any gate fails, say which one and why, and do not claim the work is done.

## 1. What this is

A help centre for the client app: guides the client can read before submitting a ticket, so their answer might already be there. The client opens the Help centre from the Support page ("Browse guides"), browses guides by category, searches for a topic, reads a guide, and either fixes it themselves or submits a ticket. When the client starts a new ticket and picks a category, the form suggests up to 3 guides for that category, so they see the relevant guide before they write their ticket.

The guides are database records in a `guides` table (see §6), created, edited, and published by the admin in the app, in the guide editor (a separate spec, `pr-axis-crm-guide-editor-spec.md`). They are rendered from the database, not from markdown files. The admin does not edit guides in the repo. The guides are written by riv and Marcus, not by the agent, and not by the client.

The Help centre is for the client only, in the client app. The admin can open it to see what the client sees (a link from the admin Support page, "View help centre"), and manages the guides in the guide editor (a Guides tab on the admin Support page, per the guide editor spec).

## 2. Decisions locked (riv, 28 Nov 2026)

- The guides are database records in a `guides` table (see §6), not markdown files. The admin creates, edits, and publishes them in the app, in the guide editor (a separate spec, `pr-axis-crm-guide-editor-spec.md`). The Help centre reads published guides from the database. This replaces the markdown-file approach: an in-app editor cannot write a markdown file in the repo without a GitHub integration, so the database is the source of truth for guides. The blog posts stay as markdown files, the guides do not.
- The Help centre has a list page (`/support/guides`) and a guide detail page (`/support/guides/[slug]`). The list shows the guides grouped by category, with a search box. The detail shows the guide title, category, updated date, the body (rendered markdown), a "Was this helpful?" vote, a link back to the Help centre, and a link to submit a ticket ("Still need help? Submit a ticket.").
- The client Support page (`/support`) has a "Browse guides" button linking to the Help centre, with the copy "Browse guides before submitting a ticket. Your answer might already be there."
- The "New ticket" form (`/support/new`) suggests up to 3 guides for the category the client picks, under the heading "These guides might help:", each a link to the guide page. The client can click a guide, read it, and decide not to submit. The Submit button stays.
- There are 8 launch guides (§5), one per ticket category, plus a getting-started guide. The guide content is written by riv and Marcus, not by the agent, and created in the editor by the admin. If a guide's body is missing, the agent flags it and the page shows "Guide coming soon." and does not invent the content.
- A "Was this helpful?" vote, resolved by riv, 28 Nov 2026. On each guide detail, the client votes Yes or No, one vote per user per guide, and can change it. The vote is recorded in a `guide_votes` table (§6). The admin Reports page shows a Help centre section (§4.4) with "Guides that helped" and "Guides that did not help".
- Admin guide editing in the app, resolved by riv, 28 Nov 2026. The admin creates, edits, publishes, unpublishes, previews, and deletes guides in the app, in the guide editor (a separate spec, `pr-axis-crm-guide-editor-spec.md`). No WYSIWYG editor in v1, a markdown textarea with a live preview. Deleting a guide is a soft delete (per the soft delete rule, a `deleted_at` column on `guides`).
- Guide analytics, resolved by riv, 28 Nov 2026. A view count per guide, and a "Did this guide prevent a ticket?" signal. Every guide view is recorded in a `guide_views` table (§6), with the source (help_centre, ticket_form, direct) and a session id. A "prevented ticket" is a view from the New ticket form where no ticket was submitted with the same session within 30 minutes. It is an estimate, not a certainty, and the Reports page labels it as one. The analytics are in the Help centre section on the Reports page (§4.4).
- The Help centre is for the client only. A guide never shows another tenant's data, because guides are platform-wide, not per-tenant. The guides never mention a specific client, a specific price, or a specific phone number.

## 3. Where it lives

- **Client app, Help centre (`/support/guides`).** A new top-level page in the client app, reached from the "Browse guides" button on the Support page (`/support`) and from the "New ticket" form suggestions. The page lists the guides grouped by category, with a search box at the top.
- **Client app, Guide detail (`/support/guides/[slug]`).** A full page, not a modal, showing one guide. Reached from the Help centre list, and from the "New ticket" form suggestions.
- **Admin app, a link only, and the guide editor.** The admin Support page (`/admin/support`) has a "View help centre" link that opens the Help centre in a new tab, so the admin can see what the client sees. The admin manages the guides in the guide editor (a Guides tab on the admin Support page, per the guide editor spec, `pr-axis-crm-guide-editor-spec.md`). There is no guide editor in the Help centre spec itself.
- **No new sidebar link.** The Help centre is reached from the Support page, not from the sidebar. The client sidebar still has the Support link, and the Help centre is one click from there.

## 4. The pages

### 4.1 The Help centre list (`/support/guides`)

- A heading "Help centre" and a subheading "Guides to help you use your CRM. If your answer is not here, submit a ticket."
- A search box at the top ("Search guides", with a placeholder "Search for a topic, for example 'password' or 'automations'"). The search is client-side (the guides are few, so no server search is needed), and it searches the guide titles, excerpts, and body text. The results show as the guide list is filtered. An empty search result says "No guides match '[query]'." with a "Clear search" button and a "Submit a ticket" button.
- The guides grouped by category, in the order of the eight ticket categories (Billing, Technical, Account, Automation, Data, Integration, Onboarding, General). Each category has a heading and its guides as cards (title, excerpt, and a "Read guide" link). A category with no guides is hidden.
- Each guide card shows the title, the excerpt (one sentence, from the frontmatter), and the category. Clicking it opens the guide detail.
- Empty state (no guides at all): "No guides yet." with a "Submit a ticket" button.

### 4.2 The guide detail (`/support/guides/[slug]`)

- A breadcrumb ("Help centre / [Category] / [Title]"), each a link.
- The title (20px, semibold), the category badge, and the updated date ("Updated [date]", from the file's last modified date, or from the frontmatter if one is given).
- The body, rendered markdown (headings, paragraphs, lists, links, code blocks, images). The markdown is rendered the same way as the blog posts (per the blog spec), with the same sanitization (no raw HTML that could inject a script, per the platform spec §13, no `dangerouslySetInnerHTML`).
- The vote, after the body: a card "Was this helpful?" with Yes and No buttons. One vote per user per guide. After voting, the card shows "Thanks for your feedback." with the vote they gave (Yes or No), and a "Change" link to vote again (the vote is upserted, the old vote is replaced). Voting shows a toast "Thanks for your feedback." (a success toast, per the toast spec). If the guide has no body yet ("Guide coming soon."), the vote card is hidden.
- At the bottom, a card: "Still need help?" with a "Submit a ticket" button (linking to `/support/new`, with the guide's category pre-selected), and a "Back to Help centre" link.
- Every time a client opens a guide detail page, a view is recorded (see §6, `guide_views`), with the source (help_centre, ticket_form, or direct) and a session id. The view is recorded once per page load, not on every re-render.
- If the slug does not match a guide, the page shows a 404 ("Guide not found.") with a link back to the Help centre.
- Loading: a skeleton. Error: a detailed error box with a Retry button.

### 4.3 The guide suggestions (in the "New ticket" form)

- When the client picks a Category in the "New ticket" form (`/support/new`), the form shows up to 3 guides for that category, under the heading "These guides might help:", each as a link (the guide title, opening the guide detail in a new tab). The suggestions update when the category changes. If the category has no guides, nothing is shown (no empty state, the form just has no suggestions).
- The suggestions are loaded from the same guide loader as the Help centre list (one implementation, per rules.md §3). No second guide list.
- When the client clicks a suggested guide in the New ticket form, the guide detail opens with the source 'ticket_form' and the form's session id (a UUID generated when the New ticket form is opened, passed as a query parameter, `?from=ticket_form&session=<uuid>`), so the view is recorded with that source and session (see §6). When the client submits a ticket, the ticket records the form's session id (the `ticket_form_session` column on `support_tickets`, per the ticketing spec §6), so a view from the ticket form can be matched to a ticket submitted from the same session.
- The Submit button stays visible, so the client can submit the ticket even after reading a guide.

### 4.4 Help centre (Reports page)

- The Reports page (sidebar refactor spec §7) gains a "Help centre" section, showing how clients use the guides. The time range picker on the Reports page applies to this section too (This week, This month, Last 30 days, All time).
- Two lists, "Guides that helped" and "Guides that did not help". "Guides that helped" lists the guides with at least one Yes vote, sorted by Yes votes most first, showing the guide title, the Yes count, and the helpful percentage (Yes votes divided by total votes). "Guides that did not help" lists the guides with at least one No vote, sorted by No votes most first, showing the guide title, the No count, and the helpful percentage. A guide can appear in both lists if it has both Yes and No votes. A guide with no votes appears in neither list.
- An analytics table, one row per guide, with the columns: Guide (the title), Views (the total views in the range), Views from the ticket form (the views with source 'ticket_form' in the range), Tickets submitted after viewing (the tickets submitted with a session id that matches a ticket-form view in the range, within 30 minutes of the view), and Prevented (views from the ticket form minus tickets submitted after viewing, labelled as an estimate, with the note "An estimate, not a certainty. A client may have read a guide and not submitted for another reason."). The table is sorted by Views most first.
- Empty state: "No guide votes or views yet." when no guide has a vote or a view in the range.
- Server function: `getGuideAnalyticsSummary(range)` (in `lib/db/`, aggregated server-side from `guide_votes` and `guide_views` and `support_tickets`, never queries message bodies).

## 5. The launch guides (content by riv and Marcus, not by the agent)

8 guides, one per ticket category, plus a getting-started guide. The slug is the identifier (used in the URL, `/support/guides/<slug>`). The guide fields are: title, slug, category, order (1 within its category, since there is one guide per category in v1), excerpt (one sentence). The body is markdown, written by riv and Marcus, and created in the editor by the admin (per the guide editor spec). If a guide's body is missing when the agent builds, the agent flags it and the page shows "Guide coming soon." for that guide, and does not invent the content.

| Slug | Title | Category | Excerpt |
|---|---|---|---|
| `getting-started` | Getting started with your CRM | General | The basics: your dashboard, your contacts, your pipeline, and where everything lives. |
| `i-cant-log-in` | I can't log in | Account | Reset your password, unlock your account, and what to do if you lost your authenticator app. |
| `my-automations-stopped` | My automations stopped sending | Automation | What to check when a missed-call text, a reply, or a reminder does not go out. |
| `how-to-add-contacts` | How to add contacts | Data | Add a contact by hand, import a list from a CSV, and merge duplicates. |
| `how-to-use-the-booking-page` | How to use the booking page | Onboarding | Share your booking link, what a lead sees, and how a booking becomes an appointment. |
| `connecting-facebook-instagram-whatsapp` | Connecting Facebook, Instagram, and WhatsApp | Integration | How we connect your accounts together on a call, and what to do if a connection breaks. |
| `understanding-your-invoice` | Understanding your invoice | Billing | What is on your invoice, when it is due, and how to update your payment method. |
| `something-is-broken` | Something is broken | Technical | What to check first, what to send us (a screenshot helps), and how fast we reply. |

## 6. Data

- New table `guides` (id uuid primary key, slug text not null unique, title text not null, category text not null check (category in ('Billing','Technical','Account','Automation','Data','Integration','Onboarding','General')), excerpt text not null, body text not null, order integer not null default 1, status text not null check (status in ('draft','published')) default 'draft', created_by uuid not null (the profiles id of the admin who created it), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz null, deleted_at timestamptz null (soft delete, per the soft delete rule)). RLS enabled. Policies: a client can read guides where status is 'published' and deleted_at is null (they never see a draft, and never see a deleted guide). An admin (`is_praxis_admin()`) can read, create, update, and delete all guides. No policy lets a client create, update, or delete a guide.
- New table `guide_votes` (id uuid primary key, guide_slug text not null (the slug of the guide, not a foreign key, so a vote survives if the guide is deleted), tenant_id uuid not null references tenants, user_id uuid not null (the profiles id of the client user who voted), helpful boolean not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (guide_slug, user_id), one vote per user per guide, upsert on change). RLS enabled. Policies: a client can read, insert, and update their own votes (where tenant_id equals their own tenant and user_id equals auth.uid()). An admin can read all votes. No policy lets a client read another tenant's votes, or delete a vote.
- New table `guide_views` (id uuid primary key, guide_slug text not null (the slug of the guide), tenant_id uuid not null references tenants, user_id uuid not null (the profiles id of the client user who viewed it), source text not null check (source in ('help_centre','ticket_form','direct')), session_id text null (the UUID of the New ticket form session when the view came from the ticket form, null otherwise), viewed_at timestamptz not null default now()). RLS enabled. Policies: a client can insert their own views (where tenant_id equals their own tenant and user_id equals auth.uid()). An admin can read all views. No policy lets a client read another tenant's views, or update or delete a view.
- The `support_tickets` table gains `ticket_form_session` (text, null, the UUID of the New ticket form session when the ticket was submitted, null when the form was opened without a session). The ticketing spec §6 defines this column. A view from the ticket form and a ticket submitted from the same session within 30 minutes are matched by this session id (see §4.4).
- One guide loader, in `lib/guides.ts` (per the platform spec §3.5, shared code lives in `lib/`): `listPublishedGuides()` (reads the published guides from the `guides` table, returns the title, slug, category, order, and excerpt for each, sorted by category then order), `getGuide(slug)` (reads one published guide, returns the title, slug, category, excerpt, and body), `searchGuides(query)` (filters the published guides by title, excerpt, and body text, client-side). The Help centre list, the guide detail, and the "New ticket" form suggestions all use this one loader. No second guide list.
- The guides are read from the database, not from files. Adding a guide is creating it in the editor and publishing it (per the guide editor spec), not adding a file. The 8 launch guides (§5) are created by the admin in the editor, with the bodies riv and Marcus write.
- Server functions, in `lib/db/` (per the platform spec §3.5): `listPublishedGuides`, `getGuide`, `voteGuideHelpful`, `recordGuideView`, `getGuideAnalyticsSummary`. The guide editor has its own server functions (in the guide editor spec).

## 7. Design

- Astryx components for all standard UI (buttons, inputs, cards, badges). Inventory via the CLI first, use only confirmed components and props. Pin the version. Record it in the README.
- Palette (platform spec §9, and the theme spec §4): the pages use the theme variables (`--bg`, `--surface`, `--raised`, `--hairline`, `--text`, `--muted`, `--accent`), never a hardcoded colour. The category badges use the same colours as the ticket category badges (per the ticketing spec §7).
- Type: Inter (self-hosted). The Help centre heading is 20px, semibold. The guide title is 16px, semibold. The guide body is 14px, regular, with headings, lists, and code blocks styled the same as the blog posts (per the blog spec).
- The guide cards are the same card pattern as the client ticket list (the client app is for a non-tech business owner, cards are easier to read than a table).
- Icons: Lucide, in `currentColor`, 16px. No emoji as icons, ever.
- No AI-slop markers: no gradients, no glow, no stock photos, no fake stats, no lorem ipsum, no placeholder text that ships (except the "Guide coming soon." placeholder for a missing guide body, which is a deliberate flag, not shipped copy).
- Responsive: desktop-first, but it must not break at 768px or at 390px. On mobile, the guide cards stack, the search is full width, the guide body is full width.
- Reduced motion: respect `prefers-reduced-motion`.

## 8. Errors

- Per the platform spec §11 and the toast notification spec §9. A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere, including in a toast.
- If a guide's slug does not match a published guide, the detail page shows a 404 ("Guide not found.") with a link back to the Help centre. The error code is `CRM_GUIDE_NOT_FOUND`. If a guide's body is missing, the detail page shows "Guide coming soon." and the build report flags it.
- If the Help centre list fails to load, it shows a detailed error box with a Retry button. Reading guides never shows a toast (reading data never shows a toast, per the toast spec). Voting shows a toast "Thanks for your feedback." on success, and a detailed error toast on failure.

## 9. Build order, step by step for the coding agent

Build in this order. Do not skip a phase. Report progress at the end of each phase (what was built, what was tested, what failed). Read `AGENTS.md` and `rules.md` in full before starting each phase.

- **Phase 0, Data.** Create the `guides` table, the `guide_votes` table, and the `guide_views` table (per §6), with RLS. Add the `ticket_form_session` column to `support_tickets` (per the ticketing spec §6). Build the guide loader (`lib/guides.ts`, `listPublishedGuides`, `getGuide`, `searchGuides`). Done when: the tables exist, RLS is on, the loader returns the published guides, and a guide detail renders.
- **Phase 1, Help centre list and search.** Build the Help centre list page (`/support/guides`, §4.1, grouped by category, with the search box). Done when: the list shows all published guides grouped by category, the search filters by title, excerpt, and body, the empty search result shows "No guides match '[query]'." with a Clear search button, and the empty state shows "No guides yet." when there are no published guides.
- **Phase 2, Guide detail and vote.** Build the guide detail page (`/support/guides/[slug]`, §4.2, breadcrumb, title, category, updated date, rendered body, the "Was this helpful?" vote card, the "Still need help?" card). Done when: each published guide renders with its title, category, and body, a bad slug shows the 404, a client can vote Yes or No once per guide and change it, the vote is recorded, and the toast "Thanks for your feedback." shows.
- **Phase 3, Ticketing wiring.** Wire the Help centre into the ticketing system (the "Browse guides" button on the client Support page, and the guide suggestions in the "New ticket" form when the client picks a Category, §4.3, per the ticketing spec §4.2 and §4.4). Done when: the Support page links to the Help centre, picking a Category in the New ticket form shows up to 3 guides for that category, clicking a suggested guide records a view with source 'ticket_form' and the form's session id, submitting a ticket records the form's session id on the ticket, and the client can still submit the ticket.
- **Phase 4, Reports.** Build the Help centre section on the Reports page (§4.4, "Guides that helped", "Guides that did not help", and the analytics table with Views, Views from the ticket form, Tickets submitted after viewing, and Prevented). Done when: the vote lists show the right guides in the right order, the analytics table shows the right counts, the Prevented column is labelled as an estimate, and the time range picker applies to the section.
- **Phase 5, QA.** Run all QA gates (§10) in dev and report pass/fail per gate. Fix what fails. Do not report done until every gate passes.

## 10. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.

1. The `guides` table, the `guide_votes` table, and the `guide_views` table exist (§6), RLS is on, the `ticket_form_session` column exists on `support_tickets`, and the loader (`lib/guides.ts`) returns the published guides, sorted by category then order.
2. The Help centre list page (`/support/guides`) shows all published guides grouped by category, in the order of the eight ticket categories, with the title, excerpt, and category on each card, and a category with no published guides is hidden. A draft guide never shows, and a deleted guide never shows.
3. The search box filters the guides by title, excerpt, and body text, client-side. A search with no matches shows "No guides match '[query]'." with a Clear search button and a Submit a ticket button.
4. The guide detail page (`/support/guides/[slug]`) renders the title, category, updated date, and body (rendered markdown, headings, lists, links, code blocks), with a breadcrumb, a "Still need help?" card with a Submit a ticket button (linking to `/support/new` with the guide's category pre-selected), and a Back to Help centre link. A bad slug shows the 404 ("Guide not found.").
5. The vote: a client can vote Yes or No on a guide detail, once per guide, and change it (the vote is upserted). The vote card shows "Thanks for your feedback." with the vote they gave after voting. The vote is recorded in `guide_votes` with the right guide_slug, tenant_id, and user_id. Voting shows the toast "Thanks for your feedback."
6. The client Support page (`/support`) has a "Browse guides" button linking to the Help centre, with the copy "Browse guides before submitting a ticket. Your answer might already be there."
7. Picking a Category in the "New ticket" form shows up to 3 guides for that category, under "These guides might help:", each a link to the guide detail (opening in a new tab), and the client can still submit the ticket. A category with no guides shows no suggestions. Clicking a suggested guide records a view with source 'ticket_form' and the form's session id, and submitting a ticket records the form's session id on the ticket.
8. The admin Support page (`/admin/support`) has a "View help centre" link that opens the Help centre in a new tab.
9. The Reports page Help centre section (§4.4) shows "Guides that helped" (sorted by Yes votes most first, with the title, Yes count, and helpful percentage) and "Guides that did not help" (sorted by No votes most first, with the title, No count, and helpful percentage), and the analytics table (Guide, Views, Views from the ticket form, Tickets submitted after viewing, Prevented, labelled as an estimate). The time range picker applies to the section. The empty state shows "No guide votes or views yet." when there are none in the range.
10. A guide with a missing body shows "Guide coming soon." and the build report flags it. No guide content is invented by the agent.
11. The markdown is rendered the same way as the blog posts, with the same sanitization (no raw HTML that could inject a script, no `dangerouslySetInnerHTML`).
12. No regressions to the rest of the client app or the ticketing system (the Support page still lists tickets, the New ticket form still submits, the ticket detail still works). DRY and structure: one guide loader, no page builds its own guide list, `AGENTS.md` and `rules.md` were read before each phase (the build report states this). Mobile 768px and 390px: the guide cards stack, the search is full width, the guide body is full width, console clean. Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 11. Open decisions for riv (not the agent's)

No open decisions remain. All three were resolved by riv on 28 Nov 2026.

1. **A "Was this helpful?" vote, resolved, yes.** On each guide detail, the client votes Yes or No, one vote per user per guide, and can change it. The vote is recorded in `guide_votes` (§6). The admin Reports page shows a Help centre section (§4.4) with "Guides that helped" and "Guides that did not help".
2. **Admin guide editing in the app, resolved, yes.** The admin creates, edits, publishes, unpublishes, previews, and deletes guides in the app, in the guide editor (a separate spec, `pr-axis-crm-guide-editor-spec.md`). No WYSIWYG editor in v1, a markdown textarea with a live preview. Deleting a guide is a soft delete.
3. **Guide analytics, resolved, yes.** A view count per guide, and a "Did this guide prevent a ticket?" signal. Every guide view is recorded in `guide_views` (§6), with the source and a session id. A "prevented ticket" is a view from the New ticket form where no ticket was submitted with the same session within 30 minutes. It is an estimate, not a certainty, and the Reports page labels it as one. The analytics are in the Help centre section on the Reports page (§4.4).
