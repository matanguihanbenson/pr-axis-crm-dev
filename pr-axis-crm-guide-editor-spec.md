# pr-axis CRM Guide editor spec (coding-agent build spec)

DRAFT for riv's approval, NOT sent anywhere.

Repo: the pr-axis CRM platform repo (the same repo as the platform spec). This spec adds the guide editor: the admin creates, edits, publishes, unpublishes, previews, and deletes guides in the app, without touching the repo. The guides live in the guides table (defined in the help centre spec §6, pr-axis-crm-help-centre-spec.md), and the Help centre reads published guides from that table. This spec is the authority for the editor. It does not change the Help centre pages, the ticketing system, or any existing data.

Stack: same as the platform spec §3.6 (Next.js 16.4.5, React 19.3.1, TypeScript, Tailwind CSS 4.3.5, Supabase, Vercel). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time, never Node 20 or 25.

Companion specs: the platform spec (pr-axis-crm-platform-spec.md, the full build spec, §4 has the database, §5 has the roles, §8 has the admin app), the help centre spec (pr-axis-crm-help-centre-spec.md, the guides table is defined in its §6, the Help centre pages are in its §4, its §11 decision 2 was the admin guide editor, resolved by riv 28 Nov 2026), the support ticketing spec (pr-axis-crm-support-ticketing-spec.md, the admin Support page is in its §4.1, the editor lives as a Guides tab on that page), the theme spec (pr-axis-crm-theme-spec.md), the toast notification spec (pr-axis-crm-toast-notification-spec.md), rules.md (the full rule set), AGENTS.md (the short version, repo root). Read all of them before writing code. This spec is the authority for the guide editor. If it disagrees with the platform spec, the help centre spec, or the ticketing spec on the editor, this spec wins and the other spec must be corrected to match.

## 0. How to read this spec (rules for the coding agent, read first)

This spec is the authority for the guide editor. If it disagrees with AGENTS.md, rules.md, the platform spec, the help centre spec, or the ticketing spec on the editor, this spec wins and those files must be corrected to match.

Read AGENTS.md and rules.md in full before writing code in every build phase (§8). They contain the rules that apply to every file in this repo: version pinning, DRY, comments, security, structure, copy.

Do not invent a table, field, component, route, or endpoint that is not in this spec, the help centre spec, or the platform spec. If one is missing, flag it, do not create it.

No em-dashes in any user-facing copy. Use commas or periods. American English throughout.

Never invent copy. Every label, heading, button, dialog, and message comes from this spec, the help centre spec, or a source riv approved. The guide content itself (the 8 launch guides in the help centre spec §5) is written by riv and Marcus, not by the agent. If guide content is missing, flag it, do not write your own.

Every feature covers the full lifecycle and has loading, empty, and error states where it applies.

Use Astryx components for all standard UI. Inventory them via the CLI first and use only confirmed components and props. Pin the version. Record it in the README.

DRY (rules.md §3): before writing a new function, component, or route, search the codebase for one that already does it. If it exists, reuse it. If two methods do the same thing, delete one and update all callers. When you fix a bug, search for the same logic elsewhere and eliminate the duplicate first, then fix it once. There is ONE guide editor in this repo. The guide form, the markdown editor, and the preview share one implementation. The Help centre and the editor share the same guide loader (lib/guides.ts, per the help centre spec §6). No page builds its own guide list or its own markdown preview.

Comments (rules.md §1 and §2): a comment explains WHY, not WHAT. Never restate the code. No file-header summaries, no commented-out code, no TODO without an owner and a condition. A comment must be updated or deleted in the same change as the code it describes. Find the root cause first. A timing workaround (setTimeout(..., 0), a forced re-render, an artificial delay) is allowed only when the cause is in a third-party library or a browser quirk, and its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. Never copy a workaround to another component.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project. Do not touch the onboarding repo.

Report progress at the end of each build phase (§8): what was built, what was tested, what failed. Report QA as pass/fail per gate (§9). If any gate fails, say which one and why, and do not claim the work is done.

## 1. What this is

The guide editor is the admin side of the help centre. The admin creates a guide, writes it in markdown, previews it as the client will see it, publishes it (so it appears in the Help centre), unpublishes it (so it disappears from the Help centre), edits it, and deletes it (a soft delete, restorable). The admin never touches the repo to change a guide.

The guides live in the guides table (help centre spec §6). The Help centre reads published guides from that table. The editor is the only way to create or change a guide in v1. There is no WYSIWYG editor in v1, a markdown textarea with a live preview is enough, and it matches how the blog posts are written (markdown).

The 8 launch guides (help centre spec §5) are created by the admin in the editor, with the bodies riv and Marcus write. The agent does not write guide content.

## 2. Decisions locked (riv, 28 Nov 2026)

The guides live in the guides table (help centre spec §6: id, slug, title, category, excerpt, body, order, status draft/published, created_by, created_at, updated_at, published_at, deleted_at). The editor reads and writes that table. No markdown files, no second guide store.

The editor lives as a Guides tab on the admin Support page (/admin/support?tab=guides), next to the Tickets tab (the queue, default). The sidebar does not gain a link. The editor itself (create and edit) is a full page, not a modal (/admin/guides/new and /admin/guides/[id]).

The editor is a WYSIWYG rich text editor with a Markdown mode, resolved by riv, 28 Nov 2026. The admin edits in Visual mode (formatting applied directly, bold looks bold, headings look like headings) or in Markdown mode (raw markdown text), with a toggle to switch. The stored body stays markdown in both modes, so the Help centre (which renders markdown) does not change, and the guides stay portable. The editor is Tiptap (a headless rich text editor for React, with a Markdown extension), verified and pinned by the agent, recorded in the README. If Tiptap's markdown round-trip loses content, the agent flags it and does not ship a lossy editor. The toolbar has Bold, Italic, Heading (H1, H2, H3), Bullet list, Numbered list, Link, Code (inline and block), Quote, Undo, and Redo, with the active state shown on the button (for example Bold is highlighted when the cursor is in bold text). In Markdown mode, the toolbar inserts the markdown syntax at the cursor (as before). If the body contains markdown the visual editor cannot represent (for example a raw HTML block or a table), the editor shows a warning "This guide contains markdown the visual editor cannot show. Switch to Markdown to edit it." and preserves the content on save.

Guide versioning and history, resolved by riv, 28 Nov 2026. Every save creates a new version row in a guide_versions table (§5), with the full content at that save, a version number, the author, the date, and an optional change note the admin writes when saving. History is append-only, never rewritten. The Edit guide page has a History section (§4.4) listing the versions (most recent first), each with a View (read-only, rendered) and a Restore button. Restoring creates a NEW version with the old version's content (it does not overwrite history), and updates the guide to that content. There is no diff view in v1, the admin reads a version to compare it.

A guide has a status, Draft or Published. Only Published guides appear in the Help centre. Publishing sets status to Published and sets published_at. Unpublishing sets status back to Draft (the guide disappears from the Help centre, and its votes and views stay). The admin previews a guide before publishing it (a preview link that opens the guide detail in preview mode, with a "Preview, not live." banner, admin-only).

Deleting a guide is a soft delete (sets deleted_at, per the soft delete rule). A deleted guide disappears from the Help centre and from the Guides list, and can be restored from the Deleted records view (per the admin actions spec §4.4.8, the Deleted records view lists guides too). The guide's votes and views stay (they are keyed by slug, not by a foreign key, so they survive).

The slug is unique across all guides (including drafts and deleted guides). The slug is set when the guide is created (auto-generated from the title, editable), and cannot be changed after the guide is published (changing it would break the Help centre link, the votes, and the views). A duplicate slug is refused with CRM_GUIDE_SLUG_TAKEN.

Only a praxis_admin can create, edit, publish, unpublish, preview, or delete a guide. The client never sees the editor, never sees a draft, and never sees a deleted guide. The server enforces this with RLS and with a role check on every editor endpoint, not just the page.

## 3. Where it lives

Admin app, Support page, Guides tab (/admin/support?tab=guides). The guide list, with a "New guide" button. The Tickets tab is the queue (default). The URL reflects the tab. The Guides tab shows the guides in a table (Title, Slug, Category, Status, Updated, Views, Helpful), with filters (Status: All, Draft, Published; Category), a search box (title and slug), sorting (Updated, Title, Views), and pagination (20 per page).

Admin app, Create guide (/admin/guides/new). A full page, not a modal, with the guide form (§4.2).

Admin app, Edit guide (/admin/guides/[id]). A full page, not a modal, with the guide form (§4.2), pre-filled, plus Publish, Unpublish, Preview, and Delete actions, and a History section (§4.4) listing the versions with View and Restore.

Client app, Guide preview (/support/guides/[slug]?preview=true). The guide detail page in preview mode, with a "Preview, not live." banner, admin-only (a non-admin gets CRM_UNAUTHORIZED). The preview shows a draft exactly as the client will see it when published, including the vote card hidden (a draft has no votes yet).

No new sidebar link. The editor is reached from the Support page Guides tab, not from the sidebar. The sidebar still has Dashboard, Clients, Support, Workflows, Reports, System, in order.

## 4. The pages

### 4.1 The Guides list (Support page, Guides tab)

A table, in order: Title (links to the edit page), Slug, Category, Status (a badge, Draft is muted, Published is green), Updated (the date), Views (the total views, from guide_views), Helpful (the helpful percentage, from guide_votes, or "-" when no votes). Row click opens the edit page. A kebab menu per row with Edit, Preview, Publish (when Draft), Unpublish (when Published), Delete.

A "New guide" button at the top. Filters: Status (All, Draft, Published), Category (All, and the eight categories). A search box (title and slug). Sorting: Updated (newest first, default), Title (A to Z), Views (most first). Pagination: 20 per page. The URL reflects the tab, the filters, the search, and the sort.

Empty state: "No guides yet." with a "New guide" button. A filter with no matches: "No guides match these filters." with a "Clear filters" button.

Loading: skeleton rows. Error: a detailed error box with a Retry button.

### 4.2 The guide form (Create and Edit)

Fields, in order: Title (required, text, for example "I can't log in"), Slug (required, text, auto-generated from the title when the guide is created, editable, lowercase, hyphens, no spaces, unique, and locked once the guide is published, with a note under it when locked: "The slug cannot be changed after publishing, it would break the Help centre link."), Category (a dropdown, required, the eight ticket categories), Excerpt (required, text, one sentence, for example "Reset your password, unlock your account, and what to do if you lost your authenticator app."), Body (required, the editor, see below), Order (a number, default 1, the order within its category), Change note (optional, text, for example "Fixed the login steps", stored on the version created by this save, see §4.4).

The Body editor: a WYSIWYG rich text editor (Tiptap, see §2), with a toggle at the top, "Visual" and "Markdown", default Visual. In Visual mode, the admin types and formats directly (bold looks bold, headings look like headings), and the toolbar applies the formatting (Bold, Italic, Heading H1/H2/H3, Bullet list, Numbered list, Link, Code, Quote, Undo, Redo, with the active state shown on the button). In Markdown mode, the admin edits the raw markdown text, and the toolbar inserts the markdown syntax at the cursor. Switching modes converts the content, and the stored body stays markdown in both modes, so the Help centre does not change. The live preview (the rendered guide as the client will see it, using the same markdown renderer as the Help centre, one implementation) sits on the right on desktop, and is a tab on mobile ("Write" and "Preview" tabs become "Visual", "Markdown", and "Preview" tabs on mobile). If the body contains markdown the visual editor cannot represent, the editor shows a warning "This guide contains markdown the visual editor cannot show. Switch to Markdown to edit it." and preserves the content on save.

Buttons: "Save draft" (saves the guide as Draft, stays on the page, shows a toast "Guide saved."), "Save and preview" (saves and opens the preview in a new tab), "Publish" (when Draft, saves and sets status to Published, sets published_at, shows a toast "Guide published." and the guide appears in the Help centre), "Unpublish" (when Published, sets status back to Draft, shows a toast "Guide unpublished." and the guide disappears from the Help centre), "Delete" (a soft delete, asks for confirmation, shows a toast "Guide deleted." with an Undo button, per the toast spec, the Undo restores the guide by clearing deleted_at).

On the Edit page, the header shows the title, the status badge, and the updated date. The header also has a "View in Help centre" link (when Published, opening the guide detail in a new tab).

If the form is submitted with a missing title, slug, category, excerpt, or body, the field is highlighted and the exact error is shown (for example "Title is required."). If the slug is already taken, the error is CRM_GUIDE_SLUG_TAKEN ("A guide with this slug already exists. Choose another slug.").

The form keeps its data on failure (the admin does not lose what they typed). Leaving the page with unsaved changes shows a confirmation ("You have unsaved changes. Leave without saving?").

### 4.3 The preview

The preview opens the guide detail page in preview mode (/support/guides/[slug]?preview=true), with a "Preview, not live." banner at the top (in the warning colour), admin-only (a non-admin gets CRM_UNAUTHORIZED). The preview shows the guide exactly as the client will see it when published (title, category, updated date, body, "Still need help?" card), except the vote card is hidden (a draft has no votes yet) and the "Submit a ticket" button still works.

The preview is available for a Draft and for a Published guide (to check how an edit will look before saving it). The preview does not record a view (a preview is not a client view, it does not count in the analytics).

### 4.4 History (Edit guide page)

A History section on the Edit guide page, below the form, listing the versions of the guide (most recent first). Each row shows the version number ("Version 3"), the date and time, the author (the admin's name), the change note (if one was written, or "-" when none), and the status at that version (Draft or Published). Each row has a "View" button and a "Restore" button.

"View" opens the version in a read-only dialog (or a page, the agent states the choice), showing the version's title, category, excerpt, and body (rendered markdown, the same renderer as the guide detail), with the version number and date at the top. There is no diff view in v1, the admin reads a version to compare it.

"Restore" asks for confirmation ("Restore version N? This will create a new version with this content. The current version will be kept in history."), then creates a NEW version with the old version's content (a new version number, the change note auto-filled as "Restored from version N", editable), and updates the guide to that content. History is append-only, never rewritten. Restoring shows a toast "Guide restored to version N." with a View button (opening the guide detail in preview mode).

Every save creates a version (see §5). The first save (creating the guide) creates version 1. Each subsequent save creates version 2, 3, and so on. The latest version always matches the current guide content.

Empty state: "No versions yet." (only when the guide has never been saved, which cannot happen for an existing guide, since creating it creates version 1, so this state is defensive only).

Loading: skeleton rows. Error: a detailed error box with a Retry button.

## 5. Data

The guides table is defined in the help centre spec §6 (id, slug unique, title, category, excerpt, body, order, status draft/published, created_by, created_at, updated_at, published_at, deleted_at). RLS is on. Policies: a client can read guides where status is 'published' and deleted_at is null. An admin can read, create, update, and delete all guides. No policy lets a client create, update, or delete a guide. This spec does not create the table, the help centre spec does (Phase 0 of the help centre build order). If the table does not exist when this spec is built, flag it, do not create a second table.

The guide_votes table and the guide_views table are defined in the help centre spec §6. The editor never writes to them. The Guides list reads the view count and the helpful percentage from them (aggregated server-side).

New table guide_versions (id uuid primary key, guide_id uuid not null references guides, version_number integer not null, title text not null, slug text not null, category text not null check (category in ('Billing','Technical','Account','Automation','Data','Integration','Onboarding','General')), excerpt text not null, body text not null, order integer not null, status text not null check (status in ('draft','published')), created_by uuid not null (the profiles id of the admin who made this version), created_at timestamptz not null default now(), change_note text null (the note the admin wrote when saving, or "Restored from version N" when the version was created by a restore), unique (guide_id, version_number)). RLS enabled. Policies: an admin (is_praxis_admin()) can read all versions. No policy lets a client read a version, and no policy lets anyone update or delete a version (history is append-only, a version is never changed or removed, except by the reset all, which hard-deletes it).

Every save creates a version. When the admin creates a guide, version 1 is created with the new content. When the admin saves a guide (Save draft, Save and preview, Publish, Unpublish, or any save that changes the content), a new version row is inserted with the new content, the version_number is the max existing version_number for that guide plus 1, and the guides row is updated to the new content. The latest version always matches the current guides row. Restoring a version creates a NEW version with the old version's content (a new version_number, the change_note auto-filled as "Restored from version N"), and updates the guides row to that content. A version is never updated or deleted.

Server functions, in lib/db/ (per the platform spec §3.5), one per action in §4: listAdminGuides, getAdminGuide, createGuide, updateGuide, publishGuide, unpublishGuide, deleteGuide (soft delete, sets deleted_at), restoreGuide (clears deleted_at), listGuideVersions, getGuideVersion, restoreGuideVersion. The Help centre has its own server functions (in the help centre spec §6). The guide loader (lib/guides.ts) is shared (the Help centre and the editor use the same markdown renderer and the same slug validation).

The slug validation: lowercase letters, numbers, and hyphens only, no spaces, no leading or trailing hyphen, max 100 characters, unique across all guides (including drafts and deleted guides). The slug is auto-generated from the title when the guide is created (lowercase, spaces to hyphens, non-alphanumeric removed), and editable before publishing.

## 6. Design

Astryx components for all standard UI (buttons, dialogs, inputs, tables, badges, tabs). Inventory via the CLI first, use only confirmed components and props. Pin the version. Record it in the README.

Palette (platform spec §9, and the theme spec §4): the pages use the theme variables (--bg, --surface, --raised, --hairline, --text, --muted, --accent), never a hardcoded colour. The status badges use: Draft is muted, Published is green.

Type: Inter (self-hosted). The guide title is 16px, semibold. The form labels are 14px, semibold. The markdown textarea is 14px, monospace, for the body. The WYSIWYG editor renders the text as the client will see it (headings, bold, lists, links), in the theme variables. The preview renders the markdown the same as the guide detail (per the help centre spec §4.2).

The Guides list is a table (the same table pattern as the Clients page, the Workflows page, and the ticket queue). The editor is a full page, not a modal (the same as the Add Client page and the Client Details page, per the clients and onboarding spec). The History list is a table (Version, Date, Author, Change note, Status, with View and Restore buttons).

Icons: Lucide, in currentColor, 16px. No emoji as icons, ever.

No AI-slop markers: no gradients, no glow, no stock photos, no fake stats, no lorem ipsum, no placeholder text that ships (except the "Guide coming soon." placeholder for a missing guide body, which is a deliberate flag, not shipped copy).

Responsive: desktop-first, but it must not break at 768px or at 390px. On mobile, the Guides table becomes stacked cards, the editor's Write and Preview are tabs, the form is full width.

Reduced motion: respect prefers-reduced-motion.

## 7. Errors

Per the platform spec §11 and the toast notification spec §9. A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere, including in a toast.

New error codes for this spec: CRM_GUIDE_NOT_FOUND (the guide does not exist, or is deleted), CRM_GUIDE_SLUG_TAKEN (a guide with this slug already exists, choose another slug), CRM_GUIDE_SLUG_LOCKED (the slug cannot be changed after the guide is published), CRM_GUIDE_TITLE_REQUIRED, CRM_GUIDE_BODY_REQUIRED, CRM_GUIDE_EXCERPT_REQUIRED, CRM_GUIDE_CATEGORY_REQUIRED, CRM_GUIDE_VERSION_NOT_FOUND (the version does not exist for this guide).

If an action fails, the toast shows the detailed error (per the toast spec §6, "Could not [action]" with the detailed message), the page state does not change, and the failure is audit logged as a failed attempt.

## 8. Build order, step by step for the coding agent

Build in this order. Do not skip a phase. Report progress at the end of each phase (what was built, what was tested, what failed). Read AGENTS.md and rules.md in full before starting each phase.

Phase 0, Data check. Verify the guides table exists (help centre spec §6, created in Phase 0 of the help centre build order), with RLS on, and the slug unique constraint. If it does not exist, flag it and stop, do not create a second table. Done when: the table exists, RLS is on, and a test guide can be created and read by an admin.

Phase 1, Guides list. Build the Guides tab on the admin Support page (/admin/support?tab=guides, §4.1, the table, the filters, the search, the sorting, the pagination, the "New guide" button). Done when: the list shows all guides (Draft and Published), the filters, the search, the sorting, and the pagination work, the URL reflects the tab and the filters, and a deleted guide never shows.

Phase 2, Editor. Build the Create guide page (/admin/guides/new) and the Edit guide page (/admin/guides/[id]), with the guide form (§4.2, the fields, the WYSIWYG editor with the Visual and Markdown toggle, the live preview, the Write, Markdown, and Preview tabs on mobile, the toolbar). Done when: an admin can create a guide (as Draft), edit a guide, save it, the slug is auto-generated from the title and editable before publishing, the WYSIWYG editor applies formatting directly and the stored body stays markdown, switching between Visual and Markdown does not lose or corrupt content, the preview renders the markdown exactly as the client will see it, and the form keeps its data on failure.

Phase 3, Publish, preview, and delete. Wire the Publish, Unpublish, Preview, and Delete actions (§4.2 and §4.3, the preview mode with the "Preview, not live." banner, admin-only). Done when: publishing a guide makes it appear in the Help centre, unpublishing removes it, the preview opens the guide in preview mode with the banner and does not record a view, deleting a guide is a soft delete (the guide disappears from the list and the Help centre, and can be restored from the Deleted records view), and the slug cannot be changed after publishing.

Phase 4, Versioning and history. Build the guide_versions table (§5) and the History section on the Edit guide page (§4.4, the version list, View, and Restore). Done when: every save creates a new version row (version 1 on create, then 2, 3, and so on, with the author, date, and change note), the History list shows the versions most recent first, View opens a version read-only (rendered), Restore creates a NEW version with the old version's content and updates the guide (history is append-only, never rewritten), and a version is never updated or deleted.

Phase 5, QA. Run all QA gates (§9) in dev and report pass/fail per gate. Fix what fails. Do not report done until every gate passes.

## 9. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.

The guides table exists (help centre spec §6), RLS is on, and the slug is unique across all guides (including drafts and deleted guides).

The Guides tab on the admin Support page (/admin/support?tab=guides) lists all guides (Draft and Published) with the right columns (Title, Slug, Category, Status, Updated, Views, Helpful), and the filters (Status, Category), the search (title and slug), the sorting (Updated, Title, Views), and the pagination (20 per page) all work. The URL reflects the tab and the filters. A deleted guide never shows.

An admin can create a guide (Title, Slug, Category, Excerpt, Body, Order), as a Draft, and the guide appears in the Guides list with status Draft, and does not appear in the Help centre.

The slug is auto-generated from the title when the guide is created, is editable before publishing, and is locked once the guide is published (changing it is refused with CRM_GUIDE_SLUG_LOCKED). A duplicate slug is refused with CRM_GUIDE_SLUG_TAKEN.

The editor's WYSIWYG (Tiptap, §2) applies formatting directly in Visual mode (Bold, Italic, Heading H1/H2/H3, Bullet list, Numbered list, Link, Code, Quote, Undo, Redo, with the active state shown on the button), and the stored body stays markdown. Switching between Visual and Markdown does not lose or corrupt content (verified by editing in Visual, switching to Markdown, switching back, and comparing the rendered output). In Markdown mode, the toolbar inserts the markdown syntax at the cursor. On mobile, Visual, Markdown, and Preview are tabs. If the body contains markdown the visual editor cannot represent, the editor shows the warning "This guide contains markdown the visual editor cannot show. Switch to Markdown to edit it." and preserves the content on save.

Publishing a guide sets status to Published and sets published_at, and the guide appears in the Help centre. Unpublishing sets status back to Draft, and the guide disappears from the Help centre. The votes and views stay after unpublishing.

The preview opens the guide detail in preview mode with a "Preview, not live." banner, admin-only (a non-admin gets CRM_UNAUTHORIZED), and does not record a view in the analytics.

Deleting a guide is a soft delete (sets deleted_at, the guide disappears from the Guides list and the Help centre), and it can be restored from the Deleted records view (the Undo button on the delete toast restores it). The guide's votes and views stay after deleting and restoring.

Versioning: every save creates a new version row in guide_versions (version 1 on create, then 2, 3, and so on, with the full content, the author, the date, and the change note). The History section on the Edit guide page lists the versions most recent first (Version, Date, Author, Change note, Status, with View and Restore buttons). View opens a version read-only (rendered markdown). Restore asks for confirmation, creates a NEW version with the old version's content (a new version number, the change note "Restored from version N"), and updates the guide to that content. History is append-only, a version is never updated or deleted. Restoring shows a toast "Guide restored to version N." with a View button.

Every action shows a toast on success and on failure, with the exact copy (per the toast spec §6, "Could not [action]" with the detailed message on failure), and writes one audit log row. Leaving the form with unsaved changes shows a confirmation.

Security: every editor endpoint checks the role (only praxis_admin can create, edit, publish, unpublish, preview, or delete a guide, and can read versions). A client cannot open the editor, cannot see a draft, cannot see a deleted guide, and cannot see a version. RLS is on the guides table and the guide_versions table.

No regressions to the rest of the admin app or the Help centre (the Support page still lists tickets, the Tickets tab is the default, the Help centre still lists published guides, the guide detail still works). DRY and structure: one guide editor, one markdown renderer shared with the Help centre, one WYSIWYG editor (Tiptap, pinned version recorded in the README), no page builds its own guide form or its own preview, AGENTS.md and rules.md were read before each phase (the build report states this). Mobile 768px and 390px: the Guides table becomes stacked cards, the editor's Visual, Markdown, and Preview are tabs, the form is full width, console clean. Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 10. Open decisions for riv (not the agent's)

No open decisions remain. Both were resolved by riv on 28 Nov 2026.

A WYSIWYG editor, resolved, yes. The editor is a WYSIWYG rich text editor (Tiptap) with a Visual and Markdown toggle. The admin formats directly in Visual mode, or edits raw markdown in Markdown mode. The stored body stays markdown in both modes, so the Help centre does not change. The toolbar has Bold, Italic, Heading, Bullet list, Numbered list, Link, Code, Quote, Undo, and Redo, with the active state shown. If the body contains markdown the visual editor cannot represent, it shows a warning and preserves the content on save.

Guide versioning and history, resolved, yes. Every save creates a new version row in a guide_versions table (§5), with the full content, a version number, the author, the date, and an optional change note. History is append-only, never rewritten. The Edit guide page has a History section (§4.4) with View (read-only, rendered) and Restore (creates a NEW version with the old content). There is no diff view in v1.
