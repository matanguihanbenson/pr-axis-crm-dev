# AGENTS.md, pr-axis CRM

Read this file in full before writing code, in every build phase. The full rule set is in `rules.md` in the repo root. If this file and the platform spec (`pr-axis-crm-platform-spec.md`) disagree, the spec wins and this file must be corrected to match.

## Decisions, the repo's memory

- Read `DECISIONS.md` in full before every build, alongside this file and `rules.md`. The build report names every entry ID the build relied on.
- After every session, before reporting done, add that session's decisions, findings and fixes to `DECISIONS.md` in its entry schema, and list the entry IDs added or superseded in the build report.
- A build that contradicts an entry without saying so is a defect.
- Never mark the agent's own call as ratified by riv. Ratification comes only from riv, through an approved spec or a direct decision.
- A decision is superseded, never deleted: set the old entry's status to `superseded by D-xxx` and add the new entry with the reason.

## Stack (pinned, see spec §3.6)

Next.js 16.4.5, React 19.3.1, TypeScript (latest stable), Tailwind CSS 4.3.5, Supabase (Postgres), Vercel, n8n (self-hosted, Docker image pinned to an exact tag, never `latest`). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time. Never Node 20 or 25 (end of life, unpatched). Pin exact versions in `package.json`, commit the lockfile, re-check for a security release at the start of every build phase.

## Comments, write fewer, write better

- A comment explains WHY, not WHAT. If the code is clear, it needs no comment. Rename first, comment only if the why is still not obvious.
- Never write a comment that restates the code. No file-header summary comments. No commented-out code (delete it, git keeps the history). No TODO or FIXME without an owner and a condition.
- A comment must be updated or deleted in the same change as the code it describes. A stale comment is worse than no comment, because it lies.
- If a function needs a long comment to be understood, split the function first.

## Workarounds, root cause first, never copy the hack

- Find the ROOT CAUSE first. Do not reach for a timing hack (`setTimeout(..., 0)`, `requestAnimationFrame`, a forced re-render, an artificial delay) as the first fix.
- A timing workaround is allowed only when the root cause is in a third-party library or a browser quirk. Its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. A workaround with no root-cause note does not ship.
- Never copy a workaround to another component. A fix for one flicker does not apply to a different flicker unless the root cause is proven to be the same.
- `setTimeout(..., 0)` is a smell, not a pattern. Do not add more of them.

## DRY, one implementation per behaviour

- Before writing a new function, method, component, endpoint, workflow, or module, search the codebase for one that already does it. If it exists, reuse it. Do not write a second one.
- If two methods do the same thing, delete one and update all callers to use the surviving one. Do not leave both.
- When you fix a bug, search for the same logic elsewhere. If it exists in a second place, do not copy the fix there. Eliminate the duplicate first, then fix it once.
- No copy-paste of a code block into a second file. Extract it into a shared function or component and call it from both places.
- The build report lists every duplication found and removed, and every shared utility created.

## Security

- RLS on EVERY table, no exceptions. A business table's policy is: the current user can only read and write rows where `tenant_id` equals their own tenant.
- Secrets are server-side only, never in code, repo, chat, or browser. A secret found in the repo is a failed QA gate. The platform static keys (`resend_api_key`, `n8n_writeback_key`) are encrypted at rest like per-tenant credentials: save with `{ encrypted: true }`, read with `resolveSecretSetting`, and run `scripts/encrypt-static-keys.ts` after upgrading a database that holds older plaintext values.
- Every password field uses `PasswordInput` from `components/ui/Input.tsx`, which carries the show and hide eye toggle. No page builds its own password field or its own toggle.
- Validate every input with Zod. No `dangerouslySetInnerHTML` anywhere.
- Never cache tenant-scoped data with `use cache` unless the cache key includes `tenant_id`. Default: do not use `use cache` for business data at all.

## Performance

- Fast is the default. Every page paints its skeleton in under 100 ms, every visited tab shows its content in under 300 ms, every button shows its result in under 100 ms. Measure in dev against the production build before claiming a number.
- Optimistic by default, for reversible actions only. A toggle, a status change, or a local edit updates the screen at once with `useOptimistic`, then reconciles with the server. The shared hook is `components/shared/useOptimisticMutation.ts`; every toggle uses `components/shared/OptimisticSwitch.tsx`, which keeps pending state per switch so one toggle cannot put another into loading. No page writes its own optimistic logic.
- Never show success optimistically. A success toast or confirmation appears only after the server confirms. On failure, roll back to the exact previous state, show the "Not saved" toast with Retry, and never leave rejected data on screen.
- Anything irreversible or with an external effect waits for the server: sending email, SMS, or WhatsApp, approvals, invites, payments, anything that triggers an external service. Pending state on the control, success only after confirmation.
- Share the session per request with React `cache()`. Never fetch the same session or module list twice for one request. React `cache()` is per-request only and does not touch the `use cache` prohibition.
- No page fetches more than it shows. Lists paginate at 50 rows; counts come from the server, not from fetched rows.
- Never trade a security or integrity check for speed. RLS, auth, role, module, and rate-limit checks stay server-side on every mutation. A speed gain that needs one weakened is reported, not built.

## Structure

- Organised by concern, not by page. See the directory map in spec §3.5. A file does one job. Pages only compose. Components only present. Data access lives in `lib/db/`. Access decisions live in `lib/auth/`.
- A component used on more than one page lives in `components/shared/` or `components/ui/`, never duplicated into two pages.
- One modal shell: every modal uses `components/shared/Modal.tsx`, centered, with the shared header, full-width dividers and padding. No page imports `Dialog` directly (see `rules.md` §14).
- Each module's code lives in its own `features/<module>/` folder. A module never imports from another module's folder.

## Modules

- Every capability is a module, registered in `lib/modules.ts`. A module is on or off per tenant via `tenant_modules`. Off means hidden, routes 404, webhooks not registered, data preserved. No code change or redeploy to toggle it.
- A module declares its customer-visible `features`. Tenant state is `tenant_module_features`, with a missing row meaning the registry default. `requireFeatureEnabled` and `buildNav` hide a route feature; `getPublicBookingTenant` hides the booking form; `readFeatureEnabled` stops a workflow before n8n. The module settings page and the System → Modules tab both render from the registry, so a new module, feature, or category appears without touching settings UI.
- Approval and repair share one owner path (`linkOwnerAccount`) and approval enables the plan's default modules before it flips the status, so a failure is retryable. A booking's slot and capacity rule are enforced in one transaction by `create_capacity_booking`: one booking per slot at the default limit of 1, a clock-hour cap above 1, no cap when no limit is set, and one refusal when two requests take the last seat. A test booking, or one cancelled, completed, a no-show or deleted, holds no capacity. Every stage change, from the board or the contact form, must name one of the tenant's own stages.
- Platform switches live in `platform_modules` / `platform_module_features`, service-role only. Platform OFF beats tenant ON, and the tenant rows are never rewritten. A new feature for existing tenants ships with explicit OFF rows; new tenants follow the platform default, then the registry default. System → Modules renders registry category tabs, two cards per row with feature and tenant counts, and a per-card dashed run chart beside the switches for successful, failed and slow runs. One shared Hourly, Daily, Weekly, Monthly and Yearly filter applies to every card. Axis labels follow the window: Hourly runs from 12am through 11pm, Daily covers seven weekdays, and Weekly, Monthly and Yearly use dates, month names and years. Muted dotted level lines sit behind the run lines. Hovering a chart shows that bucket's Total runs, Successful, Failed and Slow counts. The admin-only health route refreshes the charts every 15 seconds, and its refresh status sits below the time-window filter. An always-on module shows its label once in the card header, and once in the module detail header, not beside the controls. Each platform switch has its own pending state and saved check, shows a success toast only after the server confirms, and revalidates both the card page and the module detail page. The module page is `/admin/system/modules/[moduleId]` with its own Breadcrumb and Back button, a summary of feature state, and a feature search. The client Modules tab uses full-width searchable rows and links to a tenant module settings page with a Back button, feature summary and feature search. Search fields use the shared `SearchField` and filter in the browser.
- A tenant's booking link is written at creation as `{app origin}/booking/{slug}`, whatever the booking module state, and no automated path clears or overwrites a stored value. The module switch gates the public page, not the stored link, and a custom link an admin pasted is never replaced by generation or backfill.
- A module never reads another module's tables. It reads only the shared core (`contacts`, `messages`, `workflow_runs`) and its own tables.

## Copy

- No em-dashes in user-facing copy. American English. Never invent copy, flag it if it is missing.
- Every feature has an info button (a small "?" circle) that opens a popover explaining it in plain language. One implementation: `components/shared/InfoPopover.tsx`.

## Errors

- Never vague. Every error has a code, a cause, and a fix. "Something went wrong" never appears. The client gets a plain-language message. The admin gets the full detail. Every error is logged.
- Telephony webhooks verify the provider signature against the tenant's stored auth token before the module gate or any write, and fail closed with 401 `The call could not be verified.`; there is no skip flag or unverified fallback. A missing credential or app URL logs `CRM_CONFIG_MISSING`; a bad signature logs `CRM_UNAUTHORIZED` with the reason and provider in the detail. The health event message names the actual cause and the fix, while the provider-facing 401 stays generic. A call is claimed in the shared store on the provider's call id (`CallSid` or `CallUUID`), so a captured request or a provider retry is rejected on any instance, even when Plivo regenerates its nonce. The claim is taken immediately before the first business write, after the module gate. Only a delivered automation marks the call processed; a failed trigger or a contact error releases the claim so a retry can finish the automation. A processed call is remembered for 24 hours, a claim with no result expires after five minutes. The route is throttled at 60 requests per minute per supplied tenant slug or To (see `rules.md` §5).

## QA and reporting

- All QA gates run in dev, on test tenants, never prod. The gates are in spec §17 (21 gates). Every gate must pass before reporting done. Report pass/fail per gate.
- The build report lists what was built, what was tested, what failed, every shared utility created, every duplication found and removed, and every version actually installed, plus the `npm audit` result.

## Modern web guidance, write code like it is 2026, not 2019

- Install Modern Web Guidance first, in the repo root: `npx modern-web-guidance@latest install` (update with `npx modern-web-guidance@latest update`). Record the version in the build report. Full rules in `rules.md` §12, full spec in `pr-axis-modern-web-guidance-spec.md`.
- Baseline is the line. Use a web platform feature only when it is Baseline Widely Available. A feature that is only Newly Available needs a fallback or riv's approval. Never guess a feature's status, check webstatus.dev or MDN, or ask the skill.
- Native first. Before writing JavaScript for a UI behaviour, check whether native HTML or CSS does it (`<dialog>`, Popover API, `field-sizing: content`, scroll-driven animations, View Transitions). If the guide says native, use native. A custom JavaScript version of a native feature is a failed QA gate.
- On existing code, run `npx modern-web-guidance@latest legacy-scan .` at the start of the build and before reporting done. Apply only the fixes riv approves.

## Toasts, one shared system, stacked like a deck

- Every mutation shows a toast. Every create, update, delete, toggle, send, approve, export, and settings save shows a success toast when it works and an error toast when it fails. No mutation is silent. Full rules in `rules.md` §13, full spec in `pr-axis-crm-toast-notification-spec.md`.
- One system, not one per page. One ToastProvider at the app root, one `useToast()` hook, one ToastStack. No page builds its own toast, stack, or timer. Show a toast only through `useToast()`. Never render an Astryx Toast element directly.
- Astryx Toast for the element (`@astryxdesign/core/Toast`, `useToast()`, ToastViewport). The stacked-cards viewport is custom, built on top of Astryx, because Astryx's default stacking is a vertical list and this spec replaces it with a deck.
- The deck: toasts stack like cards at the bottom right, most recent on top, older ones peeking out behind it. Hover (or tap, on touch) expands the stack into a vertical list, 250ms ease-out. Max 5 recent toasts, a 6th removes the oldest.
- Icons are relevant. A Lucide icon, 16px, in `currentColor`, inside a coloured circle. Default is the type icon (success CheckCircle2, error XCircle, warning AlertTriangle, info Info). The toast spec §6 lists a specific icon where one is more relevant. No emoji as icons.
- Auto-dismiss: success and info after 5 seconds, warning after 8 seconds, error stays until dismissed. A toast with an action button lasts 8 seconds, so the user has time to click it. The timer pauses while the stack is hovered or expanded.
- Action buttons: delete toasts get an "Undo" button that restores what was deleted, created toasts get a "View" button that opens what was created. Only the toasts listed in the toast spec §6 have one. Clicking it runs the action and dismisses the toast.
- Copy comes from the toast spec §6. Never invent toast copy. If an action is not in §6, title is what happened, message is the detail, and the missing copy is flagged in the build report.
- A toast never blocks the user and never breaks an action. It is feedback only. If the toast system fails, the action still completes and the failure is logged.
- The onboarding copy is built separately, in the pr-axis-crm-onboarding repo, from the same spec. Do not build it here.

## Client Overview, health chart and company profile

- The Overview tab leads with the Health card. Health uses the shared run line chart (`components/shared/RunLineChart.tsx`) with Hourly through Yearly window buttons; it does not use the old seven-day state strip. Keep the heartbeat, sent and failed 24 hour figures and the open errors in the card.
- Run buckets, legend, empty series and the admin route are shared. `lib/health/buckets.ts` and `lib/health/series.ts` serve both run health readers, `RunChartLegend` and `EMPTY_RUN_SERIES` are exported for both charts, and `lib/health/admin-route.ts` wraps both health routes; do not write a second bucketing, legend, empty series or route implementation.
- Client details are read-only tabs: Company, Contact, Onboarding, Appearance. Every field stays in one tab, and the Edit form still covers all sections.
- Company tab: uploaded logo on the left, or the business initial as a placeholder, then business facts, then the full-width business-hours timeline with open hours filled white (see `rules.md` §18).
- The Overview Onboarding tab is read-only. Send, regenerate and approve stay on their own tabs; the Overview may copy the link and code only. It states the status once beside one steps-done count, dates completed steps only, and lists only the fields still missing under `Still needed`; never pass the status label in from the page.
- Every detail field has one tab owner. Company: logo, business name, address, business phone, timezone, sending number, business hours. Contact: contact name/email/phone, booking link, notify email/phone. Onboarding: status, link, code, dates, steps, missing fields. Appearance: message name, theme, mode, brand colour. Plan, provider, created, A2P, slug and lifecycle status stay in the page header and Account card.
- The Account card shows A2P registration, modules on and the slug only. Health state and last heartbeat belong to the Health card. Each Overview card owns its facts: Health (state, heartbeat, delivery counts, chart, errors), Account (A2P, modules, slug), Credentials (provider credentials), Connections (integrations); never repeat one card's facts in another.

## What NOT to do

- Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand.
- Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project.
- Do not duplicate, do not invent a table, field, component, route, or endpoint that is not in the spec, do not disable RLS, do not use a gradient, a glow, an emoji icon, a stock photo, a fake stat, or lorem ipsum.

## Agent workflow, the `agents/` folder

- Read `agents/tasks.md` and `agents/status.md` before you start a task. The rules for each agent are in `agents/rules/`.
- One agent works one task at a time. Take your own task line in `agents/status.md` before you edit a file, and set it back to `done` when you finish.
- Write your result in `agents/status.md` and tick your task in `agents/tasks.md` when you are done, and add your `DECISIONS.md` entry as §15 says.
- Do not touch a file that another agent owns. Ownership is listed in `agents/README.md` and in `agents/rules/<agent>.md`.
- An agent rule file is the detail for that agent only. It never overrides `rules.md` or the platform spec.
- Nothing in `audit/` is committed. It holds security reports on defects that are not fixed yet.

<!-- ASTRYX:START -->
Astryx v0.7.17 · 174 components
CLI: run every command as `npx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then Tailwind utilities backed by tokens. No raw hex/px.
- THEMES: palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app (`editor set <name> spacing tight`), never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page: `editor how "<ask>"` names the `set … --on <part>` line. No app yet: `astryx experimental theme preview app <dir>` makes a starter app that shows the theme. To make or change a theme (colors, fonts, corners, spacing, a look from a picture), prefer the experimental theme editor over hand-written theme files: `astryx experimental theme editor new <name> --like neutral`, then `editor set <name> <thing> <value>` or `editor how "<what you want>"`; wire it with `astryx theme add <name>`; after each change look at it with `astryx experimental theme editor show <name> --png` (takes pictures of real components) and open the PNGs it writes; a theme change is not done until you have looked at the pictures. In code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded/arbitrary value (bg-[#fff], p-[13px]) with the component or a token-backed utility.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
