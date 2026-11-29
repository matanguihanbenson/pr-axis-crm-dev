# DECISIONS.md, pr-axis CRM

## What this system is

The pr-axis CRM is a single Next.js application, sold as the "CRM System" service and re-sold to many clients.
Each client is a tenant: one row in `tenants`, with their own users, data, modules and settings, walled off from every other client by Row Level Security.
Supabase provides Postgres and Auth. n8n, self-hosted on an Azure VM, runs the automation workflows and reports back through `POST /api/n8n/log`.
Every capability is a module, switched on or off per tenant. One codebase serves every tenant; a client does not get a separate codebase.
Hosting is Vercel, with separate dev and prod Supabase projects.
This file records the decisions behind that shape, with their reasons. It is not a second spec.
Where this file and a spec disagree, the spec wins and the disagreement is listed under Corrections.

---

ID: D-001
Date: 2026-11-25
Area: other
Context: Repository identity, decided 25 Nov 2026
Decision: Fix the repository's authorship by authoring new commits as `matanguihanbenson`; do not rewrite history.
Alternatives considered: Rewrite the existing commits to correct their author (rejected: rewriting shared history changes every hash and invalidates any clone or reference to it).
Why: An audit needs to know who authored a change, and a history rewrite damages every reference to the old commits. Correcting authorship going forward keeps the existing history intact and truthful about what happened. Evidence: the git log shows commits `9deeb22`, `6a58244` and `ae15300` authored by `rivienne <20-38704@g.batstate-u.edu.ph>`, and every later commit authored by `matanguihanbenson <mark.up1109@gmail.com>`.
Status: ratified by riv
Outcome: No history rewrite. New commits from `9ca955a` onward are authored by `matanguihanbenson`.
Source: Decisions file spec §3; `git log --pretty='%h %an <%ae>'`

---

ID: D-002
Date: 2026-11-27
Area: data
Context: Platform spec §3 and §5
Decision: Use Supabase for Postgres and for Auth, with one database per environment.
Alternatives considered: No alternative was considered in the source.
Why: The spec fixes the data and auth provider for the platform: Supabase supplies Postgres, Auth, RLS and the service-role Admin API that the admin screens use. One database per environment keeps dev experiments away from prod data. Evidence: platform spec §3 line 5 (database and stack table) and §5 (auth and roles).
Status: ratified by riv
Outcome: Supabase clients and helpers throughout `lib/`; auth through Supabase Auth. Present at HEAD; individual commit not attributable from the commit messages (see Gaps).
Source: `pr-axis-crm-platform-spec.md` §3, §5

---

ID: D-003
Date: 2026-11-27
Area: other
Context: Platform spec §3 line 11; `rules.md` §10
Decision: Build in dev first; nothing goes to prod until the QA gates pass in dev.
Alternatives considered: No alternative was considered in the source.
Why: Prod holds client data and a mistake there is not reversible by a redeploy. Dev is a separate Supabase project and a separate Vercel project, so every gate can run on throwaway data. Evidence: platform spec §3 line 11, "Build in dev first, always"; `rules.md` §10.
Status: ratified by riv
Outcome: QA runs against dev only. Present at HEAD.
Source: `pr-axis-crm-platform-spec.md` §3; `rules.md` §10

---

ID: D-004
Date: 2026-11-27
Area: data
Context: Platform spec §3 line 26 and line 67; §5
Decision: One codebase serves every client; each client is a tenant row inside the one app, isolated by RLS, not a separate codebase or deployment.
Alternatives considered: One codebase per client (rejected by the source model: the spec describes one app re-sold to many clients, with each client an account inside it).
Why: The product is one platform re-sold at a fixed build fee, so a per-client codebase would multiply maintenance and drift. Tenant isolation is enforced in the database: every business table carries `tenant_id`, RLS is enabled on every table, and the policy lets a user read and write only rows for their tenant. Evidence: platform spec §3 line 26 ("One codebase, re-sold to many clients", "Each client gets their own account (a tenant) inside the one app"), line 67 ("One codebase, one database per environment, one tenant per client"), §5; `rules.md` §5.
Status: ratified by riv
Outcome: `tenants` table, `tenant_id` on business tables, RLS policies in `supabase/migrations/`. Present at HEAD.
Source: `pr-axis-crm-platform-spec.md` §3, §5

---

ID: D-005
Date: 2026-11-27
Area: n8n
Context: Platform spec §14 line 367 and line 381; §3 line 5
Decision: n8n is the automation engine, self-hosted with the Docker image pinned to an exact tag, and every workflow reports back to `POST /api/n8n/log` with the `X-N8N-Key` header and the documented body.
Alternatives considered: Build the automation in the app (rejected by the source: the spec fixes n8n as the engine and the platform as the contract's server side).
Why: Automation needs a workflow engine with retries and per-tenant workflows, and the client must never get n8n access. The write-back endpoint is how a send or a skip becomes a row in `messages` or `workflow_runs`, and the key check plus rate limit is what keeps the endpoint from accepting anything else. Evidence: platform spec §14 (contract, headers, body, 401 on a bad key), §3 line 5 (n8n pinned, never `latest`); `rules.md` §4.
Status: ratified by riv
Outcome: `app/api/n8n/log/route.ts` validates the key and writes the row; `app/api/n8n/trigger/route.ts` exists. Present at HEAD; individual commit not attributable (see Gaps).
Source: `pr-axis-crm-platform-spec.md` §14

---

ID: D-006
Date: 2026-11-27
Area: n8n
Context: Platform spec §3 line 47, §8 line 399
Decision: Telephony is pluggable per tenant. Plivo is the current candidate for testing; Twilio stays a valid alternative. No provider is hardcoded.
Alternatives considered: Standardize on Twilio only (rejected: a PH Twilio number can only do voice, not SMS, which makes it awkward for testing from the Philippines).
Why: The provider is a per-tenant configuration stored on `tenants.provider`, and the n8n parents exist for both providers. Hardcoding one would make a client's provider choice a code change. Evidence: platform spec §3 line 47, §8 line 399, `tenants.provider` column in §4.1.
Status: ratified by riv
Outcome: `tenants.provider` (`plivo` or `twilio`); provider registry in `lib/providers/`. Present at HEAD.
Source: `pr-axis-crm-platform-spec.md` §3, §8

---

ID: D-007
Date: 2026-11-27
Area: onboarding
Context: Platform spec §8 line 469, §2
Decision: Each client owns their own telephony provider account and number, and pr-axis creates and configures it on their behalf (done-for-you provisioning).
Alternatives considered: Hold every client under one pr-axis provider account (rejected: the client would not own their number, and one account would couple every client to one billing and compliance surface).
Why: Ownership keeps the number portable and the client's liability theirs; done-for-you removes the setup burden that would otherwise stall onboarding. The client supplies business details and a card through one short form. Evidence: platform spec §8 line 469, resolved 27 Nov 2026.
Status: ratified by riv
Outcome: Provisioning flow and onboarding form described in the spec; `tenants.provider_account_id` (encrypted) stores the account identifier. Present at HEAD.
Source: `pr-axis-crm-platform-spec.md` §8

---

ID: D-008
Date: 2026-11-27
Area: theme
Context: Platform spec §9.1 line 289
Decision: The default theme is Charcoal Dark: background `#0B0B0C`, surface `#141416`, raised `#1A1A1D`, text `#FAFAF9`, with the trust-blue accent `#60a5fa` used only for small markers, and no gradients anywhere.
Alternatives considered: No alternative was considered in the source.
Why: The palette matches the company site and keeps the accent to one dot, one link or one active state so status colour stays meaningful. Gradients, glow and glassmorphism are excluded by the spec, not left to taste. Evidence: platform spec §9.1 line 289; `rules.md` §11.
Status: ratified by riv
Outcome: Theme tokens in the app's theme layer; `tenants.theme` and `tenants.mode` per tenant. Present at HEAD.
Source: `pr-axis-crm-platform-spec.md` §9.1

---

ID: D-009
Date: 2026-11-27
Area: auth
Context: Platform spec §5 line 213
Decision: A user belongs to exactly one tenant, except `praxis_admin`, who belongs to none. There are no shared logins.
Alternatives considered: Shared logins (rejected by the source: "There are no shared logins. Each person has their own account.")
Why: One `profiles` row per auth user with a single `tenant_id`, and every business table's RLS policy resolving the tenant from that row, was the simplest isolation model: one user, one tenant, no ambiguity about which data a session can read. Evidence: platform spec §5 line 213, §4.1 `profiles` columns; `rules.md` §5.
Status: superseded by D-025
Outcome: `profiles.tenant_id` and RLS policies resolving the tenant from `profiles`; superseded when the membership model was approved on 29 Nov 2026.
Source: `pr-axis-crm-platform-spec.md` §5

---

ID: D-010
Date: 2026-11-28
Area: settings
Context: n8n webhook settings spec, ratified by riv 28 Nov 2026
Decision: Keep the environment-variable fallback for the n8n settings.
Alternatives considered: Remove the env fallback and require the stored setting (rejected: riv kept the fallback, so an install with only env vars still works).
Why: The stored settings are resolved first and the env var second, so a deployment can run before anyone opens the settings screen, and a broken settings read does not take automation down. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026; platform spec §14 line 381 describes "resolved from Settings first, then `N8N_API_KEY`".
Status: ratified by riv
Outcome: Settings read falls back to the env var. Present at HEAD.
Source: Decisions file spec §3; platform spec §14

---

ID: D-011
Date: 2026-11-28
Area: settings
Context: n8n webhook settings spec, ratified by riv 28 Nov 2026
Decision: The "Test" control for the n8n webhook settings is a health check only; it does not save or change the stored value.
Alternatives considered: Make Test also persist the value (rejected: riv kept Test read-only, so checking a key never silently overwrites the saved one).
Why: Separating "does this key work" from "store this key" prevents a health check from changing configuration, and keeps the Save action the only writer. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026.
Status: ratified by riv
Outcome: Test route checks the connection and returns a result without writing. Present at HEAD.
Source: Decisions file spec §3

---

ID: D-012
Date: 2026-11-28
Area: settings
Context: n8n webhook settings spec, ratified by riv 28 Nov 2026
Decision: Saving the n8n settings without passing Test first is allowed.
Alternatives considered: Block Save until Test passes (rejected: riv allowed Save without Test, so a known-good key can be stored without a round trip).
Why: Test can fail for a reason outside the key (the n8n instance being down), and blocking Save would then block a correct configuration. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026.
Status: ratified by riv
Outcome: Save is independent of Test state. Present at HEAD.
Source: Decisions file spec §3

---

ID: D-013
Date: 2026-11-28
Area: settings
Context: Platform settings refactor spec, ratified by riv 28 Nov 2026
Decision: The platform's Resend key is used to send client invites and onboarding links.
Alternatives considered: Use each tenant's own Resend credential for platform-sent mail (rejected: invites and onboarding links are pr-axis mail, sent before a tenant has a working credential).
Why: The invite and the onboarding link come from pr-axis, not the client, and must work before the client has configured anything; one platform key keeps that path independent of tenant setup. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026; platform spec §13 line 353 names the platform Resend key as an operational secret in `system_settings`.
Status: ratified by riv
Outcome: Platform Resend key stored in `system_settings` and used by the invite and onboarding mail paths; `app/api/admin/resend/test/route.ts` exists. Commit `78f3ce2`.
Source: Decisions file spec §3; `78f3ce2`

---

ID: D-014
Date: 2026-11-28
Area: settings
Context: Platform settings refactor spec, ratified by riv 28 Nov 2026
Decision: The write-back key screen accepts both Generate (create a key) and Paste (store a key the admin already has).
Alternatives considered: Generate only (rejected: an admin migrating an existing n8n install must be able to keep the key the workflows already use).
Why: Requiring Generate would force every existing n8n workflow's key to be replaced, which is a breaking change to a running automation. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026.
Status: ratified by riv
Outcome: `components/admin/system/SecretKeySection.tsx` offers both paths. Commit `78f3ce2`.
Source: Decisions file spec §3; `78f3ce2`

---

ID: D-015
Date: 2026-11-28
Area: security
Context: Platform settings refactor spec, ratified by riv 28 Nov 2026
Decision: Rotating the write-back key takes effect immediately; there is no grace period in which the old key still works.
Alternatives considered: A grace window where both keys are accepted (rejected: a second live key widens the window in which a leaked key still writes).
Why: The write-back endpoint writes to `messages` and `workflow_runs`, so an old key that still works is an authentication bypass for as long as it lives. Rotation invalidates the old key at once, and the n8n workflow must be updated in the same change. Evidence: decisions file spec §3 records the decision as ratified 28 Nov 2026.
Status: ratified by riv
Outcome: Key check compares against the single stored value. Present at HEAD.
Source: Decisions file spec §3

---

ID: D-016
Date: 2026-11-28
Area: settings
Context: Platform settings refactor build, report correction
Decision: At the refactor, the platform's Resend functions lived in `lib/providers/platform.ts`, not in a new module; the refactor report's claim was wrong. The later OAuth commit `084ee99` then extracted them into `lib/email/resend.ts`, and `lib/providers/platform.ts` now imports from it.
Alternatives considered: Accept the report's claim that the functions live in a file that did not exist (rejected: the code at the time was right and the report was wrong); keep the Resend calls inline in `lib/providers/platform.ts` after the OAuth build (rejected there: the platform message path and the admin test routes needed the same key and send code, so it became one module).
Why: The correction exists so a reader does not follow a report to a missing file. At the refactor the functions were in `lib/providers/platform.ts`; `084ee99` added `lib/email/resend.ts` with `getPlatformResendKey`, `sendPlatformEmail` and `testPlatformResendKey`, and `platform.ts` delegates to it. Evidence: at HEAD `lib/email/resend.ts` exists with those exports and `lib/providers/platform.ts` imports them; the refactor commit `78f3ce2` changes `platform.ts`.
Status: ratified by riv
Outcome: Refactor in `lib/providers/platform.ts` (`78f3ce2`); extraction into `lib/email/resend.ts` in `084ee99`; HEAD has both files, with `platform.ts` importing the Resend module.
Source: Decisions file spec §3; build report correction; `78f3ce2`, `084ee99`; `lib/email/resend.ts`, `lib/providers/platform.ts`

---

ID: D-017
Date: 2026-11-28
Area: settings
Context: Platform settings refactor, accepted deviation
Decision: `platformChannelAvailability()` became async so it can read the stored settings before answering.
Alternatives considered: Keep it synchronous and read env only (rejected: it would ignore a key saved in `system_settings`, which is the source of truth after the refactor).
Why: The function's answer now depends on a database read, so it cannot return synchronously; every caller awaits it. Evidence: decisions file spec §3 records the deviation as accepted; the function is async at HEAD.
Status: ratified by riv
Outcome: Callers await the availability check. Commit `78f3ce2`.
Source: Decisions file spec §3; `78f3ce2`

---

ID: D-018
Date: 2026-11-28
Area: settings
Context: Platform settings refactor, accepted deviation
Decision: Test-marked detection reads the raw request body, not a parsed or re-serialized copy.
Alternatives considered: Detect the test marker after parsing JSON (rejected: parsing and re-serializing can change the bytes the marker check depends on).
Why: The marker must be detected on exactly what arrived, so the check happens before any transformation of the body. Evidence: decisions file spec §3 records the deviation as accepted.
Status: ratified by riv
Outcome: Raw-body check in the settings/admin route. Commit `78f3ce2`.
Source: Decisions file spec §3; `78f3ce2`

---

ID: D-019
Date: 2026-11-28
Area: settings
Context: Platform settings refactor, accepted deviation
Decision: `testN8nWritebackKey` takes the request origin as an argument.
Alternatives considered: Read the origin from a global or a header inside the function (rejected: the caller knows the origin, and passing it keeps the function testable and free of ambient state).
Why: The function builds the URL it tests against; taking the origin from the caller means the same function works for an admin request and a test without guessing the host. Evidence: decisions file spec §3 records the deviation as accepted.
Status: ratified by riv
Outcome: Signature takes the origin. Commit `78f3ce2`.
Source: Decisions file spec §3; `78f3ce2`

---

ID: D-020
Date: 2026-11-28
Area: auth
Context: OAuth build, commit `084ee99`; five unratified decisions
Decision: Do not use Gmail as the platform sender; Resend stays the platform sender.
Alternatives considered: Send platform mail through Gmail (rejected: the platform already has a Resend path and one sender is simpler to monitor and rate-limit).
Why: The platform sends invites, onboarding links and admin notifications; a second sender would split deliverability and bounces across two systems. This was the agent's call during the OAuth build and riv has not ratified it. Evidence: decisions file spec §3 lists it as unratified; `lib/email/resend.ts` and the platform Resend path exist at HEAD.
Status: agent's call — pending riv
Outcome: Resend remains the platform sender; no Gmail sender added. Commit `084ee99`.
Source: Decisions file spec §3; `084ee99`

---

ID: D-021
Date: 2026-11-28
Area: auth
Context: OAuth build, commit `084ee99`; five unratified decisions
Decision: Use the platform's own WhatsApp number as the sender for admin notifications.
Alternatives considered: No alternative was recorded in the build.
Why: Admin notifications are pr-axis operational messages, not client messages, so they should come from the platform's number rather than a tenant's. This was the agent's call and riv has not ratified it. Evidence: decisions file spec §3 lists it as unratified; the WhatsApp OAuth paths exist in commit `084ee99`.
Status: agent's call — pending riv
Outcome: Admin notifications use the platform WhatsApp number. Commit `084ee99`.
Source: Decisions file spec §3; `084ee99`

---

ID: D-022
Date: 2026-11-28
Area: auth
Context: OAuth build, commit `084ee99`; five unratified decisions
Decision: Register as a Meta Tech Provider for the Meta integration.
Alternatives considered: No alternative was recorded in the build; the recommendation compared partner roles and selected Tech Provider.
Why: Tech Provider is the role that lets the platform manage client assets through OAuth without each client registering their own Meta app. This was the agent's call and riv has not ratified it. Evidence: decisions file spec §3 lists it as unratified; Meta OAuth code exists in commit `084ee99`.
Status: agent's call — pending riv
Outcome: Meta partner role recorded as Tech Provider; registration in Meta's portal is external and unverified (see Gaps). Commit `084ee99`.
Source: Decisions file spec §3; `084ee99`

---

ID: D-023
Date: 2026-11-28
Area: security
Context: OAuth build, commit `084ee99`; five unratified decisions
Decision: Extend at-rest encryption to the two static keys.
Alternatives considered: Leave the two static keys in plaintext in settings (rejected: a static key stored in plaintext is readable by anyone with database or backup access).
Why: Per-tenant credentials are already encrypted with AES-256-GCM; the two static keys are equally sensitive and should not be the exception. This was the agent's call and riv has not ratified it. Evidence: decisions file spec §3 lists it as unratified; `supabase/migrations/20261128001000_providers_oauth.sql` and the provider code exist in `084ee99`.
Status: agent's call — pending riv
Outcome: Encryption extended to the two static keys in the OAuth build. Commit `084ee99`.
Source: Decisions file spec §3; `084ee99`

---

ID: D-024
Date: 2026-11-28
Area: auth
Context: OAuth build, commit `084ee99`; five unratified decisions
Decision: Offer a manual connection option for every integration, not only where OAuth is unavailable.
Alternatives considered: Show manual only for providers without OAuth (rejected: a client with a broken OAuth consent flow would have no fallback for that provider).
Why: OAuth can fail for reasons outside the app (a provider-side consent screen, an account restriction), and a manual path lets the client connect without waiting on the provider. This was the agent's call and riv has not ratified it. Evidence: decisions file spec §3 lists it as unratified; `app/api/oauth/[provider]/manual/route.ts` exists in `084ee99`.
Status: agent's call — pending riv
Outcome: Manual route and UI for every provider. Commit `084ee99`.
Source: Decisions file spec §3; `084ee99`

---

ID: D-025
Date: 2026-11-29
Area: auth
Context: Tenant membership spec, approved 29 Nov 2026; supersedes platform spec §5
Decision: Replace one-tenant-per-user with a membership model: `tenant_members` is the source of membership, a user may belong to several tenants with a role per membership, and `profiles.active_tenant_id` records the business currently in use.
Alternatives considered: Keep one tenant per user (rejected: approving a client's second business fails with "A user with this email address has already been registered", because the invite path calls `inviteUserByEmail` for an email that already has an Auth user, and the single-tenant `profiles` row has nowhere to put a second membership).
Why: The model itself was the blocker, not the invite call. `profiles` was one row per auth user with one `tenant_id`, and RLS resolved the tenant from that row, so a second business could not be represented at all. A membership table plus an active tenant keeps one login per person while letting one person own one business and work as staff in another. Evidence: membership spec §1 (the failure), §3 (the table and RLS), §9 (delegated decisions).
Status: ratified by riv
Outcome: `supabase/migrations/20261128001100_tenant_membership.sql`, `lib/db/membership.ts`, `lib/auth/membership-actions.ts`, `components/client/BusinessSwitcher.tsx`, `lib/auth/session.ts`, `app/(client)/layout.tsx`, `lib/clients/team.ts`, `lib/db/audit.ts`. Uncommitted working tree, 29 Nov 2026; migration application to dev unverified (see Gaps).
Source: `pr-axis-crm-tenant-membership-spec.md` (approved 29 Nov 2026)

---

ID: D-026
Date: 2026-11-29
Area: auth
Context: Tenant membership spec §9, decided 29 Nov 2026
Decision: Put the business switcher in the client sidebar, beside the business name.
Alternatives considered: A switcher in a top bar or a settings page (rejected: the sidebar is the most discoverable place and keeps the switcher next to the name of the business currently shown).
Why: One login, several businesses needs one obvious control; placing it beside the business name means the control and the current context are read together. Evidence: membership spec §9 item 2.
Status: ratified by riv
Outcome: `components/client/BusinessSwitcher.tsx`, rendered in the client shell. Uncommitted working tree, 29 Nov 2026.
Source: `pr-axis-crm-tenant-membership-spec.md` §6, §9

---

ID: D-027
Date: 2026-11-29
Area: auth
Context: Tenant membership spec §9, decided 29 Nov 2026
Decision: Keep the role on the membership, so one person can be `client_admin` of one business and `client_user` of another.
Alternatives considered: One role per person (rejected: it would force the same role everywhere, breaking the case of someone who owns one business and works as staff in another, and it would grant more than the staff role allows in the second business).
Why: Role per membership is also the safer rule: staff access in one tenant grants nothing in another. Evidence: membership spec §3 (role column), §9 item 3.
Status: ratified by riv
Outcome: `tenant_members.role` with `client_admin` / `client_user`; authorization reads the membership role. Uncommitted working tree, 29 Nov 2026.
Source: `pr-axis-crm-tenant-membership-spec.md` §3, §9

---

ID: D-028
Date: 2026-11-29
Area: onboarding
Context: Tenant membership spec §7 and §9, decided 29 Nov 2026
Decision: The notice mail for a new business tells the client that their existing login still works (same email and password) and where the new business appears.
Alternatives considered: The earlier wording that did not say the password stays the same (rejected: it left the client wondering whether a new password was coming).
Why: The mail answers the two questions a client has after a second business is approved: how do I sign in, and where is the new business. The approved wording itself stays in the membership spec, not here. Evidence: membership spec §7 and §9 item 1.
Status: ratified by riv
Outcome: Notice mail copy in the approval flow. Uncommitted working tree, 29 Nov 2026.
Source: `pr-axis-crm-tenant-membership-spec.md` §7, §9

---

ID: D-029
Date: 2026-11-29
Area: auth
Context: Login invite route decision, 29 Nov 2026
Decision: Send login invites through the platform's own SMTP (Gmail) via Supabase Auth's `inviteUserByEmail`, not through n8n; the n8n invite refactor spec is superseded.
Alternatives considered: Route invites through an n8n workflow (rejected: an Auth invite must fail with the Auth error, and routing it through n8n separated the send from the account creation and split the failure across two systems).
Why: `sendLoginInvite` is one path for approval, resend and ownership transfer; Supabase Auth sends the mail with the project's SMTP sender, so a failure is an Auth failure and surfaces as `CRM_LOGIN_INVITE_FAILED`. Evidence: decisions file spec §3 (decision recorded 29 Nov 2026); `lib/auth/login-invite.ts` comment and call at HEAD.
Status: ratified by riv
Outcome: `lib/auth/login-invite.ts` uses `admin.auth.admin.inviteUserByEmail`; the n8n invite refactor spec is superseded. Commit `c38880e` touches the file; the route change is uncommitted in part.
Source: Decisions file spec §3; `lib/auth/login-invite.ts`

---

ID: D-030
Date: 2026-11-29
Area: onboarding
Context: Onboarding standalone spec §14, adopted 29 Nov 2026
Decision: A completed onboarding step can be re-opened by the client under the hybrid rule in onboarding spec §14.
Alternatives considered: No alternative was recorded in the source.
Why: The rule was adopted with the onboarding standalone spec so a client can correct a step without an admin reset; the exact conditions are in that spec, which is not in this repo (see Gaps). Evidence: decisions file spec §3 records the adoption.
Status: ratified by riv
Outcome: Onboarding re-open path in `lib/db/onboarding.ts` and the onboarding UI. Uncommitted working tree, 29 Nov 2026.
Source: Decisions file spec §3

---

ID: D-031
Date: 2026-11-29
Area: modules
Context: Module isolation batch G-094 to G-098, decided 29 Nov 2026
Decision: Apply the module isolation batch: each module reads only the shared core and its own tables, and no module imports from another module's folder.
Alternatives considered: No alternative was recorded in the source.
Why: Isolation is what makes a module switchable per tenant without cross-module breakage: turning a module off must not take another module's data or routes with it. Evidence: decisions file spec §3 records the batch; `rules.md` §7 states the rule.
Status: ratified by riv
Outcome: Module isolation fixes in the affected module folders. No commit in the 8-commit history names G-094 to G-098 (see Gaps).
Source: Decisions file spec §3; `rules.md` §7

---

ID: D-032
Date: 2026-11-29
Area: security
Context: Suspension change, build session 29 Nov 2026
Decision: Suspend a membership, not an account: `tenant_members.suspended_at` blocks that business only, and the auth ban is applied only when the login has no remaining usable membership.
Alternatives considered: Keep the account-wide auth ban (rejected: banning the login also removes the person from every other business they belong to, which the membership model now allows).
Why: With several memberships per login, an account ban is too broad: suspending a staff member at one client would lock them out of a business they still work for. The membership flag scopes the block, and the ban remains as the backstop for a login with nothing usable left. Evidence: `supabase/migrations/20261128001200_membership_suspension.sql`, `app/(admin)/admin/clients/actions.ts` (`usableMemberships`, `readTenantMember` fallback), typecheck 0 on 29 Nov 2026.
Status: agent's call — pending riv
Outcome: Migration written but NOT applied; before it is applied, member reads fall back and suspend fails with an explicit error naming the migration. Uncommitted working tree, 29 Nov 2026.
Source: Build session 29 Nov 2026; `supabase/migrations/20261128001200_membership_suspension.sql`

---

ID: D-033
Date: 2026-11-29
Area: security
Context: Admin audit hardening, build session 29 Nov 2026
Decision: An admin action that cannot write its audit row fails and surfaces `CRM_AUDIT_WRITE_FAILED` instead of reporting success.
Alternatives considered: Log the audit failure and continue the action (rejected: the action would then change a tenant with no record of who did it, which breaks the audit guarantee in `rules.md` §5).
Why: The audit log is append-only and is the record of every admin action that touches a tenant; an action that silently skips its row makes the log lie by omission. Throwing makes the failure visible and leaves the action's own transaction to fail. Evidence: `lib/db/audit.ts` (`recordAuditOrThrow`), `lib/errors/codes.ts` (`CRM_AUDIT_WRITE_FAILED`), admin actions updated; typecheck 0 on 29 Nov 2026.
Status: agent's call — pending riv
Outcome: `recordAuditOrThrow` used by the admin actions; new error code. Uncommitted working tree, 29 Nov 2026.
Source: Build session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/codes.ts`

---

ID: D-034
Date: 2026-11-29
Area: security
Context: Admin user actions audit, build session 29 Nov 2026
Decision: Suspend, unsuspend, remove, role change and email change each write an audit row for the tenant, and the UI states are verified in dev.
Alternatives considered: No alternative was recorded in the session.
Why: These actions change who can sign in and what they can reach, so the tenant's audit log must show who did it and when; without a row, a client cannot reconstruct an access change. Evidence: gate 8 (admin user actions) passed in dev via the harness on 29 Nov 2026; the UI run produced audit rows for reset, revoke, email change, suspend, unsuspend and remove.
Status: agent's call — pending riv
Outcome: Audit calls in `app/(admin)/admin/clients/actions.ts`; gate 8 PASS; UI run 29 Nov 2026. Uncommitted working tree.
Source: Build session 29 Nov 2026 (gate 8 result, admin UI run)

---

## Corrections

A correction records where a spec or a report now reads wrong. The spec wins; the agent does not edit spec files.

- `pr-axis-crm-platform-spec.md` §5 line 213 ("A user belongs to exactly one tenant") and §4.1 (`profiles` columns) are superseded by the tenant membership spec, approved 29 Nov 2026. The spec files still read the old model; Marcus updates them. Source: membership spec header, "Supersedes".
- `pr-axis-crm-admin-actions-spec.md` §4.2.2 line 199 and §17 line 661 still describe suspension as an auth ban ("The server sets a ban on the auth user") and "blocks their sign-in". The implementation and D-032 are membership-level with an account ban only when no usable membership remains. The dialog copy "They will not be able to sign in" and the toast copy "cannot sign in" are now too broad. Source: build session 29 Nov 2026; `supabase/migrations/20261128001200_membership_suspension.sql`.
- The platform settings refactor report claimed the Resend functions live in a file that does not exist. At the refactor they lived in `lib/providers/platform.ts`; the later OAuth commit `084ee99` extracted them into `lib/email/resend.ts`, which now exists and is imported by `platform.ts`. The decisions file spec §3 still says "no `lib/email/resend.ts`"; that wording is out of date at HEAD, though the original correction was right. Source: decisions file spec §3; `78f3ce2`, `084ee99`.
- The decisions file spec §2 preamble says "one codebase per client tenant". Platform spec §3 line 26 and line 67 say one codebase re-sold to many clients, each client a tenant inside the one app. The platform spec wins; this file's preamble follows it. Source: `pr-axis-crm-platform-spec.md` §3.
- `pr-axis-crm-platform-spec.md` §4.1 does not yet include `tenant_members` or `profiles.active_tenant_id`, which the membership model adds. Source: membership spec §3.

## Gaps

One line per thing that could not be sourced from the repo. Where the agent looked is named.

- Build reports are not in the repo. A search for build-report markdown returned none, so the per-fix Problem, Fix and Why for the commits whose subject is only "audited and fixed" (`6a58244`, `ae15300`, `9ca955a`, `a4319db`, `78f3ce2`) could not be reconstructed beyond file-level diffs. Fix-level entries appear only where the evidence exists.
- The push-identity decision is dated 25 Nov 2026, but the earliest commit in the repo is dated 28 Nov 2026. Whether the history was re-created or the dates are committer dates could not be verified from the repo. Source of the decision: decisions file spec §3.
- The OAuth spec, the n8n webhook settings spec, the platform settings refactor spec, the onboarding standalone spec and Marcus's master decisions file are not in this repo. The decisions sourced to them rest on the decisions file spec §3, not on the original documents.
- Module isolation batch G-094 to G-098: no commit message or report in the repo names those gate numbers. The only source is decisions file spec §3.
- Membership migration `20261128001100_tenant_membership.sql` and suspension migration `20261128001200_membership_suspension.sql`: application to the dev database is unverified. The only connection string available from this machine points at an IPv6-only host with no route, so the schema and the gates that depend on it (including gate 1) are unproven here.
- Per-business suspension behaviour is unproven in dev because its migration is not applied; the UI run on 29 Nov 2026 exercised the pre-migration account-ban path.
- Reset password and change email mail delivery is unverified: the test addresses use `example.com`, which has no mailbox. Supabase accepted the requests and the API changed the address, but no message was received.
- Meta Tech Provider registration, the n8n workflow import, and an end-to-end automation run have no evidence in the repo; each lives in an external portal or VM.
- The membership spec's gate 1 (live migration match plus a re-run no-op) could not run on this machine for the connection reason above; the migration exists and typechecks but is not proven applied.
- The decisions file spec §3 says the refactor created "no lib/email/resend.ts". At HEAD the file exists, added later by `084ee99`. The original correction was accurate for its commit; the spec sentence no longer describes HEAD (see D-016 and Corrections).
