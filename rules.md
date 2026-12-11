# pr-axis CRM, Rules (rules.md)

This is the single rule set for the pr-axis CRM platform. Read it in full before writing code, in every build phase. If this file and the platform spec disagree, the spec wins and this file must be corrected to match. When a new durable rule is settled during the build, add it here in the same change.

Companion spec: `pr-axis-crm-platform-spec.md` (the full build spec, 21 sections). This file is the rules. The spec is the product. The repo-root `AGENTS.md` is the short version of this file. Companion spec: `pr-axis-modern-web-guidance-spec.md` (§12 below is that spec in short form, and it wins on any web platform choice).

---

## 1. Comments, write fewer, write better

Comments are a source of confusion when they restate the code, describe a workaround without the root cause, or go stale. A later reader or agent copies the workaround to a different place where the cause is different, and the bug spreads. So:

- A comment explains WHY, not WHAT. If the code is clear, it needs no comment. If the code is not clear, rename the function or variable first. Only add a comment if the why is still not obvious after the rename.
- Never write a comment that restates the code. Bad: `// increment the counter` above `count++`. Good: no comment at all, or a comment explaining why the counter increments at this point.
- No file-header summary comments ("This file handles user authentication"). The file name and the folder say that. If the file name does not say it, rename the file.
- No commented-out code. Delete it. Git keeps the history. Commented-out code is never "for reference".
- No TODO or FIXME without an owner and a condition. A TODO must say who owns it and when it gets resolved. A TODO with no owner is deleted.
- A comment must be updated or deleted in the same change as the code it describes. A stale comment is worse than no comment, because it lies. When you change code, read its comment and fix or remove it in the same change.
- If a function needs a long comment to be understood, the function is too complex. Split it first, then see if a comment is still needed.
- No AI-generated summary comments. Do not add a comment that summarises what a file or function does in generic words. Write code that says it, or say nothing.

## 2. Workarounds, root cause first, never copy the hack

- When a bug appears (a flicker, a race, a layout jump, a double render), find the ROOT CAUSE first. Do not reach for a timing hack (`setTimeout(..., 0)`, `requestAnimationFrame`, a forced re-render, an artificial delay) as the first fix.
- A timing workaround is allowed only when the root cause is in a third-party library or a browser quirk that cannot be fixed in our code. In that case, the comment on the workaround must state all four: (a) the root cause, (b) why this workaround was chosen, (c) what the proper fix would be, and (d) when to revisit it. A workaround with no root-cause note is not allowed and must be removed or documented before the change is reported done.
- Never copy a workaround to another component. A fix that works for one flicker does not apply to a different flicker unless the root cause is proven to be the same. Before applying a pattern elsewhere, verify the cause is the same. If it is not the same, find that place's own root cause and fix that.
- `setTimeout(..., 0)` is a smell, not a pattern. Deferring to the next tick hides a timing problem, it does not fix it. If you see `setTimeout(..., 0)` or an equivalent defer in the codebase, do not add more of them. If you must use one, document it per the rule above.
- The same applies to any "magic" fix: a `key` change to force a remount, a `!important`, a hard-coded delay, a retry loop with no backoff. If it looks like a hack, it is a hack, and it needs the root-cause note or it does not ship.

## 3. DRY, one implementation per behaviour

- Before writing a new function, method, component, endpoint, workflow, or module, search the codebase for one that already does it. If it exists, reuse it. Import it, call it, extend it. Do not write a second one.
- If two methods do the same thing, delete one and update all callers to use the surviving one. Do not leave both. A fix applied to one copy that is not applied to the other is a bug, and it is the direct result of duplication. This is the exact failure riv saw in their own projects: fixing one method did nothing because the code referenced the other method.
- When you fix a bug, search for the same logic elsewhere in the codebase. If the same logic exists in a second place, do not copy the fix there. Eliminate the duplicate first (extract the shared logic, point both callers at it), then fix it once. One fix, one place.
- No copy-paste of a code block into a second file. Extract it into a shared function or component and call it from both places.
- Shared logic lives in a shared location: `lib/` for server logic, `components/shared/` or `components/ui/` for UI, `features/<module>/` only for that module's own logic. A page never reimplements shared logic. A module never imports from another module's folder.
- The build report must list every duplication found and removed, and every shared utility created. A reviewer must be able to find one implementation for any behaviour, not two.

## 4. Version pinning, latest patched versions only

- Use the pinned versions in spec §3.6. At the start of the build, check each one against the latest patched release and use the newest patch on that line if a newer one exists.
- Pin exact versions in `package.json` (no `^` or `~` on framework, runtime, or security-relevant packages). Commit the lockfile.
- Re-check for a security release at the start of every build phase and apply it before writing code.
- Never use an end-of-life runtime or framework line. Never use `latest` as a version.
- Minimums (verified 27 Nov 2026): Node.js 24.22.3 or 26.13.1 (never Node 20 or 25, end of life, unpatched), Next.js 16.4.5, React 19.3.1, sharp 0.35.5 or later, Tailwind CSS 4.3.5, TypeScript latest stable (7.0.2 as of Nov 2026). n8n Docker image pinned to an exact version tag, never `latest`.
- Never cache tenant-scoped data with `use cache` or Cache Components unless the cache key includes `tenant_id`. The default is: do not use `use cache` for business data at all.

## 5. Security

- Row Level Security is enabled on EVERY table, no exceptions. The RLS policy for a business table is: the current user can only read and write rows where `tenant_id` equals the tenant they belong to. The admin reads across tenants for the health view only, and only the metadata columns listed in spec §12. The admin RLS policy must not grant access to leads, messages, or contacts.
- Secrets are server-side only. The Supabase service role key, every provider API key, every Stripe key, and the platform encryption key live in env vars (Vercel) or the VM env file (n8n), never in code, never in the repo, never in chat, never in the browser. A secret found in the repo is a failed QA gate.
- Per-tenant credentials and the two platform static keys (`resend_api_key`, `n8n_writeback_key`) are encrypted at rest (AES-256-GCM) with a platform encryption key stored as a Vercel env var, never in the repo. A static key is written only with `setSystemSetting(..., { encrypted: true })` and read only with `resolveSecretSetting`; `scripts/encrypt-static-keys.ts` re-encrypts values saved before that rule and is safe to rerun.
- Auth: Supabase Auth (email/password + Google). Sessions expire. Login is rate-limited (5 failed attempts per email per 15 minutes, then a 15-minute lockout). 2FA is on for `praxis_admin` and offered to every client.
- Input validation: every form field and every API endpoint validates its input with Zod schemas. Invalid input is rejected with the field-specific error, never stored.
- No `dangerouslySetInnerHTML` anywhere. React escapes output by default. An email body that contains HTML is rendered as text or through a sanitizer, never raw.
- Rate limiting: public form 10 submissions per IP per hour. API routes 100 requests per minute per authenticated user, 20 per minute per IP for unauthenticated routes. The n8n write-back endpoint accepts only requests with the valid `X-N8N-Key` header. The telephony webhook allows 60 requests per minute per supplied tenant slug or To before the tenant lookup and returns 429 `CRM_RATE_LIMITED` beyond it.
- Telephony webhooks verify the provider signature before any write, using the tenant's stored provider auth token (`id:token`, second part) as the signing secret: Plivo voice V3 HMAC-SHA256 with its nonce, or Twilio HMAC-SHA1, over the canonical `NEXT_PUBLIC_APP_URL` plus alphabetically sorted form fields, compared with `crypto.timingSafeEqual`. There is no unverified fallback, skip flag, dev exception or `SKIP_WEBHOOK_VERIFICATION` variable. A failure returns 401 `The call could not be verified.` and logs a health event; a missing credential or app URL logs `CRM_CONFIG_MISSING`. The health event's message names the actual cause and the fix (missing credential, malformed or undecryptable credential, missing app URL, missing signature or nonce, signature mismatch, JSON body, replay); only the provider-facing 401 stays generic, so the response never reveals which check failed. Each accepted call is claimed in the shared `system_settings` store under one hashed `telephony_replay:` row keyed on the provider's call id (`CallSid` or `CallUUID`), falling back to the accepted signature only when the payload has none, so a captured request or a provider retry of the same call is rejected with the same 401 on any instance and across redeploys, including a Plivo retry that regenerates its nonce. The claim is taken immediately before the first business write, after the module gate, so an ignored call touches no ledger row. It is `processing` until its automation is delivered, then `processed`; a failed trigger or a contact error releases a `processing` claim, so the provider's retry can finish the automation instead of being rejected as a duplicate. A `processing` claim expires after five minutes and a `processed` call is kept for 24 hours, so a late retry cannot send a second text; both are pruned on each check. A duplicate logs `replay` for a processed call or `duplicate` for one still in flight; a store error rejects the call and logs a health event, never passes it.
- Security headers: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a Content Security Policy that allows only the app's own origin, Supabase, and the font source. No inline scripts.
- Audit log: every admin action that touches a tenant writes a row (who, what, when, which tenant, what changed). Every login writes a row. Every module enable or disable writes a row. The audit log is append-only.
- Backups: Supabase daily backups. The repo is the backup for code. n8n workflows are exported as JSON and stored in the repo. A database restore is tested (QA gate 17).
- Run `npm audit` before reporting done. Fix or document every high or critical vulnerability.

## 6. Structure, modular, separated by concern

- The codebase is organised by concern, not by page. The directory map is in spec §3.5. Do not put business logic in a page component. Do not put database queries in a UI component. Do not declare the same component twice.
- A file does one job. `app/` holds routes and page composition only. `components/` holds presentation only (no database calls, no secrets, no business rules). `lib/db/` holds data access only. `lib/auth/` holds access decisions only. `features/<module>/` holds that module's logic only. If a file starts doing two jobs, split it.
- No logic in pages. A page fetches its data through a `lib/db/` function or a `features/<module>/server.ts` function, passes it to components, and renders. It does not contain SQL, Supabase queries, provider calls, or error-code mapping.
- No secrets outside `lib/`. Only server code in `lib/` and `app/api/` may read an env var that holds a secret. A component never reads `process.env`. A page never reads a credential.
- A component used on more than one page lives in `components/shared/` or `components/ui/`, never duplicated into two pages. A page composes shared components, it never redeclares a button, a card, a table, a dialog, or an empty state.
- Every empty state shows a relevant icon above its title, with the icon, title, message and action centered. One implementation: `components/shared/EmptyState.tsx`, whose `icon` prop is required, so a new empty state cannot ship without one.
- A sortable table header marks the sort direction with a caret, up or down (Lucide `ChevronUp` and `ChevronDown`, `ChevronsUpDown` when the column is not the active sort), never an arrow glyph or a text character. The indicator lives in `components/shared/DataTable.tsx`, so every table gets it; a page never adds its own sort icon.

## 7. Modules, independent and standalone

- Every capability is a module. A module is registered in `lib/modules.ts` with an id, name, description, category, routes, tables, workflows, and dependencies (empty in v1, no module depends on another module).
- Whether a module is on for a tenant is a row in `tenant_modules`. The app reads that table on login and builds the tenant's navigation and feature set from it. A module that is off is invisible: its nav item is hidden, its routes return a 404, its n8n webhooks are not registered for that tenant, and its scheduled checks do not run. Its data stays in the database, untouched, so turning it back on restores it.
- Enabling or disabling a module is an admin action, written to the audit log. It never requires a code change, a redeploy, or a database migration.
- Adding a new module means: add its entry to the registry, add its tables (a migration), add its routes, add its n8n workflows, add its info popover copy, and declare its `features`. Do not modify an existing module to add a new capability. If a new capability overlaps an existing module, extend that module behind its own flag instead of building a parallel one.
- A module never reads another module's tables directly. It reads only the shared core tables (`contacts`, `messages`, `workflow_runs`) and its own tables. A module's n8n parent workflow calls only its own sub-workflow.
- A tenant's booking link (`tenants.booking_link`) is written at creation from the app's public origin, `{origin}/booking/{slug}`, and the booking module state does not decide whether it is written. The switch gates the public page, not the stored value: turning the module off keeps the link, the public page returns not-found, the client sees no booking link, and turning it back on serves the same link. No automated path (creation, onboarding, backfill, module toggle) clears or overwrites a stored value; a custom link is replaced only by an admin or client typing a new one in Settings.

### Features inside a module

- A module's customer-visible surfaces are declared as `features` in `lib/modules.ts`. Each feature has a stable `id`, a name, one description, `defaultEnabled`, a `kind` (`route`, `public_page`, or `workflow`), and the route or workflow it owns. A route that belongs to a feature carries `featureId`.
- Tenant feature state is one row in `tenant_module_features` keyed `(tenant_id, module_id, feature_id)`. Missing rows are the registry default. The admin's first change writes the row; Restore defaults deletes the module's rows. The `tenant_modules.config` jsonb is never used for this.
- Gating is `requireFeatureEnabled` beside `requireModuleEnabled`, `buildNav` feature filtering, `getPublicBookingTenant` for the public booking form, and `readFeatureEnabled` before every n8n dispatch. Module off beats feature on; feature off hides the entry point and keeps the data.
- Approval is all-or-nothing and retryable: `approveTenant` links the owner through `linkOwnerAccount`, turns the plan's default modules on, then flips the status, and `repairTenantOwner` is the same owner path for a client that shows no owner. A booking's slot and capacity rule are checked and written in one transaction by `create_capacity_booking`, which serializes on the tenant and hour: one booking per slot at the default limit of 1, a clock-hour cap above 1, no cap when no limit is set, and one booking and one refusal when two requests take the last seat. A test booking, or one cancelled, completed, a no-show or deleted, never holds capacity. Every stage change, from the board or the contact form, is checked against the tenant's own `pipeline_stages` through `requireStage`.
- The module card links to `/admin/clients/[tenantId]/modules/[moduleId]`, which renders only from the registry. Add a feature to the registry and its toggle appears there automatically; no settings-page change is needed. A new feature ships with a data migration that inserts explicit `enabled = false` rows for every tenant that exists at that time, so existing clients do not change silently. New tenants follow the declared default.
- The client Modules tab is a searchable list grouped by registry category. Each row highlights full width, shows the module status and feature count, and opens the tenant module settings page. The module switch and message-copy editor sit above the stretched row link. The tenant module settings page has a Back button, a summary of features on, off and customized, and a feature search. Every search field uses `components/shared/SearchField.tsx` and filters in the browser without a round trip.

### Platform-wide defaults

- `platform_modules` and `platform_module_features` hold the platform switch and the new-tenant default. They are service-role only. A missing row means the switch is on and the default follows the registry.
- Precedence is platform module OFF, then platform feature OFF, then tenant module OFF, then tenant feature OFF. Platform OFF beats tenant ON and never rewrites a tenant row, so restoring the switch restores each tenant's own choices.
- System → Modules is the only platform management page. It renders from the registry as category tabs (All, then every registry category). It renders a two-card-per-row grid: module name, description, feature count, active and inactive feature counts, tenant count, the platform switches, and a per-card run chart to the left of those switches. The chart draws successful, failed and slow runs as dashed lines with a shared legend, and one Hourly, Daily, Weekly, Monthly and Yearly filter above the tabs applies to every visible card. Axis labels follow the window: Hourly runs from 12am through 11pm, Daily covers seven weekdays, and Weekly, Monthly and Yearly use dates, month names and years. Muted dotted level lines sit behind the run lines. Hovering a chart shows that bucket's Total runs, Successful, Failed and Slow counts. Health is read from `workflow_runs`; a completed run at or over 60 seconds is Slow, and the n8n log contract carries an optional `durationMs`. The chart refreshes every 15 seconds through the admin-only `/api/admin/module-health` route, and the refresh status sits directly below the time-window filter. No category badge appears on a card, and an always-on module shows its label once in the card header, and once in the module detail header, rather than again beside the controls. Each platform switch uses the shared optimistic mutation hook, so it has its own pending state and saved check, shows a success toast only after the server confirms, and revalidates both the card page and the module detail page. The Modules tab also has a browser-side search that filters the cards in the selected category. Clicking a card opens `/admin/system/modules/[moduleId]`, with a Back button, breadcrumbs, the module switches, a summary of feature, always-on and platform-off counts, and a searchable feature list. No sidebar link is added, and no module, feature, or category is hardcoded in either page.
- New tenants read the platform default in the `seed_tenant_defaults` trigger and the Add client form; the provisioning path writes their feature rows. Existing tenants are never changed by a default change.

## 8. Copy

- No em-dashes in any user-facing copy. Use commas or periods.
- American English throughout.
- Never invent copy. Every label, heading, and message comes from the spec, the brand document, or a source riv approved. If copy is missing, flag it, do not write your own.
- Every feature has an info button (a small circle with a "?" inside it) that opens a popover explaining it in plain language. One implementation: `components/shared/InfoPopover.tsx`. The copy lives in that module's `info.ts`.
- Every password field has a show and hide control: an eye icon inside the field's trailing edge that reveals what was typed and switches back to hidden, so a person can check the value before submitting it. One implementation: `PasswordInput` in `components/ui/Input.tsx`, built on Astryx `InputGroup` with an icon `Button` as its suffix. No page builds its own password field or its own toggle.

## 9. Errors, detailed, never vague

- A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere in the app.
- Every error is a structured record: code, severity, tenant, module, workflow, user message, admin message, detail, first seen, last seen, occurrences. The codes are defined in `lib/errors/` and only those codes are used.
- The client sees a plain-language message: what happened, what it means for them, what to do next. No error code, no stack trace, no provider jargon.
- The admin sees the full detail in the health view: the code, severity, tenant, module, workflow, provider's exact error, affected ids, first and last seen, occurrence count.
- Every error is written to `health_events` and to the server log. An error shown to a user but not logged is a bug.

## 10. QA and reporting

- All QA gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.
- The QA gates are in spec §17 (21 gates). Every gate must pass before the agent reports done. The agent reports pass/fail per gate. If any gate fails, it says which one and why, and does not claim the work is done.
- The build report lists: what was built, what was tested, what failed, every shared utility created, every duplication found and removed, and every version actually installed (`npm ls next react react-dom sharp typescript tailwindcss`, the Node.js version, the n8n image tag and its Node version), plus the `npm audit` result.
- Do not claim a build is complete before confirming scope against the spec. Do not present an assistant-side check as proof the client can access something.

## 11. What NOT to do

- Do not build a visual workflow builder, Conversation AI, invoicing beyond a Stripe Payment Link, a white-label mobile app, multi-pipeline, or multi-location in v1.
- Do not use a gradient, a glow, glassmorphism, an emoji icon, a stock photo, a fake stat, or lorem ipsum anywhere.
- Do not write a vague error message. Do not write "Something went wrong" or any equivalent.
- Do not put a secret in code, in the repo, in chat, or in the browser.
- Do not disable RLS on any table, for any reason, even temporarily.
- Do not duplicate a component, function, or route that already exists. Reuse it or extract it.
- Do not invent a table, field, component, route, or endpoint that is not in the spec. Flag it instead.
- Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand.
- Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project.

## 12. Modern web guidance, mandatory in this repo

`pr-axis-modern-web-guidance-spec.md` (repo root) is the authority for how web code is written here. Read it in full before writing code, in every build phase. If it disagrees with this file or `AGENTS.md` on a web platform choice, this spec wins and they must be corrected to match. It governs how code is written, not what is built.

### Install and version

- Modern Web Guidance is installed in this repo's root, and the build report states the installed version. Install: `npx modern-web-guidance@latest install`. Update an earlier install: `npx modern-web-guidance@latest update`.
- Re-check for a new version at the start of every build phase.
- The install adds the skill to the agent's workflow in that repo. The agent consults the guides while coding, searching them for the task at hand (a dialog, a tooltip, a form, an animation), and pulls the right guide into context. The search runs fully offline.
- If the install fails or the agent's harness does not support the skill, the agent flags it and does not proceed to write web code until riv says how to proceed. It does not silently code without the guidance.
- You work in one repo at a time. Install it in the repo you are in now. Another repo gets its own install when riv sends this spec there.

### Baseline, the browser support line

- Use a web platform feature only when it is Baseline Widely Available, unless the product spec says otherwise.
- A feature that is only Baseline Newly Available needs a fallback for browsers that do not have it, or riv's approval to use it without one. The fallback is in the code, not in a comment promising one later.
- Never guess a feature's status. Check it on webstatus.dev or MDN, or ask the Modern Web Guidance skill, before using it. A blog post from the month of release does not establish the status.
- Record the Baseline status and the date for every feature the agent relies on that is less than 30 months past newly available, in the build report. A feature with no recorded status is a failed QA gate.
- The Baseline target is a rolling window. As new features become widely available, the agent may use them. Re-check the status at the start of every build phase.

### Native first, the features the agent must use

Before writing JavaScript for a UI behaviour, the agent checks the Modern Web Guidance guides for a native HTML or CSS feature that does the job. If the guide says native, the agent uses native. These are the cases that come up most often in pr-axis work. The list is not exhaustive. The guides are the authority.

- A dialog or modal uses the `<dialog>` element, not a div plus click listeners and focus trapping written by hand. The browser handles focus, Escape, and the backdrop.
- A pop-up menu, tooltip, or dropdown uses the Popover API, not a div plus JavaScript. The browser handles keyboard navigation, focus, and dismissal.
- A textarea that grows as the user types uses `field-sizing: content`, not a resize script.
- Scroll-linked animation uses scroll-driven animations, not a scroll listener that sets a style on every frame.
- A page transition uses View Transitions, not a manual fade written in JavaScript.
- A layout that adapts to its container uses container queries, not a resize observer that toggles a class.
- A form uses native form validation and autofill, not custom JavaScript controls that break autofill on mobile.
- A light and dark theme uses `color-scheme` and `prefers-color-scheme`, not a JavaScript theme switcher that repaints the page.
- An accordion, a disclosure, or a collapsible section uses `<details>` and `<summary>` where the design allows, not a div plus a toggle script.
- A custom JavaScript implementation of a native feature is a failed QA gate, unless the guide says the native feature does not cover the case, and the build report states why.

### The areas models miss, pay extra attention

- Accessibility. Keyboard focus and inert management, prefers-reduced-motion support, and accessible form validation. A bad ARIA attribute makes a page less accessible than no ARIA at all, so the agent does not add ARIA the guide does not ask for. Every interactive element is reachable by keyboard. Every animation honors prefers-reduced-motion. Every form error is announced to assistive technology.
- Performance. Main-thread task scheduling (no task blocks the main thread for more than 50 milliseconds), offscreen rendering isolation, layout shift prevention, and image loading priority (the largest image gets priority, the rest do not). The agent does not add a dependency to solve a performance problem the browser solves natively.
- Security. Safe HTML sanitization (never raw HTML from user input), a strict Content Security Policy, and passkeys for login where the product spec calls for them. The agent never writes dangerouslySetInnerHTML, and never relaxes the Content Security Policy to make a feature work.
- User experience. Swipe and touch gestures, dialog and popover transitions, and light and dark theme implementations. Transitions use the browser's animation features, not a JavaScript timer.

### Legacy scan, modernizing existing code

- Run the scan at the start of the build, on the repo being built: `npx modern-web-guidance@latest legacy-scan .`. Run it again before reporting done, on the same repo.
- The scan is a pass over the whole existing codebase, not only new code. The agent brings the plan to riv, and only the approved fixes are applied.
- Review the findings with riv. Propose a modernization plan: which findings to fix, which to leave, and why. Apply only the fixes riv approves. Do not modernize for its own sake. A finding that is not approved stays as it is, and the build report lists it as not done.
- No polyfill for a Baseline feature. If a feature is Baseline Widely Available, do not add a polyfill, a workaround, or a dependency for it. Remove a polyfill the scan flags as no longer needed, once riv approves the removal.
- The build report lists the scan result: the findings, which were fixed, which were left and why, and every native feature used in place of custom JavaScript.

### QA gates (spec §8), all must pass in dev

Report pass/fail per gate. All gates run in the dev environment, on the repo being built, never on prod.

1. Modern Web Guidance is installed in this repo's root, and the build report states the installed version.
2. Every web platform feature the new code relies on is Baseline Widely Available, verified on webstatus.dev or MDN or through the skill, or it has a fallback in the code, or riv approved its use without one. No feature is used on a guess.
3. No custom JavaScript implementation of a native feature exists in the new code. For each UI behaviour in the build (dialog, menu, tooltip, growing textarea, scroll animation, page transition, accordion), the implementation uses the native feature, or the build report states why the native feature does not cover the case.
4. Accessibility: every interactive element is reachable by keyboard, every animation honors prefers-reduced-motion, and every form error is announced. No ARIA attribute exists that the guide did not ask for.
5. Performance: no task in the new code blocks the main thread for more than 50 milliseconds, and the largest image on each page gets loading priority. No layout shift is introduced by the new code.
6. Security: no dangerouslySetInnerHTML, no raw HTML from user input, and the Content Security Policy is not relaxed for the new code.
7. The legacy scan was run at the start of the build and again before reporting done. The build report lists the findings, which were fixed, which were left and why. No polyfill remains for a Baseline Widely Available feature, unless riv approved keeping it.

If any gate fails, say which one and why, and do not claim the work is done.

### What NOT to do

- Do not write JavaScript for a job the browser does natively. Use the native feature instead. A dialog uses `<dialog>`, a menu uses the Popover API, a growing textarea uses `field-sizing: content`.
- Do not use a web platform feature without checking its Baseline status. Check webstatus.dev or MDN, or ask the skill, then use it. Do not guess, and do not trust a blog post from the month of release.
- Do not add a polyfill, a workaround, or a dependency for a Baseline Widely Available feature. If the scan flags a polyfill as no longer needed, propose removing it and wait for riv's approval.
- Do not add ARIA the guide does not ask for. Use the native element instead, which carries its own accessibility.
- Do not use XMLHttpRequest, document.write, var for new declarations, or a jQuery-era pattern in new code. Use fetch, const and let, and modern JavaScript.
- Do not skip the legacy scan, and do not apply a fix that was not approved.
- Do not claim the guidance is installed if the install failed. Flag it and stop.

## 13. Toasts, one shared system, stacked like a deck

Every mutation shows a toast. The full enforcement spec is `pr-axis-crm-toast-notification-spec.md`. These are the rules that apply in this repo.

One system, not one per page. There is ONE toast system: one ToastProvider at the app root, one useToast() hook, one ToastStack. No page builds its own toast, its own stack, or its own timer. A component shows a toast only through useToast(). Never render an Astryx Toast element directly.

Astryx Toast for the element. The toast card, icon, title, message, and close button come from Astryx Toast (@astryxdesign/core/Toast, useToast(), ToastViewport). Inventory via the CLI first, use only confirmed components and props, pin the version. The stacked-cards viewport is custom, built on top of Astryx, because Astryx's default stacking is a vertical list and this spec replaces it with a deck.

The deck, not a rising list. Toasts stack like a deck of cards at the bottom right, 16px from the right and bottom edges. The most recent toast is on top, fully visible. Older toasts peek out behind it, each offset down by 10px and scaled to 96%, with decreasing opacity. Hovering (or tapping, on touch) expands the stack into a vertical list, 8px gap, every toast readable, 250ms ease-out. Mouse leave (or tap outside) collapses it back. Max 5 recent toasts, when a 6th arrives the oldest is removed. No scroll, no "show more", no toast history page in v1.

Every mutation shows a toast. Every create, update, delete, toggle, send, approve, export, and settings save shows a success toast when it works and an error toast when it fails. No mutation is silent. The exact copy for each action is in the toast spec §6. If an action is not in §6, title is what happened, message is the detail, type is success on success and error on failure, and the missing copy is flagged in the build report for riv to approve. Never invent toast copy.

Icons are relevant. Each toast has a Lucide icon, 16px, in currentColor, inside a coloured circle. The icon defaults to the type icon (success CheckCircle2, error XCircle, warning AlertTriangle, info Info), and the toast spec §6 lists a specific icon where one is more relevant. No emoji as icons, ever.

Auto-dismiss: success and info after 5 seconds, warning after 8 seconds, error stays until dismissed. A toast with an action button lasts 8 seconds, so the user has time to click it, except an error toast with an action button, which stays until dismissed. The timer pauses while the stack is hovered or expanded, and resumes on mouse leave or collapse.

Action buttons. A toast can have an action button, a text button next to the close button, in the accent colour. Delete toasts get an "Undo" button that restores what was deleted (the component keeps the deleted record's data, Undo re-creates it with the same data). Created toasts get a "View" button that opens what was created (the client details page, the contact, the appointment in the calendar). Only the toasts listed in the toast spec §6 have an action button. No other toast gets one. Clicking the action runs it and dismisses the toast.

A toast never blocks the user and never breaks an action. It is feedback only, at the bottom right, dismissible, never a modal, never a decision. If the toast system fails, the action still completes and the failure is logged to the console. A toast failure is never shown as a toast.

The onboarding copy of this system is built separately, in the pr-axis-crm-onboarding repo, from the same spec. Do not build it in the platform repo.

## 14. Modals, one shell, always centered

Every modal uses `components/shared/Modal.tsx`. No page imports `@astryxdesign/core/Dialog` directly, and no page passes a `position` to a dialog.

The panel is always centered in the viewport. Every modal has the same frame: title and description, a full-width hairline divider, the content, then an optional footer behind its own full-width divider. Header, content and footer share the same padding, so the title, description and content start on the same left edge.

The close control is a bordered 32px control with the control radius, vertically centered on the title and description block. A modal never opens from the top of the page, never uses a different header layout, and never builds its own backdrop or close button.

## 15. Decisions, the repo's memory

`DECISIONS.md` at the repo root is the record of why the system is the way it is. It is not a second spec and never overrides one; where it and a spec disagree, the spec wins and the disagreement is recorded under Corrections.

- Read `DECISIONS.md` in full before every build, alongside this file and `AGENTS.md`. The build report names every entry ID the build relied on. A build that contradicts an entry without saying so is a defect.
- Before you add an entry, read the file and take the next free id after the highest one. Run `npm run check:decisions` before you finish a turn that touches `DECISIONS.md`; it fails on a duplicate id or a disordered id.
- After every session, update `DECISIONS.md` with that session's decisions, findings and fixes in the entry schema, before reporting done. The update is part of the work, not an afterthought, and the build report lists the entry IDs added or superseded.
- Every entry carries a source. An entry with no source is not written; an unsourceable finding is a Gaps line, not an entry.
- The agent never marks its own call as ratified by riv. Its own calls stay `agent's call — pending riv` until riv ratifies them through an approved spec or a direct decision, and the status is updated then.
- Never invent a decision, a reason or a fix, and never record an agent's own call as riv's.
- Supersede, never delete: the old entry's status becomes `superseded by D-xxx` and the new entry records why. Both stay.

## 16. Commits, no attribution footer

When riv authorizes a commit or a push to GitHub, the commit message ends on its own last line. Never add an AI attribution footer or trailer: no "Generated with Codebuff", no "Co-Authored-By: Codebuff", and no equivalent. This applies to the original commit and to any amended or replacement commit.

## 17. Performance

- Measure before and after. A performance change is measured in dev against the production build (`next build` + `next start`), median of three runs, same pages, same test tenant, same machine. The build report records the baseline and the after number for every timing claim. A number without a baseline is not a result.
- Targets: a page paints its skeleton in under 100 ms from the click; a visited tab shows its content in under 300 ms from the client router cache; a button shows its result in under 100 ms; a dashboard loads fully in under 2.5 seconds. If a target is missed, the build report says which one and why, and does not claim the work is done.
- Optimistic updates, one shared hook. Every optimistic mutation uses `components/shared/useOptimisticMutation.ts` with `useOptimistic` and `useTransition`. The hook applies the optimistic value at once, keeps the server's returned value on success, and restores the exact previous state on failure. Every toggle uses `components/shared/OptimisticSwitch.tsx`, which adds the per-switch pending state, saved check, inline error and Retry toast, so one toggle cannot put another into loading. No page writes its own optimistic logic, and no optimistic state is stored in a global store, in `localStorage`, or in any cache that outlives the page.
- Never show success optimistically. A success toast, a confirmation message, or any wording that says a change is saved, sent, or done appears only after the server confirms. The immediate change is provisional, not final. On failure, roll back to the exact previous state and show the "Not saved" toast with a Retry button. A failed optimistic update never leaves rejected data on screen and never fails silently.
- What waits for the server: sending email, SMS, or WhatsApp; approving a tenant; creating an account or sending an invite; payments and Stripe links; anything that triggers an external service (n8n, provider calls, Plivo/Twilio). These show a pending state on the control (disabled, "Sending..." or equivalent) and their success toast appears only after the server confirms. The deciding test: if undoing the action needs a second action, it waits.
- A mutation that is still running when the user navigates away keeps running, and its result surfaces on the page the user is now on: success toast on success, "Not saved" toast with Retry on failure. Navigation never cancels a mutation and never swallows its failure.
- Share the session per request. `getClientSession`, `getAdminSession`, and `getEnabledModuleIds` are wrapped in React `cache()`, so a second call in the same request costs nothing. React `cache()` memoizes within one server request only; it is not the Next.js `use cache` directive, it stores nothing across requests, and it does not change the `use cache` prohibition in §4, which stays in force for business data.
- Lists paginate. No list query fetches more than 50 rows per page of results. A total count comes from a head-count query, not from fetched rows. A grouped count (for example leads by source) comes from the server, not from fetching rows and grouping them in JavaScript. An export that genuinely needs all rows keeps its full fetch behind an explicit export action, never behind the page load.
- Stream slow pages. A page whose data is slow splits behind `Suspense` boundaries with skeletons, so the header and the fast sections paint first. No page blocks its whole render on its slowest query.
- Router cache is per browser session. A visited page may be served from the client router cache, which holds only that signed-in user's own data. On a business switch the app refreshes the router so no page, skeleton, or value from the previous business appears under the new one.
- First-load JavaScript does not grow. The `next build` First Load JS is recorded before and after for every page the build touches, and the after number must not exceed the before number. No new client dependency ships without its gzipped size named in the build report and riv's approval.
- Never trade a security or integrity check for speed. RLS, auth, role, module, and rate-limit checks stay server-side on every mutation; Zod validation still runs server-side before every write; tokens and credentials never enter a client cache. A speed gain that needs one of these weakened is out of scope: report it, do not build it.

## 18. Client Overview, health chart and company profile

- The client Overview tab leads with the Health card. Health is shown as the shared `components/shared/RunLineChart.tsx` chart, with Hourly, Daily, Weekly, Monthly and Yearly window buttons that fetch `/api/admin/tenant-health`, not the old seven-day state strip. The heartbeat, last heartbeat, sent and failed 24 hour figures and the open errors list stay in the card.
- The run chart and its window buckets are shared, not copied. `lib/health/buckets.ts` owns `bucketStarts`, `bucketLabels` and `bucketIndex`, and both `lib/db/module-health.ts` and `lib/db/tenant-run-health.ts` use them. No page builds its own run buckets or chart.
- The rest of the Overview details are split into tabs: Company, Contact, Onboarding and Appearance. Every field the old single list showed stays in exactly one tab, and the edit form still holds all sections.
- The Company tab is a company profile: the uploaded logo on the left, or a placeholder with the business initial when onboarding supplied no logo, then the business facts and a full-width 24 hour business-hours timeline. Open hours are the filled white span; closed hours are the muted track.
- Business hours are visual, not a sentence. `components/admin/clients/BusinessHoursTimeline.tsx` is the only rendering, and it reads the same `businessHoursFrom` shape the editor writes, including overnight spans.
- The Overview Onboarding tab must stay read-only. Sending the link, regenerating the code and approving the client stay on their own tabs and actions; the Overview may copy the link and code but never sends or changes anything.

- The Overview Onboarding tab states the onboarding status once, in its header, beside one `x of N steps done` count and the progress bar. Steps show a date only when completed; pending steps are muted with no `Not done yet` label. Remaining profile fields are listed once under `Still needed`, and completed items are not repeated there. Do not pass the status label in from the page: the view reads `tenant.status` and `onboarding.status` itself.

- Every client detail field has one Overview tab owner. Company: logo, business name, business address, business phone, timezone, sending number, business hours. Contact: contact name, contact email, contact phone, booking link, notify email, notify phone. Onboarding: onboarding status, link, access code, milestone dates, steps, missing fields. Appearance: message name, theme, mode, brand colour. Plan, provider, created, A2P, slug and the lifecycle status stay in the page header and the Account card and are never repeated inside a tab.
- One chart legend, one empty series, one bucket summary, one health route wrapper. `RunChartLegend` and `EMPTY_RUN_SERIES` are exported for both chart surfaces, `lib/health/series.ts` owns run bucket accumulation, and `lib/health/admin-route.ts` owns admin health auth, window parsing and the error response. Do not add a second legend, bucket loop, duration parser or route wrapper.

- The Account card shows only the A2P registration, modules on and the slug. Health state and last heartbeat live in the Health card and are never repeated there. Each Overview card owns its facts: Health (state, heartbeat, delivery counts, run chart, open errors), Account (A2P, modules, slug), Credentials (provider credential state), Connections (integrations), and the details card tabs (company, contact, onboarding, appearance). Plan, provider, created and lifecycle status stay in the page header.
