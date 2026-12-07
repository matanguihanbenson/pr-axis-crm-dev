# pr-axis CRM — Self-serve restructure refactor spec

> Superseded for shipping, 7 December 2026 (D-212). The shippable work is now three separate specs: `pr-axis-crm-dashboard-correctness-spec.md`, `pr-axis-crm-audit-grant-backfill-spec.md` and `pr-axis-crm-booking-confirmation-spec.md`. Targets 1, 2, 3 and 6 are deferred (D-213 to D-215). This file is kept as the audit, revision and niche-table history and is not a build instruction.

Status: REVISION 2, corrected for build. Awaiting the product owner's approval.
Date: 7 December 2026.
Repo: matanguihanbenson/pr-axis-crm-dev, branch main.
Scope: this repo only. This spec covers pr-axis-crm-dev and nothing else. The separate onboarding repo (pr-axis-crm-onboarding) and the onboarding subdomain (onboarding.pr-axisdev.com) are out of scope and are not build targets anywhere in this spec. Where this spec says "onboarding", it means the internal onboarding module in this repo (lib/db/onboarding.ts), never the separate repo.
Audited HEAD: fcd8e6472a4d2f0fbc81e5a3f45351a52f33d9f8 ("fixed styling and booking", 7 December 2026 14:50:58 UTC).
Previous audited ref: 1117185e4724adefedb82a664f208c43ce84f064 (4 December 2026).
Kind: refactor. This spec restructures the process and procedures only. It does not change what the product does for an existing tenant, and it does not break the current process.

## Revision 2 — what changed and why

Every change below fixes a point where Revision 1 could not be built or could not be verified. Each one carries its own decision entry.

| Rev 2 change | Revision 1 problem | Evidence at HEAD |
| --- | --- | --- |
| Gate commands are `npm run typecheck` and `npm run test:all` | `npm test` does not exist, so G-1 could never run | `package.json` has no `test` script; `test:all` is the suite |
| Custom roles are a second axis on membership, not new members of the `Role` union | `can(role, capability)` has no tenant id, `Role` is a closed union, and nothing could ever hold a custom role | `lib/auth/roles.ts:29`; `lib/db/types.ts:15`; nine call sites |
| A niche tenant keeps its template through every plan change | `planModuleIds()` with no niche is called by the plan change and the billing preview, which would re-enable the full default set | `lib/db/tenant-plan.ts:74,77`; `BillingGroup.tsx:63` |
| `manageUrl` is dropped from the booking return | no manage-token code exists outside SQL | `manage_token` has zero TypeScript references |
| The Stripe SDK is an approved, pinned dependency | Target 3 needed a checkout and webhook but named no dependency | no `stripe` in `package.json`; no `lib/billing/` |

## 0. Instructions to the coding agent — read first

Read DECISIONS.md in full before building, then read AGENTS.md and rules.md. Follow the hierarchy rules > AGENTS.md > decisions > build spec > code comments.

After finishing, update DECISIONS.md with one new entry per work package below, using the Problem / Fix / Why schema, and record every deviation, every open question, and every file that was intentionally left untouched. Do not silently overwrite any spec in docs/.

Work in the dev environment only. Test on the test account test3 only, never on the product owner's main account. Nothing in this spec goes to production until the product owner says so.

Run the repo's gates before reporting done:

- `npm run typecheck`
- `npm run test:all` (the Bun suite; it reads `.env.local` and needs the dev database, and takes about three minutes)

There is no `npm test` script. A file existing is not proof; a gate passing is. Report each gate in §10 as pass, fail, or not run, with the command and the output. An unrun gate is reported as not run, never as passed.

Write in the third person in every doc, decision, and comment that could ship in a public repo. No personal names anywhere.

If any instruction in this spec conflicts with the code as it is at HEAD, stop on that package, record the conflict in DECISIONS.md, and continue with the packages that do not conflict. Do not invent a workaround that changes behaviour.

## 1. What this spec does and does not do

It does: restructure onboarding, module selection, billing foundation, dashboard gating, booking confirmation, and the roles foundation so a new client can set the CRM up for themselves by niche, while every existing tenant keeps exactly the behaviour, data, routes, and module state it has today.

It does not:

- Add any new module, niche module, or website builder. The website builder is a separate greenfield build with its own spec; it is out of scope here.
- Change any price, invent any price, or invent any per-plan module list. No prices are settled. The registry has no price field and this spec does not add one.
- Change any existing tenant's enabled modules, status, billing behaviour, or data.
- Touch the separate onboarding repo or subdomain. This spec is for pr-axis-crm-dev only; the signup page and the onboarding subdomain live in their own repo under their own spec.
- Rename, remove, or move any existing public route, admin route, or client route.
- Change any Row Level Security policy, any webhook signature rule, or any n8n workflow contract.
- Bundle any individual audit fix. The audit findings listed in §9 stay on their own one-concern fix specs.

## 2. Where it lives

Admin side — no new admin page and no removed admin page:

- Clients list (/admin/clients) and client detail (/admin/clients/[tenantId]): unchanged. The eighth tab, Bookings, stays exactly as built at HEAD (read-only week grid via AppointmentWeek, readOnly prop).
- Add client (/admin/clients/new): unchanged. `createClient()` in `app/(admin)/admin/clients/new/actions.ts`, gated by `requireAdminContext()`, stays byte-for-byte as it is. The admin path is the reference implementation for tenant creation; the signup flow (built in the separate onboarding repo, out of scope here) uses the same creation contract with the same arguments plus a niche id (§6, Target 1).
- System (/admin/system): two additive changes only — a button that runs the existing booking-link backfill helper (§6, Target 7), and the two Stripe key fields described in Target 3, added to the existing platform-key save if that save does not already carry them. No settings page is moved or renamed.
- Admin health / audit views: unchanged, except the additive grant in Target 7 that lets the existing listTenantAuditLog read succeed through the service-role client.

Client side — no existing client page is removed or re-routed:

- Dashboard (/dashboard), Contacts (/contacts), Pipeline (/pipeline), Messages (/messages), Calendar (/calendar), Booking and Appointments (/booking), Reviews (/reviews), Support (/support), Settings (/settings): all keep their current routes and roles. Only the display corrections in Target 4 and the booking confirmation additions in Target 5 touch them.
- Settings → Team → Roles: one new page is added under the existing Settings section (Target 6). It lists the built-in roles as read-only rows, lets the Owner add custom roles, and lets the Owner assign a custom role to a member. No existing Settings page moves.
- The public booking page (/booking/[slug]): unchanged routing and capacity behaviour; only the confirmation display gains the meeting details, notes field, and additive return fields (Target 5).

Public side — out of scope: the public signup page and the onboarding subdomain (onboarding.pr-axisdev.com) live in the separate onboarding repo, not in this repo. This spec does not build, move, or reference them as a build target. Target 1 covers only the CRM-side contract in this repo: the niche field, the niche catalogue, and the template resolution the signup flow calls.

Roles and permissions:

- Owner (client_admin) can sign up, pick a niche, pick modules within the limit, and manage custom roles. Staff (client_user) see exactly what they see today; this spec does not widen any staff capability. The platform admin (praxis_admin) keeps full admin access and keeps creating tenants exactly as today.

## 3. The current process as built at HEAD (audit evidence, 7 December 2026)

The audit at HEAD fcd8e64 verified the following. The agent must treat this as the baseline that must not regress.

- Tenant creation is admin-only: `createClient()` in `app/(admin)/admin/clients/new/actions.ts`, gated by `requireAdminContext()`, calls `createTenantWithOnboarding()` plus `setTenantModulesEnabled()` with the admin's module picks. There is no public signup, no niche concept, and no niche / self-serve / sites.pr-axisdev.com / website builder string anywhere in the code.
- The module registry (`lib/modules.ts`) holds exactly 14 modules: 10 default-on (core_crm always-on, missed_call, instant_reply, nurture, appointment, no_show, stale_lead, review_request, reporting, booking_page) and 4 add-ons off by default (payment_link, extra_workflow_pack, extra_channel, extra_pipeline). Every non-core module declares dependsOn: ["core_crm"]. `planModuleIds()` returns the identical set for both plans. There is no price field and no niche module in the registry. `seed_tenant_defaults()` inserts exactly that 10-on / 4-off set.
- Booking is the closest to done: capacity RPC create_capacity_booking with advisory locks, the 5-minute queue with booking_presence, the "Choose another time" leave-queue button, the month-view calendar (month default, max 3 dots per day, day popover reusing AppointmentRow), the automatic booking link written at creation as {app origin}/booking/{slug} regardless of module state, and client-side booking settings (Owner-only gear, Staff read-only). The remaining booking gaps are display gaps: the visitor never sees the meeting details, the confirmation lacks the meeting method and .ics download, and there is no notes field. The `manage_token` column exists, but no application code reads or writes it.
- Billing is manual invoicing only (`lib/db/invoices.ts`, `sendBillingPortalLinkAction`, `markInvoicePaidAction`). There is no trial, no subscription state, and no Stripe checkout in the code. There is no `stripe` dependency.
- Login rate limiting (Fix 01, built at 2f8b4cf) is present at HEAD, including the atomic RPC, Turnstile after 3 failures, admin Clear lockout, and trusted-IP headers. The telephony webhook signature verification (Fix 02) is present and exceeds its spec, including replay protection.
- The following are verified open and are not fixed by this spec: password-reset rate limiting (the only P0 still open), legacy plaintext platform secrets with no migration, the in-process-only rate limiter, the service-role audit SELECT gap, the FOR ALL soft-delete policies, exactly-one-owner enforcement, the dashboard fail-fast block, and the Gmail OAuth provider mismatch. Each belongs to its own one-concern fix spec (§9).

The service-role audit SELECT gap needs one precision: `20261127000001_grants.sql` did grant SELECT to service_role, and `20261129000400_audit_append_only.sql` then revoked all privileges on `audit_log` from every application role, re-granting SELECT only to `authenticated`. The gap is therefore the intended append-only revoke, not a missing original grant, and Target 7's additive grant is the correct fix.

## 4. The restructured process (target state)

The process is restructured, not replaced. Each step below maps to exactly one existing step, with the same outcome for existing tenants.

| Step | Current process (HEAD) | Restructured process (this spec) | What does not change |
| --- | --- | --- | --- |
| First contact | Admin interviews the client, then configures the instance by hand. | The client opens the public signup page (built in the separate onboarding repo, not in this spec), picks a niche, enters the business name, slug, owner email, description, and logo. | The admin interview path stays available; no existing tenant is re-onboarded. |
| Template | The admin picks modules per client. | The niche template seeds the tenant's modules from the registry (Target 2). The client sees only that niche's modules. | Module ids, registry entries, and the 10-on / 4-off registry defaults are unchanged. |
| Tenant creation | createClient() → createTenantWithOnboarding() → setTenantModulesEnabled(), status onboarding. | The signup flow calls the same createTenantWithOnboarding() contract with the same arguments plus the niche id; status is onboarding exactly as today. | The admin createClient() function is not modified. |
| Approval | approveTenant() enables plan modules before the status flip, then flips the status. | Unchanged, including the modules-before-flip order. The template resolution runs through the existing enablePlanModules call. | The approval order is not reordered. |
| Billing | Manual invoicing only. | Additive trial/subscription columns exist; Stripe checkout is new code only; existing tenants stay on the manual path (Target 3). | lib/db/invoices.ts, sendBillingPortalLinkAction, and markInvoicePaidAction are not modified. |
| Daily use | Dashboard counts and the checklist run regardless of which modules are on. | Dashboard sections respect the tenant's enabled modules, and one failing section no longer blanks the whole dashboard (Target 4). | No section's shape changes; no route changes. |
| Booking | The visitor books, sees "You are booked", and gets no meeting details. | The visitor sees the meeting details in the drawer and on the confirmation, can download a calendar file, and can add a note (Target 5). | Capacity, queue, slot, and window rules are unchanged. |
| Roles | Exactly three hard-coded roles: client_admin, client_user, praxis_admin. | The three built-in roles are unchanged, and a tenant can define a custom role as a named subset of one built-in role and assign it to a member (Target 6). | The three built-in roles, the exactly-one-owner rule, and the `Role` union are unchanged. |

## 5. Non-breaking rules (hard rules — a violation fails the package)

- Additive only. New columns are nullable with no default that changes an existing row. New tables start empty. New grants only add permission; no policy, grant, or constraint is removed or tightened. Never use DROP, never rewrite an existing row, never run a backfill that changes an existing tenant's enabled modules, prices, or status.
- No renamed or removed routes. No public, admin, or client route is renamed, removed, or moved. New routes are added only where this spec names them.
- No new module ids. Every template list in this spec uses only the 14 ids already in lib/modules.ts. A proposed niche module (quote follow-up, chair backfill, renewal chasing, and the rest of the planning file's Part B and Part C) is not built here and must not appear in any template list.
- No invented prices or per-plan lists. Do not add a price field, a price value, or a per-plan module list. Both plans keep the registry default until the product owner decides. If a step needs a price, stop on that step and record it as blocked in DECISIONS.md.
- One new dependency, and only one. Target 3 approves the official `stripe` package, installed with `--save-exact`. No other dependency may be added in this refactor. A package that replaces the approved one is a spec change, not an implementation choice.
- Existing callers observe zero change. Any function whose signature gains an optional argument must return exactly today's result when the argument is omitted. Any function whose return gains a field must keep every existing field with the same meaning. Where this spec adds a required argument at a call site (Target 6's capability set), the call site must produce the identical result for a member with no custom role; the gate proves it.
- Tenant isolation is never weakened. Every new query is tenant-scoped. The service-role client is used only in existing server-only paths. No secret, key, or token is rendered to the client except the masked last-four display already in place.
- The registry is the source of truth for enabled state. The planning file pr-axis-crm-modules-by-niche.md Part A called its list "12 default modules" and listed payment links and second pipeline as defaults; in the registry both are defaultEnabled: false. Resolved 7 Dec 2026 on the product owner's instruction: the planning file was corrected on the maintainer's end to the registry's 10 default-on and 4 add-ons (payment links and second pipeline are add-ons). The registry remains the source of truth. Record the resolution in DECISIONS.md; do not change the registry defaults to match the file. The planning file is not in this repo, so the build records the resolution by citation, not by verification.
- Built-in roles never widen. A custom role is a named subset of one built-in role's capabilities. It can never grant a capability its base role does not have, and it can never be `praxis_admin`.

## 6. Work packages — specific instructions

### Target 1 — CRM-side signup contract and niche catalogue (no new public route in this repo; admin path untouched)

Files: new lib/niches.ts; new nullable niche_id column on tenants (see §8); lib/db/onboarding.ts (createTenantWithOnboarding, read and reuse as-is); lib/modules.ts (read-only use of the registry); app/(admin)/admin/clients/new/actions.ts (read-only reference — do not modify createClient). No new public page and no new server action in this repo. The signup page and its server action live in the separate onboarding repo and are not built here.

Steps:

1. Add the niche_id column (nullable text, §8) to tenants. Accept the niche id as an optional argument on the existing creation contract (`createTenantWithOnboarding`); when it is supplied, store it; when it is absent, store NULL and behave exactly as today.
2. Add lib/niches.ts as a static catalogue: niche id, label, and the template module-id list for that niche (§7). Every id in every list must already exist in lib/modules.ts; the build fails if any list contains an unknown id. A single exported `isNicheId()` guard and a `nicheLabel()` reader serve the creation validation and the Roles/settings reads, so no caller duplicates the list.
3. The creation function does not call setTenantModulesEnabled() directly; module enablement happens at approval through the existing enablePlanModules call (Target 2). The tenant is created with status: "onboarding" exactly as today.
4. Document the signup contract in DECISIONS.md and in a short comment block at the top of lib/niches.ts: the exact fields the signup flow sends (business name, slug, owner email, niche, description, logo), the slug validation already used by the admin path, and the "slug taken" error copy. The template preview (niche label, module names, statement that extra modules can be added later) is rendered by the signup page in the separate onboarding repo, not here; this spec only defines the data it reads (the catalogue in lib/niches.ts and the module names from the registry). Do not write new marketing copy.
5. Do not add trial or subscription logic in this target. That is Target 3.

QA: create a tenant through the existing admin path with a niche id supplied, and confirm (a) the admin Clients list shows it identically to an admin-created tenant, (b) no existing tenant's modules changed, (c) a taken slug is rejected, (d) the tenant status is onboarding, (e) an unknown niche id is refused by the creation validation. Then create one tenant without a niche id and confirm it behaves exactly as today. The public signup page itself is verified in the onboarding repo, not here.

### Target 2 — Template and plan module resolution (registry and seed, new tenants only)

Files: lib/modules.ts (planModuleIds()); lib/db/tenant-plan.ts (enablePlanModules, changeTenantPlan); lib/niches.ts (new, from Target 1); components/admin/clients/admin-actions/BillingGroup.tsx (one prop); the admin client detail page that renders BillingGroup (one prop); supabase/migrations/20261127000000_initial_schema.sql (seed_tenant_defaults() — do not edit this migration in place); one new additive migration only if a seed change is needed, and only for tenants created after it.

Steps:

1. Add the per-niche template sets as additive registry data in lib/niches.ts: `nicheTemplates: Record<NicheId, ModuleId[]>`, where each list is a subset of the 10 registry default-on module ids, always includes core_crm, and never includes an add-on id (payment_link, extra_workflow_pack, extra_channel, extra_pipeline). Use the §7 table exactly; do not add or remove an id from any list.
2. Change `planModuleIds(nicheId?: string | null)` to be the single resolver:
   - called with no argument, null, or an unknown id: exactly today's set (10 on / 4 off);
   - called with a known niche id: the always-on set plus that niche's template ids, which is the §7 list.

   An unknown id returns today's set because Target 1 refuses an unknown niche at creation, so the branch is unreachable from stored data; the function must not throw in a client component. Add a test that asserts the no-argument result is exactly today's set.
3. Do not invent per-plan defaults. Both plans keep the registry default until the product owner decides. The code's own comment records that the specs never list a per-plan default; keep that comment and add the date of this spec.
4. `enablePlanModules` reads the tenant's `niche_id` itself and passes it to `planModuleIds`, so its signature and `approveTenant`'s call order are unchanged. This is the one read it does not do today; it is a single-column select scoped by tenant id.
5. `changeTenantPlan` selects `plan, niche_id` in its existing tenant read and passes the niche to `planModuleIds` for both the previous-plan set and the target set, so a plan change re-applies the tenant's own template instead of the full default set. Without this step a niche tenant that later changes plan silently gains the modules its template excluded.
6. `BillingGroup` takes the tenant's `nicheId` as a prop and calls `planModuleIds(nicheId)` for its "modules that turn on / turn off" preview, so the preview matches what the action will do. The admin page that renders it passes the value from the tenant row it already loaded.
7. The seed_tenant_defaults() trigger keeps inserting 10-on / 4-off for tenants created without a niche. Niche tenants get their template through enablePlanModules at approval, which already runs before the status flip. Do not reorder approveTenant().
8. Never write a migration that updates existing tenant_modules rows.
9. `lib/db/tenant-duplicate.ts` keeps creating a copy with no niche, so the copy gets today's default set. Copying a niche is not in this spec; record it as intentionally untouched.

QA: create one tenant per niche in §7 and one tenant without a niche; diff each new tenant's tenant_modules against the expected template; confirm all pre-existing tenants' module rows are unchanged; change the plan on one niche tenant and confirm its module set is still exactly its template, and that the billing preview lists no module change; run the typecheck and test suite.

### Target 3 — Billing and trial foundation (additive columns and new code; manual invoicing untouched)

Dependency decision: this target installs the official `stripe` package as a production dependency, with `npm install --save-exact stripe`. The exact version installed is recorded in package.json, the build report, and DECISIONS.md. It is imported only in server-only files (`lib/billing/stripe.ts` and the webhook route) and never in a client component. No other dependency may be added. If the product owner declines the dependency, this target is blocked and recorded as blocked; do not hand-roll webhook signature verification, because that is security-sensitive reimplementation, not a refactor.

Files: one new additive migration on tenants; new lib/billing/stripe.ts and app/api/webhooks/stripe/route.ts; the existing platform-key save in `app/(admin)/admin/system/actions.ts` and its form (two fields, only if the form does not already carry them); lib/db/invoices.ts, sendBillingPortalLinkAction, markInvoicePaidAction (do not modify).

Steps:

1. Add three nullable columns to tenants: trial_ends_at timestamptz null, subscription_status text null, stripe_customer_id text null. No defaults. Existing tenants get NULLs, which the code treats as the legacy manual-billing path. No existing tenant's billing behaviour changes.
2. Set trial_ends_at only for tenants created through the public signup flow (Target 1 contract), to created_at + interval '7 days'. Admin-created tenants get NULL unless the product owner later decides otherwise. The 7-day trial is the decided trial length; the subscription price is not decided and is not set anywhere in this target.
3. Store the two Stripe secrets through the existing encrypted platform-secret path, under the names `stripe_secret_key` and `stripe_webhook_secret`, saved the same way `resend_api_key` already is and read with `resolveSecretSetting`. No secret in code, `.env`, chat, or the client. If the existing System form has no field for them, add the two fields to that form; do not create a second settings page or a second secret store.
4. Add the checkout-session creator and the webhook receiver as new files. The webhook reads the raw request body (`request.text()`) and verifies the signature with `stripe.webhooks.constructEvent` and the stored webhook secret. On a verified event it writes only the three new columns plus invoice rows through the existing lib/db/invoices.ts writers. If Stripe is not configured, checkout creation returns a clear error (`CRM_CONFIG_MISSING` naming the missing key) and the tenant stays on the manual path; it must not throw an unhandled error and must not change any module state.
5. Add a trial-expiry guard as a read-only check in the client layout: when trial_ends_at is set and past, show a non-blocking banner linking to billing. Do not lock the tenant out, do not change any route, and do not touch module enablement. Lockout behaviour is a product decision that is still open; the banner is the whole of this step.
6. payment_link stays a copy-only registry entry with routes: [] until it is priced and built. Do not invent a price field or a checkout link for it here.

QA: run the migration against a copy of the dev data and confirm zero existing rows change; complete one test checkout in the Stripe test mode and confirm only the three new columns and one invoice row change; confirm an unconfigured-Stripe checkout attempt returns the clear error and changes nothing; confirm a request with a bad signature is refused and writes nothing.

### Target 4 — Dashboard module gating and per-section degradation (display correction only)

Files: lib/db/dashboard.ts (needsAttention, leadsBySource, bookingsToday, the fail-fast block); app/(client)/dashboard/page.tsx (checklist line and section error states).

Steps:

1. Gate needsAttention on the tenant's enabledModuleIds, exactly as repliesWaiting and bookingsToday already are. Reuse the same enabledModuleIds value already loaded in that function. No new query shape, only an added filter.
2. Gate leadsBySource the same way: skip the 6 count queries when reporting is off. The section already renders gated; stop running the queries.
3. Add `is_test = false` to the bookingsToday count, so test bookings stop inflating it. Copy the predicate already used by the capacity counts in lib/db/booking.ts.
4. Replace the fail-fast block with per-section degradation: each section returns its own { data, error } and the page renders the sections that loaded plus an inline "couldn't load" state for the failed one. No section's shape changes and no route changes. Keep one snapshot type; do not add a second dashboard reader.
5. Fix the checklist line: change `done: Boolean(tenant.booking_link)` to check the actual Google Calendar connection, using `getConnectionTokens(…, "google")`, the same call the calendar page already makes. One predicate, same line, same component.
6. Do not add a job_done writer in this target. Appointment completion setting job_done is a separate behaviour decision and belongs in its own fix spec, not inside this refactor.

QA: with a tenant that has reporting off, confirm "Leads by source" runs zero count queries and "Needs attention" excludes reply- and nurture-gated items; fail one section's query and confirm the rest still render; confirm bookingsToday excludes a test booking; confirm the checklist line reflects a connected and an unconnected Google Calendar.

### Target 5 — Booking confirmation completion (additive fields and additive UI)

Files: components/booking/BookingForm.tsx; app/booking/[slug]/page.tsx; app/booking/[slug]/actions.ts (createBookingAction); lib/db/booking.ts (createPublicBooking); lib/booking-settings.ts (parseMeetingMethods, read-only); components/client/AppointmentRow.tsx (reference only — it already shows meeting_method.label).

Steps:

1. In the drawer, under the "How you'll meet" radio choice, render the chosen method's details from the already-stored booking_meeting_methods: a Meet or Zoom link as a link, an in-person address as text, and for phone the text "We'll call you at the number you give". Display-only; no new data is collected or stored in this step.
2. On the confirmation screen, render the full summary: business name, date, time, duration, and meeting method with its details, plus the "What happens next" copy taken from the existing reminder workflow. Keep the existing "You are booked" line as the heading. Do not invent a promise about a link, a call, or a time that the stored data does not support.
3. Extend `createBookingAction`'s return from `{ error, when }` to `{ error, when, meetingMethod?, ics? }`. Additive optional fields only; existing callers reading error and when are unaffected. `meetingMethod` is the `MeetingMethod` the booking stored. `ics` is the calendar text for that one appointment (`text/calendar`, one VEVENT with the business name, start, end and duration), built server-side from the appointment the action just wrote. There is no `manageUrl`: the `manage_token` column exists, but no application code reads or writes it, so a manage link would need new token plumbing, and this target does not add it. Record that as a follow-up in DECISIONS.md.
4. Add the optional notes field (max 500 characters, plain text) to the booking form and store it in a new nullable column on appointments, added by an additive migration. Enforce the limit in the Zod schema and in the form; never alter an existing appointment row.
5. Add the module pre-check inside createPublicBooking by calling the same gate the caller already uses (getPublicBookingTenant-style check). Return the existing error shape. This changes no current flow, because both existing call sites are already gated; it only protects future callers.
6. Rate-limit queueStatusAction with the existing createRateLimiter at the same 30/min used by monthDaysAction. Additive guard only; the client keeps polling every 4 seconds.

QA: book on the test tenant with maxPerHour 1 and confirm the Meet/Zoom link or address is visible in the drawer and on the confirmation; confirm createBookingAction still returns error and when for existing callers, and that ics parses as one VEVENT; confirm a 501-character note is rejected and a 500-character note is stored; confirm the queue-status rate limit triggers above 30/min and does not break a normal 4-second poll.

### Target 6 — Per-tenant custom roles foundation (second axis on membership; built-ins untouched)

The `Role` union stays exactly `client_admin | client_user | praxis_admin`. A custom role is not a fourth role: it is a tenant-owned named set of capabilities derived from one built-in client role, held in a separate `custom_role_id` on the member's row. That is what keeps the closed union, the `role` column check, the `setTenantUserRole` validator, and the exactly-one-owner rule untouched, while making the feature assignable and testable.

Files: one new additive migration (tables tenant_roles and role_permissions, plus `tenant_members.custom_role_id`); lib/auth/roles.ts (additive resolution; `can` keeps its behaviour); new lib/db/roles.ts (reads and the assignment writer); lib/auth/session.ts (resolve the member's capabilities once per request); lib/db/membership.ts (read `custom_role_id` for the active membership); every client `can()` call site (pass the resolved set); one new page at `app/(client)/settings/team/roles/page.tsx` with its actions and a link from Settings; tests.

Data model:

- `tenant_roles`: `id uuid primary key default gen_random_uuid()`, `tenant_id uuid not null references tenants(id) on delete cascade`, `name text not null`, `base_role text not null check (base_role in ('client_admin','client_user'))`, `created_at timestamptz not null default now()`, `unique (tenant_id, name)`. Rows start empty.
- `role_permissions`: `tenant_id uuid not null references tenants(id) on delete cascade`, `role_id uuid not null references tenant_roles(id) on delete cascade`, `capability text not null check (capability in ('contacts.write','messages.send','settings.write','modules.manage','data.export','admin.access','tenant.impersonate'))`, `primary key (role_id, capability)`. Rows start empty. The capability list is the `Capability` union; the check and the union must change together.
- `tenant_members.custom_role_id uuid null references tenant_roles(id) on delete restrict`. Nullable, no default, so every existing member keeps today's behaviour. `on delete restrict` because falling back to the base role would silently widen a narrowed member; a role in use cannot be deleted.
- RLS mirrors `tenant_members`: a member may read the rows of a tenant they belong to; a `client_admin` of that tenant may insert, update and delete; `praxis_admin` may do all; `service_role` may do all. Policies use the existing `app_current_tenant_id()` / `app_current_role()` helpers, with `tenant_id` compared to the member's tenant, so no policy is widened. Grant select, insert, update, delete to authenticated and service_role on both tables.

Code:

1. `lib/auth/roles.ts` keeps `CAPABILITIES` and `can(role, capability)` as they are, so existing callers and the existing test observe identical results. Add `permissionsFor(role: Role, custom: readonly Capability[] | null | undefined): readonly Capability[]`, which returns `CAPABILITIES[role]` when `custom` is null or undefined, and otherwise the custom entries filtered to the role's own capabilities. A custom role can therefore only narrow. Add no second capability check: `can` gains one optional third argument, `can(role, capability, granted?)`, returning `(granted ?? CAPABILITIES[role]).includes(capability)`.
2. `lib/db/roles.ts` is the only reader of the two tables: `listTenantRoles(client, tenantId)` returns each role with its capabilities; `readMemberPermissions(client, tenantId, userId, role)` returns `permissionsFor(role, custom)` after reading `tenant_members.custom_role_id` and that role's `role_permissions`. A failed read returns the built-in capabilities for the role and logs the failure; it never fails the request and never widens.
3. `getClientSession` resolves the active member's capabilities once per request and exposes them as `permissions: readonly Capability[]`, alongside the existing `role`. React `cache()` keeps it to one read per request, matching the existing session rule.
4. `lib/db/roles.ts` also owns the writers, each Owner-or-praxis_admin gated, tenant-scoped, Zod validated, audited, and run through the service-role client only where the existing client write path cannot reach:
   - `createTenantRole`: validates the name (trimmed, 1 to 40 characters, unique per tenant) and the base role, refuses an unknown or non-client base role, inserts the role and its capabilities in one request, and refuses an empty capability set. Capabilities outside the base role's ceiling are refused, not silently filtered, so the form gets a field error.
   - `setMemberCustomRole`: validates `customRoleId` as a uuid or null, confirms the role is in the caller's tenant, confirms `tenant_roles.base_role` equals the member's `tenant_members.role`, keeps the required `client_admin` membership rule untouched, and updates only `custom_role_id`. It never writes `role`, so exactly-one-owner is untouched and `setTenantUserRole` is not modified.
   - `deleteTenantRole`: fails with a clear error while any member holds it (`on delete restrict` is the backstop), so a role can only be deleted once unassigned.
5. Every client `can()` call site passes the resolved set as the third argument. The known call sites are `lib/theme/actions.ts`, `app/(client)/settings/page.tsx` (two), `app/(client)/settings/actions.ts`, `app/(client)/pipeline/actions.ts`, `app/(client)/layout.tsx`, `app/(client)/contacts/actions.ts`, `app/(client)/booking/page.tsx`, and `app/(client)/booking/actions.ts`. Each already has the session at hand. No call site changes its first two arguments. A member with no custom role must get the identical result as today, and the gate proves it.
6. The page at `app/(client)/settings/team/roles/page.tsx` is added under Settings and linked from the Settings page. It lists the three built-in roles as read-only rows that always exist and cannot be edited; lists the tenant's custom roles with their base role and capability list; lets an Owner create a custom role by choosing a base role and a subset of that role's capabilities; and lists the tenant's members with the built-in role shown read-only plus a custom-role selector. Staff see the page read-only or do not see the link; the server gate is `can(role, "settings.write", permissions)`, matching every other Settings writer. Every mutation uses the toast system and revalidates the page. The page adds no column, route, or field outside this target.
7. The exactly-one-client_admin rule stays exactly as it is (approval-time assertOwnerAvailable). Do not add a database constraint here; that belongs to its own fix spec.
8. Copy is missing from every spec in this repo. The page title, descriptions, field labels, empty states, refusals and toasts are proposed strings listed under Copy flags in the build report, marked pending riv, and built as listed. Do not invent capability descriptions that imply behaviour the capability does not gate; label a capability by the action it protects (for example, "Edit contacts", "Send messages", "Change settings", "Export data").

QA: on a tenant with no custom roles, confirm every can() result is identical before and after for Owner and Staff (the existing roles test must stay green, plus a new assertion that `can(role, capability, permissionsFor(role, null))` equals `can(role, capability)`); create one custom role on tenant A with base Staff and only `contacts.write`, assign it to a Staff member, and confirm that member can write contacts but cannot send messages or change settings, while another Staff member in tenant A and every member of tenant B are unchanged; confirm a Staff member cannot be assigned a role whose base is client_admin, and a role from another tenant cannot be assigned; confirm an assigned role cannot be deleted, and an unassigned one can.

### Target 7 — Additive migration and backfill pack (grants and empty-only fills; no rewrites)

Files: one new additive migration; lib/db/booking-link-backfill.ts (existing helper — wire up a caller, do not rewrite it); lib/db/tenant-audit.ts (read-only reference); app/(admin)/admin/system/actions.ts and page (the button).

Steps:

1. Add `grant select on audit_log to service_role`. Additive grant only. `20261129000400_audit_append_only.sql` revoked all privileges on the table from every application role, so at HEAD the service-role read fails with 42501; this grant restores reads without touching any policy. Append-only intent is preserved because only SELECT is granted.
2. Add an admin-only server action that calls the existing `backfillBookingLinks()` helper (fills empty booking_link values only, repeats the empty check on the write, idempotent). Expose it as a button on the System page, not as an automatic migration. The build report must state how many rows were filled; it must be only tenants with an empty link.
3. Do not include any secret re-encryption in this migration. Legacy plaintext secrets are handled by the non-breaking read-path in §9, not by a bulk rewrite.
4. `scripts/backfill-booking-links.ts` already exists at HEAD and already calls the helper. Record that the existence check resolves to "exists", so D-187 needs no correction. The CLI script is not the admin surface; the button is.
5. No migration in this spec updates, deletes, or rewrites an existing row.

QA: run the backfill action twice; the second run changes nothing. Confirm the grant by reading one audit row through listTenantAuditLog on the test tenant set.

## 7. Niche template table (Target 2 — use exactly)

Each list is a subset of the 10 registry default-on module ids. core_crm is always included. Add-on ids never appear here. The lists are taken from the planning file's Part B core defaults, translated to registry ids, with the two add-on ids (payment_link, extra_pipeline) removed pending the product owner's decision on the default limit.

| Niche | Template module ids |
| --- | --- |
| Trades: plumbing, HVAC, electrical | core_crm, missed_call, booking_page, appointment, nurture, no_show, review_request, reporting |
| Cleaning: residential and commercial | core_crm, booking_page, appointment, nurture, review_request, stale_lead |
| Dental | core_crm, booking_page, appointment, no_show, review_request, missed_call |
| Gyms and fitness | core_crm, missed_call, nurture, stale_lead, review_request, reporting |
| Salons, barbers and beauty | core_crm, booking_page, appointment, no_show, review_request, missed_call |
| Law firms | core_crm, nurture, appointment, review_request, reporting |
| Real estate | core_crm, nurture, missed_call, appointment, review_request |
| Restaurants, cafes and food | core_crm, booking_page, appointment, no_show, review_request, missed_call |
| Freelancers and virtual assistants | core_crm, nurture, appointment, review_request, reporting |
| Clinics and medical practices | core_crm, booking_page, appointment, no_show, review_request, missed_call, nurture |
| Childcare and tutoring | core_crm, booking_page, appointment, nurture, review_request |
| Insurance | core_crm, nurture, stale_lead, appointment, review_request |
| Pet grooming | core_crm, booking_page, appointment, no_show, review_request, missed_call |

A niche the client picks that has no row here is rejected with the existing validation error; the agent must not invent a template list for it.

## 8. Data and migrations (additive only)

New nullable columns: tenants.niche_id text null; tenants.trial_ends_at timestamptz null; tenants.subscription_status text null; tenants.stripe_customer_id text null; appointments.notes text null (max 500 enforced in the form, in the Zod schema and in the server action, not only in the UI); tenant_members.custom_role_id uuid null references tenant_roles(id) on delete restrict.

New tables: tenant_roles and role_permissions, both tenant-scoped, both starting empty, both with RLS mirroring tenant_members.

New grant: grant select on audit_log to service_role.

No migration in this spec updates, deletes, or rewrites an existing row. No migration edits an existing migration file in place. Every migration is a new file with a timestamped name, and the build report lists each migration file and states that it was applied to dev and verified by a read-back.

## 9. Out of scope (explicit — do not build these here)

| Item | Why it is out of scope | Non-breaking alternative already in this spec |
| --- | --- | --- |
| Splitting the FOR ALL policies into per-operation policies | Changes what a client session can do at the SQL level; needs its own security spec and live test3 verification. | Keep FOR ALL in this refactor. |
| Unique partial index for exactly-one-client_admin | A constraint fails the migration if existing data violates it and changes write behaviour. | Keep approval-time assertOwnerAvailable. Add a read-only admin report listing tenants with zero or 2+ owners only if the product owner asks for it in a separate spec. |
| Renaming the trigger moduleId: "appointment" to "booking_page" | Renaming breaks existing n8n workflows keyed on the current triple. | Keep the existing triple exactly. The agent may add a booking_page enablement precondition inside triggerBookingCreated only as a separate, explicitly approved step; it is not part of this refactor. |
| Stopping test bookings from writing real rows | Changes what the database holds for a flow the banner already describes. | Keep writing with p_is_test. Fix the readers only (Target 4). |
| Re-encrypting legacy plaintext secrets in place | Rewrites stored credential values; a bad migration breaks mail and write-back for every tenant at once. | Lazy per-value path: on read, if decryptCredential throws the "not in the expected encrypted format" error, surface an admin banner asking the admin to re-save the key through the existing encrypted save action. Keep the old value untouched until re-saved. |
| Making approveTenant a single transaction or RPC | Reordering the invite, notice, and audit writes changes failure semantics for a live onboarding path. | Keep the sequential order, modules-before-flip included. |
| Adding assertOnboardingOpen to requestOnboardingChanges / resetTenantOnboarding, and an expires_at check to activeInvite | Restricts operations that currently succeed; intended corrections, but behaviour changes for individual fix specs. | Leave the functions as-is in this refactor. |
| Gating the public booking page by tenant status (paused / onboarding / ready_for_review) | Changes what visitors see today. | Display-only admin warning on the Client Details page when a non-active tenant has booking_page on. The gating itself goes in its own fix spec. |
| Shared or database-backed rate limiter | New infrastructure replacing the in-process Map changes throttling behaviour across instances. | Keep the in-process burst guard; its limit is already documented in the code comment. |
| Signing outbound n8n triggers, write-back validation, tenant id in payloads | Changes the n8n contract; workflows must be updated in step. | Additive-only: add tenantId to N8nTriggerPayload as an optional field. Extra payload fields are ignored by existing workflows. |
| Gmail OAuth provider fix | A data change to a live seed row that changes which OAuth flow succeeds. | Keep the manual refresh-token paste path. Its fix goes in its own spec with a seed-migration plan. |
| Enforcing dependsOn in toggleTenantModule | Changes toggle behaviour that succeeds today. | Leave dependsOn declared-but-unenforced. Delete only routeIsDisabled, which has zero callers, as dead-code removal, and record in DECISIONS.md that dependsOn enforcement is a separate decision. |
| A manage link for the visitor's booking | `manage_token` exists in SQL but no application code reads or writes it, so a link needs new token plumbing and a new public route. | `createBookingAction` returns no `manageUrl`; the confirmation shows the booking summary and the .ics download only. Record the manage link as a follow-up. |
| Public signup page, onboarding repo, and onboarding subdomain | A separate repo with its own spec; building a signup page in this repo would duplicate it and confuse the agent. | Target 1 defines only the CRM-side contract (niche field, catalogue, template resolution) that the signup flow calls. |
| Website builder | Greenfield build, not a refactor. | Out of this refactor entirely. It needs its own spec (publish pipeline, template library, custom-domain verification) before any build. |
| Any P0/P1 audit fix not named in §6 | One spec per concern, finished and polished before the next. | File each as its own fix spec after the product owner approves. |

## 10. QA gates

Every gate is reported as pass, fail, or not run, with the command and output. One failure blocks acceptance. An unrun gate is reported as not run, never as passed.

- G-1 `npm run typecheck` and `npm run test:all` both exit 0 with no new failures. Record the file count `test:all` reports. `npm test` is not a script in this repo.
- G-2 No existing tenant's tenant_modules, status, or billing state changed. Verified by a before/after diff on the dev tenant set, included in the build report.
- G-3 `planModuleIds()` with no argument returns exactly today's set (10 on / 4 off). A test asserts this. With a niche id it returns that niche's §7 list. A plan change on a niche tenant leaves its module set unchanged, and the billing preview lists no change.
- G-4 One tenant per niche in §7 and one tenant without a niche are created on dev; each new tenant's tenant_modules matches its template exactly. An unknown niche id is refused at creation.
- G-5 Admin-created tenants behave exactly as before: the admin Clients list, the eighth Bookings tab, and the booking settings form are unchanged in a browser check on the test account set.
- G-6 The migration pack applies cleanly to a copy of the dev data; zero existing rows change; the backfill action run twice changes nothing on the second run.
- G-7 The approved Stripe dependency is installed and its exact version recorded. One test checkout completes in Stripe test mode and changes only the three new columns and one invoice row; an unconfigured-Stripe attempt returns the clear error and changes nothing; a bad signature is refused and writes nothing.
- G-8 Dashboard: with reporting off, "Leads by source" runs zero count queries; a failed section does not blank the rest; bookingsToday excludes test bookings; the checklist line reflects the real Google Calendar connection.
- G-9 Booking: the meeting details are visible in the drawer and on the confirmation for a test booking; the notes field accepts 500 characters and rejects 501; `createBookingAction` still returns error and when for existing callers and returns `ics` parsing as one VEVENT; no `manageUrl` is returned; the queue-status rate limit triggers above 30/min and does not break a normal 4-second poll.
- G-10 Roles: on a tenant with no custom roles, every can() result is identical before and after for Owner and Staff, and `can(role, capability)` equals `can(role, capability, permissionsFor(role, null))`; a custom role can only narrow its base role; one custom role affects only the member it is assigned to and only its own tenant; a base-role mismatch and a cross-tenant role are refused; an assigned role cannot be deleted.
- G-11 No new module id, price field, price value, or per-plan list appears anywhere in the diff, and no dependency other than the approved `stripe` package is added. The agent states this explicitly in the build report.
- G-12 DECISIONS.md is updated with one entry per work package, the §5 rule-7 resolution is recorded by citation, and the scripts/backfill-booking-links.ts existence check is recorded (it exists). AGENTS.md and rules.md are updated only if a rule in them changed; otherwise the report states they were read and left unchanged. Revision 2's five changes are recorded as their own entries.

## 11. Build report (required before the work is called done)

The coding agent's build report must list, in order: the HEAD it started from; the installed Stripe version and the exact command used; each migration file and its read-back verification; each gate in §10 with pass, fail, or not run and the command output; the before/after diff proving G-2; the count of rows filled by the backfill action; the custom-role capability results proving G-10; every file intentionally left untouched and why (including tenant-duplicate.ts, setTenantUserRole, the built-in CAPABILITIES, and any existing route); every open question, including any step blocked for want of a price, a per-plan list, or the Stripe approval; and the new DECISIONS.md entry ids. A spec existing does not count as working; a gate passing does.

## Appendix A — Unresolved decisions (product owner's call; do not decide them in code)

- Q1 Which niche or niches go first. Trades (plumbing, HVAC, electrical) was proposed, not locked. This spec builds the catalogue for all 13 niches in §7 so any first niche can be chosen, but it does not choose one.
- Q2 The default module limit: the current 10 defaults, or a smaller included set. This spec keeps the registry default and removes the two add-on ids from the template lists.
- Q3 Whether the setup fee disappears entirely or stays as an optional paid assisted setup.
- Q4 What an extra module costs, and whether it is a one-off or a monthly add-on.
- Q5 The support boundary when a client gets stuck in self-serve.
- Q6 What keeps the offer defensible once the done-for-you setup is gone. The 3 December revalidation found the defensible offer was the done-for-you service plus a monthly recovered-revenue report, not a template alone. This spec does not decide Q6.
- Q7 Whether the discovery call stays anywhere in the client journey, or Start is fully self-serve with the call only on request.
- Q8 Pilot shape: how many businesses test the template flow first, and what counts as a pass.

## Appendix B — Audit summary the agent works from (HEAD fcd8e64)

Fixed since 30 November (verified): login rate limiting including the follow-up hardening; telephony webhook signature including replay protection; the open-redirect and reset-page gaps; the double-book race in substance; approval enabling plan modules; the send-before-guard ordering; the admin Bookings tab; the Problem / Fix / Why schema from D-099 onward.

Still open and most urgent: password-reset rate limiting (the only P0 left); legacy plaintext secrets; the in-process rate limiter; the service-role audit SELECT gap; the FOR ALL soft-delete policies; exactly-one-owner enforcement; the dashboard fail-fast block and ungated queries; the Gmail OAuth provider mismatch; the onboarding ordering seams.

Booking is closest to done: queue, capacity RPC, month view, booking link, and client settings match their specs; the remaining gaps are the display and confirmation gaps in Target 5 plus the carried items in §9.

Self-serve has zero code behind it at HEAD: no niche concept, no public signup, no trial or billing, no website builder, no niche modules, no custom roles. This spec is the restructure that lands the pivot without breaking anything that exists today.

Master-file alignment resolved 7 Dec 2026: the master file was aligned with the decision brief at the product owner's request the same evening the audit landed. The brief's original line that no master file had been changed on the strength of it is superseded; the alignment is recorded in the master file §9. No code was changed.
