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
Outcome: `supabase/migrations/20261128001100_tenant_membership.sql`, `lib/db/membership.ts`, `lib/auth/membership-actions.ts`, `components/client/BusinessSwitcher.tsx`, `lib/auth/session.ts`, `app/(client)/layout.tsx`, `lib/clients/team.ts`, `lib/db/audit.ts`. Uncommitted working tree, 29 Nov 2026; migrations `20261128001100` and `20261128001200` applied to dev, and the 01200 schema and RLS verified with a throwaway two-business fixture on 29 Nov 2026.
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
Outcome: Applied to dev on 29 Nov 2026 and verified with a throwaway two-business login: suspending the active membership moved `list_my_tenants`, `app_current_tenant_id` and RLS reads and writes to the other business, sign-in still worked, and `my_suspended_active_tenant()` named the suspended business. The app-side fallbacks for the missing column were removed in the 29 Nov review (D-036), and the effective tenant is resolved in the same migration (D-035). Uncommitted working tree, 29 Nov 2026.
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
Outcome: `recordAuditOrThrow` used by the admin actions and the OAuth connect/callback audits; the client support actions and the admin theme save check the result and return the coded failure. Every audit call site now handles its result. D-044 narrows the callback failure path so an audit outage there is logged instead of replacing the user's redirect. Uncommitted working tree, 29 Nov 2026.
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

ID: D-035
Date: 2026-11-29
Area: auth
Context: Tenant membership review, migration `20261128001200`
Decision: Resolve the effective tenant in the database: the stored active tenant while its membership is usable, otherwise the login's oldest usable membership. RLS, the session, the switcher and the OAuth routes all read that one answer.
Alternatives considered: Keep the fallback in `getClientSession`, which picked another business in memory (rejected: every policy resolves its tenant through `app_current_tenant_id()`, so the app would show the fallback business while queries ran against no tenant, and the tenant row itself is hidden by RLS while the active id is suspended).
Why: Two resolvers disagree exactly when suspension makes them matter. Moving the fallback into `app_effective_tenant_id` means the tenant the screen shows is the tenant the policies return, and a login with one suspended business still sees the other one. Evidence: `app_current_tenant_id()`, `app_current_role()`, `list_my_tenants()` and the providers policy all use the helper; `getClientSession` reads `list_my_tenants` and drops its own fallback.
Status: superseded by D-048
Outcome: `supabase/migrations/20261128001200_membership_suspension.sql` (helper, tenant and role resolution, list, providers policy), `lib/auth/session.ts`, `lib/db/membership.ts`, `lib/oauth/request-session.ts`; typecheck 0. Uncommitted.
Source: Review session 29 Nov 2026; `supabase/migrations/20261128001200_membership_suspension.sql`, `lib/auth/session.ts`

---

ID: D-036
Date: 2026-11-29
Area: auth
Context: Tenant membership review
Decision: Treat the membership migrations as prerequisites, not as something the app detects and works around: remove the missing-table and missing-column fallbacks from the app code.
Alternatives considered: Keep the dual-path reads (`readMembershipBeforeSuspension`, the PGRST205 owner lookup, the missing-column branch in the admin member read) (rejected: every path read the same row twice, the fallback hid a schema problem instead of reporting it, and the states existed only for a migration that ships with the code).
Why: Migrations run before the app on every environment, so a schema branch is dead weight that also makes the live path harder to reason about. One read per fact, and a missing schema fails where it is fixed. Evidence: `lib/db/membership.ts` and `readTenantMember` now issue one query each; typecheck 0.
Status: agent's call — pending riv
Outcome: `lib/db/membership.ts`, `app/(admin)/admin/clients/actions.ts`, `lib/auth/session.ts`; the suspension and membership migrations remain the prerequisite. Uncommitted.
Source: Review session 29 Nov 2026

---

ID: D-037
Date: 2026-11-29
Area: auth
Context: Tenant membership review
Decision: The OAuth routes take the role and tenant from the active membership, not from `profiles.role` and `profiles.tenant_id`.
Alternatives considered: Leave the OAuth session on the profile columns (rejected: a user who owns one business and works in another would connect or disconnect an integration against their home tenant, and the route's tenant check would reject the business on screen).
Why: The membership model moved the tenant link out of `profiles`, so a session reader that still uses `profiles.tenant_id` answers with the wrong business for every multi-business login. Evidence: `lib/oauth/request-session.ts` now reads `list_my_tenants` and takes the active row, keeping the profile role only for `praxis_admin`.
Status: agent's call — pending riv
Outcome: `lib/oauth/request-session.ts`; typecheck 0. Uncommitted.
Source: Review session 29 Nov 2026

---

ID: D-038
Date: 2026-11-29
Area: security
Context: Tenant membership review
Decision: A tenant owner cannot be suspended, and the refusal uses its own code, `CRM_CANNOT_SUSPEND_OWNER`.
Alternatives considered: Reuse `CRM_CANNOT_DEMOTE_LAST_ADMIN` (rejected: the owner was not being demoted, and the admin message then names the wrong action and the wrong fix).
Why: The tenant must always keep one `client_admin`, and an owner who is suspended leaves the client with no one who can manage the account. The dedicated code tells the admin to transfer ownership first. Evidence: `lib/errors/codes.ts` catalog entry; `suspendTenantUser` check.
Status: agent's call — pending riv
Outcome: `lib/errors/codes.ts`, `app/(admin)/admin/clients/actions.ts`; typecheck 0. Uncommitted.
Source: Review session 29 Nov 2026

---

ID: D-039
Date: 2026-11-29
Area: auth
Context: Tenant membership review, suspended active business
Decision: Keep the no-lockout fallback, but never apply it silently: when the stored active membership is suspended and another business is usable, show a banner naming the suspended business and the business now in use.
Alternatives considered: A blocking error asking the user to pick a business (rejected for now: the client shell, and with it the switcher, only renders after a session resolves, so the error would leave the user without the control it points at); switching with no notice (rejected: the tenant context changes without the user's action, which risks work in the wrong business).
Why: Tenant context must not change unseen. The banner keeps the login working in a usable business, names the one it left, and points at the switcher. The database still resolves the fallback (D-035), so RLS and the screen agree. Evidence: `my_suspended_active_tenant()` in `20261128001200`, `readSuspendedBusinessName`, `getClientSession`, `components/client/SuspendedBusinessNotice.tsx`, `app/(client)/layout.tsx`; typecheck 0.
Status: superseded by D-048
Outcome: Banner rendered at the top of the client content whenever the stored active business is suspended. The session marks the business it actually resolved as active, so the switcher shows the business in use even while `profiles.active_tenant_id` still names the suspended one; the next switch writes the new id through `set_active_tenant`. Browser-verified in dev on 29 Nov 2026 with a two-business login: the dashboard loaded the effective tenant, the switcher listed both, switching changed the greeting, lead counts and accent, and the choice survived a reload. Uncommitted.
Source: Review session 29 Nov 2026

---

ID: D-040
Date: 2026-11-29
Area: security
Context: Suspension review, migration `20261128001200`
Decision: Keep one suspension state, `tenant_members.suspended_at`. After its backfill, drop `profiles.suspended_at`; suspend writes only the membership and applies the auth ban only when no usable membership remains, and it never lifts a ban.
Alternatives considered: Keep the profile flag as legacy (rejected: a third suspension store with no reader, which drifts from the membership and invites a future reader to trust the wrong one); lift the auth ban on every suspend that leaves another usable business (rejected: an unconditional auth write on a normal suspend, which also cleared bans set outside this app).
Why: The membership flag blocks one business, and the auth ban is the account-level lock for the case where every business is blocked. Two stores cannot drift if there is only one, and the ban now changes only when the last usable membership is lost or one is restored. The column drop is guarded so the migration still re-runs after the column is gone. Evidence: `20261128001200_membership_suspension.sql`, `suspendTenantUser`, `unsuspendTenantUser`, `lib/db/types.ts`; typecheck 0.
Status: agent's call — pending riv
Outcome: `profiles.suspended_at` dropped at the end of the migration after its backfill; `Profile` no longer carries the flag; `usableMemberships` counts rows without fetching them; suspend only bans when the count reaches zero. Uncommitted.
Source: Review session 29 Nov 2026

---

ID: D-041
Date: 2026-11-29
Area: security
Context: Suspension review; suspend and unsuspend returned the raw Postgres undefined-column message when `20261128001200` was absent
Decision: Detect the missing suspension column only from the failed write (`42703` or `PGRST204` naming `suspended_at`) and report one code, `CRM_MEMBERSHIP_MIGRATION_REQUIRED`, whose admin message names `supabase/migrations/20261128001200_membership_suspension.sql`. No schema probe or second read is added, and the check lives next to the two writes it serves.
Alternatives considered: Read the column or schema before writing and branch (rejected: it restores the dual paths removed in D-036 and adds a query to every suspend); map every write failure to the migration code (rejected: it would hide real failures and misname them).
Why: The write already proves the schema. Only the undefined-column signal gets the migration code; every other update error keeps its existing action message. Evidence: `isMissingSuspensionColumn` in `app/(admin)/admin/clients/actions.ts`; the replacement of a typo column was confirmed live to return `42703` with `column tenant_members.<name> does not exist`, and typecheck 0. The 29 Nov review folded the exported `isUndefinedColumn` helper back into the action: it had one caller, a null branch no caller used, and a different input shape from the other database predicates.
Status: agent's call — pending riv
Outcome: Suspend and unsuspend return `CRM_MEMBERSHIP_MIGRATION_REQUIRED: ... Apply supabase/migrations/20261128001200_membership_suspension.sql ...` when the column is missing; other update errors are unchanged. Uncommitted.
Source: Review session 29 Nov 2026; `lib/errors/codes.ts`, `lib/errors/index.ts`, `app/(admin)/admin/clients/actions.ts`

---

ID: D-042
Date: 2026-11-29
Area: auth
Context: Two-business browser verification; the sidebar appearance control kept the previous tenant's mode after a switch
Decision: Key `AppearanceProvider` by `tenant.id` in `ClientAppFrame`, so a business switch mounts it with the new tenant's saved theme and mode.
Alternatives considered: A `useEffect` that resets state from the props (rejected: it runs after paint and can overwrite an in-flight save); lifting appearance state to the server and making the provider controlled (rejected: every toggle would wait on the server and the state would need a second owner).
Why: The provider's state is seeded once per mount, and the frame already re-renders with the new tenant. A new identity gives it that same fresh seed without an effect, extra state or render-time write, while a theme change within one tenant keeps its optimistic local state because the key does not change. Evidence: `components/client/ClientAppFrame.tsx`; typecheck 0; browser-verified both directions on 29 Nov 2026 (Alpha charcoal/dark with the switch checked, Bravo forest/light with it unchecked immediately after the switch, lead counts 1 and 3).
Status: agent's call — pending riv
Outcome: Switching businesses now resets the rendered theme and the appearance control together, with no reload. Uncommitted.
Source: Verification session 29 Nov 2026; `components/client/ClientAppFrame.tsx`, `components/shared/AppearanceProvider.tsx`

---

ID: D-043
Date: 2026-11-29
Area: ui
Context: Suspended-business browser verification; the dashboard failed to render when the stored active membership was suspended
Decision: Mark `SuspendedBusinessNotice` as a client component, so the Lucide icon is passed to Astryx's `Icon` on the client side of the boundary.
Alternatives considered: Render the Lucide icon directly as an SVG (rejected: it duplicates Astryx's sizing and color handling); pass an icon name and map it (rejected: a mapping for one fixed icon).
Why: A server component cannot serialize a component object (`$$typeof`) to a client component, and Next failed the page with "Only plain objects can be passed to Client Components". The banner has no server-only work and receives only strings, so moving the boundary to it is the smallest fix and keeps the shared icon component.
Status: superseded by D-045
Outcome: Browser-verified on 29 Nov 2026 with the stored active membership suspended: the dashboard loaded the other business with its data and theme, the banner named the suspended business and the one in use, and the switcher listed only the usable business as current. No console error after the fix and a reload.
Source: Verification session 29 Nov 2026; `components/client/SuspendedBusinessNotice.tsx`

---

ID: D-044
Date: 2026-11-29
Area: security
Context: OAuth callback audit review; a failed audit on a callback that was already failing turned the response into a 500
Decision: On the callback's failure path only, a failed audit is written to the health log as `CRM_AUDIT_WRITE_FAILED` through `logHealthEvent` and the original `connect_error` redirect is returned. The success-path and connect audits keep throwing.
Alternatives considered: Keep throwing and return 500 (rejected: it discards the provider's redirect and hides the original cause); swallow the audit failure silently (rejected: the audit gap would be invisible); append the code to the redirect query (rejected: the settings page does not read it, so it would only add noise).
Why: The user already needs the provider failure that the callback is reporting. Nothing is being reported as done, so the audit guarantee is not broken by returning the redirect; the health event and server log make the missing audit row visible to the admin instead of masking the provider's error with a server error.
Status: agent's call — pending riv
Outcome: `auditFailure` catches its own audit error, logs the health event, and the callback returns the same redirect. `completeConnection`, `auditConnection` and their callers are unchanged, so success and connect audits still fail loudly. Typecheck 0; the forced audit-failure path was not exercised in dev.
Source: Review session 29 Nov 2026; `lib/oauth/callback.ts`, `lib/errors/log.ts`

---

ID: D-045
Date: 2026-11-29
Area: ui
Context: Boundary review of `SuspendedBusinessNotice` after D-043
Decision: Keep the banner a server component and pass Astryx `Icon` the semantic name `"warning"`; remove the file's `"use client"` and its Lucide import.
Alternatives considered: Keep the client component from D-043 (superseded: it hydrated a static banner only to hand a component type across the boundary); render the Lucide glyph as a plain element (rejected: it bypasses the shared icon's size and color handling); extract a small client icon wrapper (rejected: an extra component for one fixed glyph).
Why: `Icon` accepts a serializable semantic name, so the server component passes a string and the banner ships no client JavaScript for a static notice. The rendered result is the same 16px glyph in the muted color, marked `aria-hidden`, and the verified suspended-business text, fallback and switcher behavior do not change. Evidence: `components/client/SuspendedBusinessNotice.tsx`; typecheck 0; browser-verified on 29 Nov 2026 with the stored active membership suspended (banner named the suspended and current businesses, dashboard loaded the usable business, no console errors).
Status: superseded by D-048
Outcome: Banner server-rendered with a semantic warning icon; `"use client"` and the Lucide import are gone. Uncommitted.
Source: Review session 29 Nov 2026; `components/client/SuspendedBusinessNotice.tsx`, `node_modules/@astryxdesign/core/dist/Icon/Icon.d.ts`

---

ID: D-046
Date: 2026-11-29
Area: security
Context: Browser verification of membership suspension through the admin Users panel, using a throwaway login with membership in two businesses
Decision: Record the suspend and unsuspend UI as verified. Keep the suspend toast unchanged when the last usable membership is suspended; the account lock is shown only by the blocked sign-in.
Alternatives considered: Add an account-lock sentence to that toast (deferred: the toasts have no approved spec row and the admin-actions spec still describes account-wide suspension); change the client fallback or banner copy (rejected: both matched the membership model and needed no change).
Why: The UI enforces the membership model at each step. Suspend names the business in the dialog and the toast; suspending the stored active business leaves the login on the other usable business with the banner; suspending the last usable business bans the auth user, ends the open session at sign-in and rejects a fresh sign-in as banned. The toast's silence about the lock is acceptable for now because the spec copy is not approved, but it is the one place an admin could miss that the user can no longer sign in.
Status: agent's call — pending riv
Outcome: Verified on 29 Nov 2026 with `qa-target-20261129@example.com`, owner in both businesses and stored active business Suspend Alpha. Suspend dialog: "Suspend qa-target-20261129@example.com? Their login will lose access to Suspend Alpha. Their data is kept." Toast: "User suspended" / "qa-target-20261129@example.com lost access to Suspend Alpha." Client then loaded Bravo Keep with 2 leads, both Bravo contacts, the suspended-business banner and the switcher on Bravo Keep. Unsuspend dialog: "Unsuspend this user? ... Their login will have access to Suspend Alpha again." Toast: "User unsuspended" / "qa-target-20261129@example.com has access to Suspend Alpha again." The client returned to Suspend Alpha with no banner. Suspending Bravo too left both memberships with `suspended_at` set, `banned_until` in 2126, the toast "lost access to Bravo Keep", the open session redirected to `/login`, and a fresh password sign-in rejected with `User is banned`. Limitations: the admin page and client dashboard content sometimes stayed at their loading boundary after a reload in this dev server, so reload rendering was confirmed only by a fresh tab or the sidebar; no source changed. Fixture users and both tenants were deleted afterwards, and the dev server was stopped.
Source: Verification session 29 Nov 2026; `components/admin/clients/admin-actions/UsersGroup.tsx`, `app/(admin)/admin/clients/actions.ts`, `components/client/SuspendedBusinessNotice.tsx`, `lib/auth/session.ts`

---

ID: D-047
Date: 2026-11-29
Area: security
Context: Fresh review of the audit-strictness change in D-033 and D-044 across support actions, the admin theme save, and OAuth connect and callback
Decision: Keep the strict behavior: a missing audit row fails the action with `CRM_AUDIT_WRITE_FAILED`. Log every audit failure through one `logAuditFailure` helper, called by `recordAuditOrThrow` and by the callers that use the result API (support, admin theme, callback failure). Support actions return the plain `userMessage` for the code, never `describeError` and never the internal code. OAuth connect takes one local audit function, and the callback has one `reject` path for its audited failures.
Alternatives considered: Log at each call site (rejected: the manual, WhatsApp and disconnect routes never logged their thrown audit errors, so the health view could miss the failure); throw from the support and theme paths (rejected: those functions return result objects and their screens show inline errors, so a throw would bypass the intended failure UI); keep the repeated callback blocks (rejected: six copies of the audit-and-redirect pair hid the one behavior).
Why: The audit row is part of the action. Reporting success without it makes the log lie, while showing its internal code to a client breaks the client-versus-admin split in `rules.md` section 9. A failed audit is also an error in its own right, so it must reach `health_events` whether the caller returns or throws. One logging helper and one callback reject path keep that guarantee in one place.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` logs before throwing; `lib/errors/log.ts` owns `logAuditFailure`; support actions use one `recordSupportAudit` helper that logs and returns the client-safe message; `setAdminTheme` logs its audit failure and still returns the coded result; `lib/oauth/connect.ts` has one internal `auditConnection` and a local `audit` closure; `lib/oauth/callback.ts` has one `reject` path and leaves the original redirect intact. Removed the unused `FailureCode` export and the one-use `auditClient` wrapper. Typecheck 0 on 29 Nov 2026. The forced audit-failure paths were later exercised in dev on 29 Nov 2026 with a temporary env-gated failure at `recordAudit`; see D-049.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`, `lib/db/theme.ts`, `app/(client)/support/actions.ts`, `lib/oauth/connect.ts`, `lib/oauth/callback.ts`

---

ID: D-048
Date: 2026-11-29
Area: auth
Context: Review of the suspended-active-business fallback in D-035 and D-039, plus the legacy auth-ban gap
Decision: An unusable stored active membership resolves to no tenant. The client app redirects to a choose-business gate, and the existing business switcher writes a usable membership through `set_active_tenant`; no other membership is selected on the user's behalf. Backfill legacy auth bans onto every membership before the profile suspension column is dropped, and keep the auth ban itself.
Alternatives considered: Keep the automatic fallback and banner (rejected: tenant context changed without the user choosing it, and the banner existed only to explain that move); pick another business in the session while RLS still resolves none (rejected earlier in D-035 for the same disagreement); build a second business picker for the gate (rejected: the switcher already lists usable memberships and refuses a guessed target).
Why: The database, RLS and the screen must agree on which business is active. Resolving the stored active membership only while it is usable makes "no business selected" a real state instead of a silent substitution, so the gate can ask for the one decision only the user can make. The auth ban stays the account-level lock for a login with nothing usable left, and the backfill keeps a legacy banned login from looking Active in the Users table while sign-in is still blocked.
Status: agent's call — pending riv
Outcome: Added `supabase/migrations/20261129000000_membership_choice_gate.sql`: backfills future `auth.users.banned_until` bans onto `tenant_members`, keeps the profile-column backfill guarded, drops `profiles.suspended_at` last, removes the fallback from `app_current_tenant_id`, `app_current_role` and `list_my_tenants`, and drops `app_effective_tenant_id`. `getClientSession` redirects to `/choose-business` when no usable membership is active; `getBusinessChoice` supplies the gate; `app/(auth)/choose-business` renders the gate through the existing `BusinessSwitcher`; the banner component and the OAuth row fallback are gone. Typecheck 0 on 29 Nov 2026. The migration was not applied to dev and the gate was not exercised in a browser in this session; `/choose-business` copy has no spec source and needs riv's sign-off.
Source: Review session 29 Nov 2026; `supabase/migrations/20261129000000_membership_choice_gate.sql`, `lib/auth/session.ts`, `components/auth/ChooseBusiness.tsx`, `app/(auth)/choose-business/page.tsx`, `components/client/BusinessSwitcher.tsx`, `lib/oauth/request-session.ts`

---

ID: D-049
Date: 2026-11-29
Area: support
Context: Support audit-failure copy, raised after the forced-failure run on 29 Nov 2026
Decision: When a support action's audit row cannot be written, tell the client that the ticket exists and the change is saved, that they do not need to act again, and that an admin needs to record it. The provisional copy is: "Your ticket exists and this change is saved. You do not need to do anything else. An admin needs to record it, and we have flagged it for the team." It applies to ticket creation, replies and client status changes through one helper. The wording is not final; riv must approve it.
Alternatives considered: Keep the generic `userMessage` fallback (rejected: it asks the client to contact pr-axis even though the ticket was already created and no client action would fix the missing audit row); show the internal `CRM_AUDIT_WRITE_FAILED` code (rejected: the client-versus-admin split in `rules.md` §9 forbids it).
Why: The action has already written the ticket or the update; the only missing piece is the admin-side audit row. The copy must not read like a failed ticket or send the client to support for something support must fix. Naming the saved state and the admin step is the plain-language account `rules.md` §9 asks for. The wording has no approved source in the ticketing or toast specs, so it stays provisional until riv signs off.
Status: agent's call — pending riv
Outcome: `lib/tickets.ts` (`TICKET_AUDIT_FAILURE_MESSAGE`), `app/(client)/support/actions.ts` (`recordSupportAudit`); typecheck 0 on 29 Nov 2026.
Source: Build session 29 Nov 2026; `lib/errors/codes.ts` (`CRM_AUDIT_WRITE_FAILED`), `app/(client)/support/actions.ts`, `lib/tickets.ts`, `pr-axis-crm-support-ticketing-spec.md` §9

---

ID: D-050
Date: 2026-11-29
Area: copy
Context: Direct decision from riv, 29 Nov 2026, after the support audit-failure copy review
Decision: Riv delegates editorial approval for UI and product copy in this project to the agent. The agent may write, revise and finalize copy without asking riv for wording approval when the copy accurately describes the feature or action. The delegation covers editorial wording only. It does not cover legal or compliance language, pricing, security claims, or product facts and claims the specs do not establish; those still need a source or a direct decision from riv.
Alternatives considered: Require riv's approval for every string (rejected: riv delegated routine wording approval); treat the delegation as approval for any claim (rejected: editorial approval does not establish legal, pricing or security facts).
Why: Routine UI copy should ship without a round trip, but the agent cannot invent commitments the product has not made. Keeping these limits preserves the evidence rule for copy that creates legal, financial or security obligations.
Status: ratified by riv
Outcome: Future UI and product copy is editorially approved by the agent within those limits. D-049 remains pending because riv separately asked to review that wording.
Source: Direct decision from riv, 29 Nov 2026; conversation 29 Nov 2026

---

ID: D-051
Date: 2026-11-29
Area: errors
Context: Audit-failure visibility review across support, admin appearance, OAuth connect and the OAuth callback
Decision: Failure visibility follows the audience. Client-facing surfaces (support actions and the tenant OAuth callback) show plain-language copy only; the code stays in health events and server logs. Admin-facing surfaces (OAuth connect, admin appearance and the platform OAuth callback) show `CRM_AUDIT_WRITE_FAILED` in the UI. The admin appearance save formats an audit failure with `describeError`; the platform callback appends `audit_error` to its redirect and the admin System page renders it through `ErrorBox showCode`. Tenant callbacks keep the generic `connect_error=1` redirect and never receive the code.
Alternatives considered: Show the code everywhere (rejected: it breaks the client-safe rule in `rules.md` §9); hide it everywhere (rejected: it removes the admin detail OAuth connect already provides and that admin actions use); leave the admin theme and platform callback log-only (rejected: the admin experience would depend on which action failed).
Why: `rules.md` §9 splits the two audiences. The code is useful to an admin diagnosing a failed audit but is not client-safe. Making the split explicit means a client never sees an internal code while an admin can act on the same failure without opening the health view.
Status: agent's call — pending riv
Outcome: `lib/theme/actions.ts` (`failure` takes the audience and returns the code for admin audit failures), `lib/oauth/callback.ts` (`auditFailure` returns the code and platform redirects add `audit_error`), `app/(admin)/admin/system/page.tsx` (renders `ErrorBox showCode` for a valid `audit_error`); typecheck 0 on 29 Nov 2026. No route, table or field added.
Source: Build session 29 Nov 2026; `rules.md` §9, `components/shared/ErrorBox.tsx`, `lib/theme/actions.ts`, `lib/oauth/callback.ts`, `app/(admin)/admin/system/page.tsx`

---

ID: D-052
Date: 2026-11-29
Area: errors
Context: Maintainer map for `CRM_AUDIT_WRITE_FAILED` after the audience split in D-051
Decision: Record the audit-failure visibility map. Support ticket creation, replies and client status changes show `TICKET_AUDIT_FAILURE_MESSAGE` and never the code; `recordSupportAudit` logs the failure through `logAuditFailure` to the tenant's `health_events` row and the server console, and no `audit_log` row is written because that insert is what failed. Admin appearance shows `The appearance was not saved.` followed by `describeError`, including the code; `setAdminTheme` logs it to `health_events` with `tenant_id = null` and the server console. The admin OAuth connect link shows `describeError` and logs the same way for the tenant. A tenant OAuth callback keeps the generic `connect_error=1` redirect and records the code only in the tenant's `health_events` row and server console. A platform OAuth callback appends `audit_error=CRM_AUDIT_WRITE_FAILED` to the redirect and the admin System page renders it through `ErrorBox showCode`; the code is also in `health_events` with `tenant_id = null` and the server console. An invalid OAuth state has no scope, so it follows the tenant-style generic redirect but records the code with `tenant_id = null`. Client appearance is not audited and cannot produce this code.
Alternatives considered: Leave the map in code comments at each call site (rejected: the behavior spans six files and the common logging helper, so a maintainer would have to reconstruct it); document it only in build reports (rejected: build reports are not kept in the repo); expose the code on every surface (rejected: it would break the client-safe rule in `rules.md` §9).
Why: A maintainer needs one place that answers both questions: what the user sees, and where to find the diagnostic when the UI intentionally hides it. The split is deliberate by audience, not an inconsistency to fix. `logHealthEvent` is the single record for every path, and `audit_log` is empty on all of them because the audit insert failed.
Status: agent's call — pending riv
Outcome: `lib/errors/log.ts` (`logHealthEvent` writes the code to `health_events` and the server console), `lib/db/audit.ts` (`recordAuditOrThrow` logs before throwing), `app/(client)/support/actions.ts` (`recordSupportAudit` logs and returns the client copy), `lib/tickets.ts` (`TICKET_AUDIT_FAILURE_MESSAGE`), `lib/theme/actions.ts` (admin audience includes `describeError`), `app/(admin)/admin/clients/connection-actions.ts` (`describeError`), `lib/oauth/callback.ts` (tenant generic, platform `audit_error`), `app/(admin)/admin/system/page.tsx` (`ErrorBox showCode`). Documentation only; typecheck not rerun because no code changed.
Source: Build session 29 Nov 2026; `rules.md` §9, `lib/errors/log.ts`, `lib/db/audit.ts`, `app/(client)/support/actions.ts`, `lib/theme/actions.ts`, `app/(admin)/admin/clients/connection-actions.ts`, `lib/oauth/callback.ts`, `app/(admin)/admin/system/page.tsx`

---

ID: D-053
Date: 2026-11-29
Area: errors
Context: Admin theme save review; the shared failure formatter preferred `detail.thrown` over the coded admin guidance
Decision: The theme save formatter chooses by audience and never reads `detail.thrown`. Admin failures return `The appearance was not saved.` followed by `describeError(error)`, so the code and the AppError's admin message are shown. Client failures return the fixed plain message: "The appearance was not saved. Try again. If it keeps happening, contact pr-axis." The unauthorized message stays specific to the account admin.
Alternatives considered: Keep the audit-only special case (rejected: the default still preferred the raw thrown database text for every other admin failure); show the code to both audiences (rejected: the client-safe rule in `rules.md` §9); show the raw database detail to the admin (rejected: the Postgres string is a symptom, not the action or fix).
Why: `query()` stores the database message in `detail.thrown`, and the old formatter read that before deciding what the audience should see. An audit insert failure is `CRM_AUDIT_WRITE_FAILED`, but the default path could still surface the database string. Formatting by audience removes that precedence: admins get the code and guidance, clients get a plain retry message and no internal detail.
Status: agent's call — pending riv
Outcome: `lib/theme/actions.ts` (`failure` has no `detail.thrown` branch; admin uses `describeError`, client uses the fixed plain message); typecheck 0 on 29 Nov 2026.
Source: Build session 29 Nov 2026; `lib/theme/actions.ts`, `lib/db/result.ts`, `lib/errors/index.ts`, `rules.md` §9

---

ID: D-054
Date: 2026-11-29
Area: errors
Context: Direct `recordAudit` call sites were checked for audit failures returned without a health event; onboarding had eight
Decision: Add `recordAuditOrLog` in `lib/db/audit.ts`. It calls `recordAudit`, writes any failure through `logAuditFailure` with the input's tenant, and returns the same `Result` so callers keep their existing redirect or client-safe message. `recordAuditOrThrow` now delegates to it. Use it at the direct Result call sites in onboarding, theme, support and the OAuth callback. The eight onboarding paths are: re-open, tenant creation, code regeneration, link send, approval, changes requested, onboarding reset and admin completion.
Alternatives considered: Add `logAuditFailure` before each of the eight onboarding returns (rejected: eight copies of the same behavior, easy to miss on the next path); switch onboarding to `recordAuditOrThrow` (rejected: it would change these functions from Result returns to thrown errors and force every caller to change); leave the reviewed paths with their own logging (rejected: the shared helper removes the duplicate pattern and gives the next call site one correct default).
Why: A health event must exist even when the caller needs a Result to keep a redirect or plain client message. `recordAuditOrLog` makes that the default and leaves `recordAuditOrThrow` for actions that should abort by throwing. Call sites already using `recordAuditOrThrow` comply through the same helper.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` (`recordAuditOrLog`, `recordAuditOrThrow` delegates), `lib/db/onboarding.ts` (eight paths), `lib/db/theme.ts`, `app/(client)/support/actions.ts`, `lib/oauth/callback.ts`. Typecheck 0; audit 0 high vulnerabilities on 29 Nov 2026.
Source: Build session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`, `lib/db/onboarding.ts`, `lib/db/theme.ts`, `app/(client)/support/actions.ts`, `lib/oauth/callback.ts`, `lib/oauth/connect.ts`

---

ID: D-055
Date: 2026-11-29
Area: errors
Context: Fresh review of the theme failure formatter; theme writes fell back to `CRM_WORKFLOW_FAILED`, and client unauthorized covered session failures too
Decision: Add `CRM_APPEARANCE_SAVE_FAILED` for a theme write that did not reach the profile or tenant row; `setAdminTheme` and `setTenantTheme` use it as the query fallback and for a no-row result. The theme formatter now has two branches: admin gets `describeError`, client gets the fixed plain retry message. The "Only the account admin" copy stays at the actual permission check instead of covering every `CRM_UNAUTHORIZED`. The client provider catches a transport failure with a fixed plain message rather than `cause.message`.
Alternatives considered: Reuse `CRM_WORKFLOW_FAILED` (rejected: its admin copy names n8n workflows, so a profile update would send the admin to the wrong system, and the taxonomy requires a new code for a new failure); keep the unauthorized special case (rejected: an expired session would tell a non-admin client the wrong cause); keep the provider's raw `cause.message` (rejected: a transport or server exception can expose internal text to the client).
Why: The audience split should not depend on which error code reached it, and a theme write is a database save, not an automation run. The new code gives the admin the right cause and fix while the client keeps plain copy. The provider catch is a separate path that bypassed the server formatter entirely.
Status: agent's call — pending riv
Outcome: `lib/theme/actions.ts` (two-branch formatter, permission copy at the check), `lib/db/theme.ts` (`CRM_APPEARANCE_SAVE_FAILED`), `lib/errors/codes.ts` (new code and catalog entry), `components/shared/AppearanceProvider.tsx` (no `cause.message`). Typecheck 0; audit 0 high vulnerabilities.
Source: Build session 29 Nov 2026; `lib/theme/actions.ts`, `lib/db/theme.ts`, `lib/errors/codes.ts`, `components/shared/AppearanceProvider.tsx`, `pr-axis-crm-platform-spec.md` §11.1

---

ID: D-056
Date: 2026-11-29
Area: errors
Context: Dev verification of the theme audience split with a forced audit failure
Decision: Verify the admin and client appearance failures in the browser on 29 Nov 2026. The admin save showed: "The appearance was not saved. CRM_AUDIT_WRITE_FAILED: The action ran, but its audit entry could not be written... (Forced theme audit failure for dev verification)". The client save showed only: "The appearance was not saved. Try again. If it keeps happening, contact pr-axis." and the page contained no `CRM_AUDIT_WRITE_FAILED`. The server log recorded the same admin code and detail. The temporary fixture was then removed: the env-gated branch in `recordAudit`, the env-gated branch in `setTenantTheme`, the throwaway admin, client and tenant, the health event, and the temp files.
Alternatives considered: Test only the formatter in isolation (rejected: it would not prove what the browser renders or that the client toast/banner is code-free); leave the fixture in place behind an env flag (rejected: a shipping failure hook is not acceptable).
Why: The requirement is about what each audience actually sees, so the check had to drive the real server action and the real appearance UI. The client theme save does not call the app's `recordAudit`; its audit is inside the `set_tenant_theme` SQL function, so the client fixture returned the audit code from that path to prove the formatter leaks nothing.
Status: agent's call — pending riv
Outcome: Admin alert and server log included `CRM_AUDIT_WRITE_FAILED`; client alert was the plain retry message with no code in the body. Fixture removed, dev server stopped, throwaway users and tenant deleted. Limitation: the client check did not exercise a real database audit failure inside `set_tenant_theme`; it exercised the app-side formatting of an audit-coded failure.
Source: Verification session 29 Nov 2026; `lib/theme/actions.ts`, `lib/db/theme.ts`, `lib/db/audit.ts`, `components/shared/AppearanceProvider.tsx`

---

ID: D-057
Date: 2026-11-29
Area: errors
Context: Admin System page showed `audit_error` from a platform OAuth callback but dropped the provider's `connect_error`
Decision: Parse and render `connect_error` on the admin System page beside `audit_error`, as stacked alerts. A value of `1` becomes "The provider connection did not complete. No provider message was returned."; any other value is shown as the provider's message. The audit error keeps its `ErrorBox showCode` rendering. Both are shown whenever present, even when only one is present.
Alternatives considered: Put the provider message in the audit error's JSON detail (rejected: the admin would have to read a diagnostic blob instead of a sentence); show it only when `audit_error` is also present (rejected: a provider can fail while its audit row succeeds); render the raw query value without trimming (rejected: an empty or padded value adds noise).
Why: The audit code says the audit row failed; it does not say why the provider connection failed. The admin needs both causes in the place the callback returns them.
Status: agent's call — pending riv
Outcome: `app/(admin)/admin/system/page.tsx` reads `connect_error`, renders the provider reason in its own alert, and keeps the coded `ErrorBox` below it. No raw HTML or unescaped output.
Source: Build session 29 Nov 2026; `lib/oauth/callback.ts`, `app/(admin)/admin/system/page.tsx`, `components/shared/ErrorBox.tsx`

---

ID: D-058
Date: 2026-11-29
Area: errors
Context: `recordAudit` was exported even though every caller was inside `lib/db/audit.ts`
Decision: Make `recordAudit` module-private. The only exported audit write paths are `recordAuditOrLog` for callers that need a Result and `recordAuditOrThrow` for actions that should abort. Both log a failed insert through `logAuditFailure` before returning or throwing.
Alternatives considered: Keep it exported with a comment saying not to use it (rejected: the next caller can still import it and skip the health event); rename it to signal privacy (rejected: TypeScript already enforces module privacy, so a new name adds no protection).
Why: The logging guarantee belongs to the module boundary. If a new audit action cannot import the raw insert, it cannot accidentally bypass the health event.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` (`recordAudit` no longer exported; `recordAuditOrLog` and `recordAuditOrThrow` remain the only exported writers). Typecheck 0 on 29 Nov 2026.
Source: Build session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`

---

ID: D-059
Date: 2026-11-29
Area: errors
Context: Fresh review of the audit-failure logging boundary after making `recordAudit` private
Decision: Keep two exported writers, `recordAuditOrLog` and `recordAuditOrThrow`. `recordAuditOrThrow` now reads as one check: call the logging helper, then throw its error if it failed. The success return and separate throw block were unnecessary. Existing call sites and messages are unchanged.
Alternatives considered: Merge the two helpers into one with a flag (rejected: callers would carry a throw-or-return flag for no gain); remove `recordAuditOrThrow` and repeat the throw at every admin action (rejected: that recreates the duplication the helper removed).
Why: The helper boundary already owns logging. The throw helper only needs to preserve the error object for the caller's existing catch, so the smaller shape makes that responsibility obvious.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` only. Support keeps `TICKET_AUDIT_FAILURE_MESSAGE`/`userMessage`; onboarding, theme and the OAuth callback return the same `Result` or error code; `recordAuditOrThrow` consumers still receive the same `AppError`, so their existing `describeError`/`errorResponse` messages and redirects are unchanged. Typecheck 0 on 29 Nov 2026.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `app/(client)/support/actions.ts`, `lib/db/onboarding.ts`, `lib/db/theme.ts`, `lib/oauth/callback.ts`

---

ID: D-060
Date: 2026-11-29
Area: errors
Context: Proving an onboarding audit failure creates exactly one tenant-scoped health event in dev
Decision: Ran `createTenantWithOnboarding` against the dev database with a throwaway tenant and a deliberately non-UUID actor id (`audit-probe-not-a-uuid`). The tenant and invite were created, the `audit_log` insert failed with Postgres `22P02`, the action returned `CRM_AUDIT_WRITE_FAILED`, and `health_events` held exactly one matching row for that tenant: code `CRM_AUDIT_WRITE_FAILED`, severity `critical`, occurrences 1, unresolved, with the invalid UUID in its detail. No audit row was written. The fixture tenant, invite and health event were then deleted, and all three counts returned 0.
Alternatives considered: Add an env-gated forced-failure branch (rejected: unnecessary source change and a shipping risk); use a database trigger (rejected: a heavier fixture and harder cleanup).
Why: A non-UUID actor id reaches the real `recordAudit` insert and fails only that insert, so the test exercises the production path without a test hook. Tenant scoping comes from `recordAuditOrLog` passing `input.tenantId` to `logAuditFailure`.
Status: agent's call — pending riv
Outcome: No source change. Dev database fixture cleaned; the temporary harness and bundle were removed.
Source: Dev verification 29 Nov 2026; `lib/db/onboarding.ts`, `lib/db/audit.ts`, `lib/errors/log.ts`

---

ID: D-061
Date: 2026-11-29
Area: errors
Context: Closing D-056's limitation that the client theme check used an app-side forced audit code
Decision: Test the client appearance save against a real audit failure inside `set_tenant_theme`. A throwaway active tenant and its client owner were created, and a temporary `before insert` trigger on `audit_log` raised `P0001` only for that tenant's `tenant.theme_updated` row. The Settings theme picker was then driven in the browser. The SQL function updated the tenant, the audit insert failed, and the whole RPC rolled back. The client showed exactly "The appearance was not saved. Try again. If it keeps happening, contact pr-axis." with no `CRM_` code anywhere in the page. The tenant stayed `charcoal`/`dark`, and no audit row or health event was written. The trigger and function were dropped and the fixture rows removed; all counts returned 0.
Alternatives considered: Reuse an app-side forced code (rejected: that is the limitation this test closes); change the installed SQL function (rejected: a trigger on the audit insert reproduces the failure without touching the function); leave the trigger in dev (rejected: a shipping failure hook is not acceptable).
Why: The audit insert is inside `set_tenant_theme`, so only a database-side failure exercises the real path from the RPC through `setTenantTheme` and the client formatter. The trigger fails after the theme update and before the function returns, proving the transaction behavior as well as the message.
Status: agent's call — pending riv
Outcome: Client copy is code-free and unchanged. No source change. Finding: this SQL audit failure produced no `health_events` row because `setTenantTheme` maps the RPC error to `CRM_APPEARANCE_SAVE_FAILED` and the tenant theme path has no `logAuditFailure` call; that logging gap is closed by D-068, which supersedes D-066.
Source: Dev verification 29 Nov 2026; `supabase/migrations/20261127000003_theme.sql`, `lib/db/theme.ts`, `lib/theme/actions.ts`, `components/shared/AppearanceProvider.tsx`

---

ID: D-062
Date: 2026-11-29
Area: errors
Context: Post-fix scan for server actions that still expose admin, code, or raw provider detail to clients
Decision: Record the remaining audience-split gaps without changing code. The shared appearance action is correct: `app/(client)` actions still format `AppError.message` or `${code}: ${message}` in support, calendar, contacts and settings; the public booking action does the same; support also returns a raw Supabase Storage upload message. `lib/auth/membership-actions.ts` exposes missing environment variable names to a client. Admin-only actions under `app/(admin)` were not counted as split candidates because no client or public component imports them.
Alternatives considered: Fix every client action in this scan (rejected: the request was to list the paths); change admin-only copy (rejected: it has no client audience, so it needs no audience split); treat thrown-only actions as formatter leaks (rejected: they build no client error string, though they still lack consistent client-safe handling).
Why: The theme fix removed the raw `detail.thrown` precedence and separated admin and client branches. The same guarantee is missing wherever a client or public action returns an admin catalog message, an internal code, or a provider message.
Status: agent's call — pending riv
Outcome: Findings only; no source change. Full path list is in the scan report.
Source: Review session 29 Nov 2026; `app/(client)/support/actions.ts`, `app/(client)/calendar/actions.ts`, `app/(client)/contacts/actions.ts`, `app/(client)/settings/actions.ts`, `app/booking/[slug]/actions.ts`, `lib/auth/membership-actions.ts`

---

ID: D-063
Date: 2026-11-29
Area: errors
Context: Fresh review of the `recordAudit` boundary and the claim that no exported path can skip health-event logging
Decision: Keep `recordAudit` private. It is the simplest way to make every app-level audit write pass through `recordAuditOrLog` or `recordAuditOrThrow`; no app or component imports a raw writer, and the only other `audit_log` statements in TS are reads. The module-private boundary does not cover SQL: `setTenantTheme` calls `set_tenant_theme`, `setContactDeleted` calls `set_tenant_contact_deleted`, and `restoreDeletedTenantRecord` calls `restore_tenant_record`, each of which inserts an audit row itself. A failed insert in those functions can therefore reach an exported path without a health event. `logAuditFailure` remains shared with the OAuth callback; `recordAuditOrThrow` remains the right helper for aborting actions. Only comments were corrected.
Alternatives considered: Add `logAuditFailure` around each RPC failure (rejected here: the RPC error does not reliably identify an audit failure, so it would mislabel permission and validation failures); remove the SQL audit writes (rejected: client roles cannot insert audit rows under RLS, so the security-definer functions must write them); merge the two helpers (rejected: the Result and throw behaviors are both used and a flag would be less clear).
Why: The private function prevents the next TS caller from copying the raw insert, which is the realistic app-level bypass. SQL-side writes need a separate boundary: a distinguishable SQL audit-failure code, or an app-side check that can tell an audit failure from the function's other errors.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` comments now scope the guarantee to app-level writes. Remaining bypasses: `lib/db/contacts.ts:230-239` -> `20261128000600_contact_delete_audit.sql:43` and `20261128001100_tenant_membership.sql:223`; `lib/db/deleted-records.ts:181-195` -> `20261128000800_restore_record_audit.sql:73`. The theme bypass (`lib/db/theme.ts` -> `20261127000003_theme.sql`) was closed by D-068, which supersedes D-066. No behavior change in this review.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`, `lib/db/theme.ts`, `lib/db/contacts.ts`, `lib/db/deleted-records.ts`, `supabase/migrations/20261127000003_theme.sql`, `20261128000600_contact_delete_audit.sql`, `20261128000800_restore_record_audit.sql`, `20261128001100_tenant_membership.sql`

---

ID: D-064
Date: 2026-11-29
Area: errors
Context: Follow-up scan of the remaining SQL functions that insert audit rows
Decision: Report only; no fix applied. Three distinct SQL functions write `audit_log`: `set_tenant_theme`, `set_tenant_contact_deleted`, and `restore_tenant_record`. None writes or raises a health event when its audit insert fails, and no SQL trigger currently mirrors an audit failure to `health_events`. Theme was already confirmed in D-061; contact delete and restore are the additional paths. The active contact-delete definition is the one in `20261128001100_tenant_membership.sql`; the earlier `20261128000600` definition has the same insert.
Alternatives considered: Add an app-side `logAuditFailure` around each RPC (rejected here: the RPC error does not currently distinguish an audit insert failure from permission, validation, or missing-row failures); add an exception handler inside each SQL function (not done: it is a database behavior change and needs a shared design, not three copies); leave the gap silent (rejected: it is the same missing-logging defect as the theme path).
Why: The client contact-delete action throws the RPC error and the admin restore action returns it, but neither calls a health-event helper. The SQL functions are security-definer paths because client roles cannot insert audit rows under RLS, so the fix has to preserve that boundary.
Status: agent's call — pending riv
Outcome: Needs the same fix: `set_tenant_contact_deleted` (`20261128000600:43`, redefined at `20261128001100:223`) and `restore_tenant_record` (`20261128000800:73`). `set_tenant_theme` (`20261127000003_theme.sql:64`) was fixed by D-068, which supersedes D-066; `set_tenant_contact_deleted` and `restore_tenant_record` are now fixed by D-068 as well. No SQL audit writer remains outside the shared helper.
Source: Review session 29 Nov 2026; `supabase/migrations/20261127000003_theme.sql`, `20261128000600_contact_delete_audit.sql`, `20261128000800_restore_record_audit.sql`, `20261128001100_tenant_membership.sql`, `lib/db/theme.ts`, `lib/db/contacts.ts`, `lib/db/deleted-records.ts`, `app/(client)/contacts/actions.ts`, `app/(admin)/admin/clients/actions.ts`

---

ID: D-065
Date: 2026-11-29
Area: errors
Context: D-062's client and public error leaks, fixed in the support, calendar, contacts, settings, booking and membership actions
Decision: Add `logActionFailure` as the single server-action logging path and have every failing action log before returning. Return `userMessage(code, fallback)` or a fixed plain sentence, never `AppError.message`, `describeError`, a code prefix, an environment name or a raw Storage message. Add `CRM_TICKET_ATTACHMENT_UPLOAD_FAILED`, `CRM_APPOINTMENT_UPDATE_FAILED`, `CRM_SETTINGS_SAVE_FAILED`, `CRM_BOOKING_SAVE_FAILED` and `CRM_BUSINESS_SWITCH_FAILED` so those operational failures have a real code and admin cause instead of reusing an automation or validation code. `setContactDeletedAction` now returns `{ error }` instead of throwing a raw AppError, and `ContactDetailActions` turns that client-safe string into the toast.
Alternatives considered: Format each action with `describeError` and hide the result in the UI (rejected: the server action response still carries the code); reuse `CRM_WORKFLOW_FAILED` for settings, booking and membership failures (rejected: its admin cause names n8n, so an admin would look in the wrong system); leave thrown-only contact delete alone (rejected: its thrown admin message reaches the client catch); add a second logging helper per action (rejected: the service-role lookup and health-event call are the same everywhere).
Why: The audience split belongs where the response is built, not only in the component that renders it. Logging first keeps the Postgres, Storage and provider detail in `health_events` and the server console, while the client receives only approved catalog copy or an action fallback.
Status: agent's call — pending riv
Outcome: `lib/errors/log.ts` (`logActionFailure`), `lib/errors/codes.ts` (five codes and catalog entries), `app/(client)/support/actions.ts`, `app/(client)/calendar/actions.ts`, `app/(client)/contacts/actions.ts`, `components/client/ContactDetailActions.tsx`, `app/(client)/settings/actions.ts`, `app/booking/[slug]/actions.ts`, `lib/auth/membership-actions.ts`, `lib/db/appointments.ts` and `lib/db/booking.ts` (action-specific fallback codes). Typecheck 0 on 29 Nov 2026. Raw Storage detail is logged only. No route, table or field added.
Copy flags: The five new client messages have no row in a spec; they are editorially approved under D-050, not spec-sourced. The action fallbacks for support session/configuration failures, contact create/update/delete, guide vote/view, calendar and booking also have no spec row. The support audit copy remains provisional under D-049. `pr-axis-crm-toast-notification-spec.md` §6 still has no failure-copy rows for these client actions.
Source: Build session 29 Nov 2026; `rules.md` §9, D-050, D-062; `lib/errors/log.ts`, `lib/errors/codes.ts`, `app/(client)/support/actions.ts`, `app/(client)/calendar/actions.ts`, `app/(client)/contacts/actions.ts`, `app/(client)/settings/actions.ts`, `app/booking/[slug]/actions.ts`, `lib/auth/membership-actions.ts`

---

ID: D-066
Date: 2026-11-29
Area: errors
Context: D-061 and D-063 found that a failed audit insert inside `set_tenant_theme` returned `CRM_APPEARANCE_SAVE_FAILED` without a `health_events` row
Decision: Wrap only the `audit_log` insert in the SQL function and re-raise a distinct `CRM_AUDIT_WRITE_FAILED` marker with the original message in `detail`. In `setTenantTheme`, detect that marker on the RPC failure, construct a `CRM_AUDIT_WRITE_FAILED` AppError with the tenant id, call `logAuditFailure`, and return the audit code. The client keeps the fixed appearance retry copy. The tenant scope is client-only; the admin appearance path is unchanged.
Alternatives considered: Write the health event directly in PL/pgSQL (rejected: it splits failure logging between SQL and the app and skips the server console path); detect an `audit_log` mention in every RPC error (rejected: permission, constraint and role failures can mention the same table, so the signal is not specific); log every appearance RPC failure as an audit failure (rejected: it would mislabel validation and permission failures); leave the generic code (rejected: the health view would still miss the audit gap).
Why: The function is the only place that knows the insert failed. A distinct re-raise preserves that knowledge across the RPC boundary, while the app keeps one logging path and the existing client-versus-admin copy split. The exception handler is around the audit insert only, so a theme update or role failure keeps its existing behavior.
Status: superseded by D-068
Outcome: `supabase/migrations/20261129000100_shared_audit_failure.sql` replaces `set_tenant_theme` with the guarded audit insert; `lib/db/theme.ts` maps `CRM_AUDIT_WRITE_FAILED` and logs it with the tenant id. Client copy is unchanged. Typecheck 0 on 29 Nov 2026. The migration has not been applied to dev and the SQL path has not been exercised against a live audit failure in this session.
Copy flags: No new client copy. The client still sees the approved plain appearance retry message; the admin code is the existing `CRM_AUDIT_WRITE_FAILED` catalog entry.
Source: Build session 29 Nov 2026; `rules.md` §9, D-051, D-061, D-063; `supabase/migrations/20261129000100_shared_audit_failure.sql`, `lib/db/theme.ts`, `lib/theme/actions.ts`

---

ID: D-067
Date: 2026-11-29
Area: errors
Context: Audit of the error codes used by the remaining client and public actions after D-065
Decision: Record only; no source change. Direct code literals with `messageUser: null` are `CRM_CONFIG_MISSING` and `CRM_AUDIT_WRITE_FAILED`. `CRM_TENANT_NOT_FOUND` is also reachable because `getClientSession` returns it, although no client action names it directly. `CRM_UNAUTHORIZED` and `CRM_VALIDATION_FAILED` have client messages. `lib/auth/actions.ts` uses plain strings and no catalog codes. The only remaining client action with no action-level fallback is `app/(client)/pipeline/actions.ts`: it throws the session or stage error, and `PipelineBoard` renders `cause.message`, so `CRM_CONFIG_MISSING`, `CRM_TENANT_NOT_FOUND`, and the admin text of the other thrown errors can reach the toast.
Alternatives considered: Treat `CRM_WORKFLOW_FAILED` as covered because it has a catalog message (rejected: its client copy says an automation did not run, which is wrong for a stage update); count the fallbacks added in D-065 as approved catalog copy (rejected: they are action fallbacks, not `ERROR_CATALOG.messageUser` entries); fix pipeline while auditing (out of scope for this report).
Why: The client-safe rule requires a message per audience, and a null catalog entry only works if the caller supplies a fallback. The fixed actions do; pipeline does not. Support's `CRM_AUDIT_WRITE_FAILED` is the other exception, covered by the provisional `TICKET_AUDIT_FAILURE_MESSAGE` from D-049 rather than an approved catalog message.
Status: agent's call — pending riv
Outcome: Copy must be supplied for pipeline `CRM_CONFIG_MISSING` and `CRM_TENANT_NOT_FOUND` before that path is fixed. Support's audit-failure copy still needs approval under D-049. `CRM_CONFIG_MISSING` and `CRM_TENANT_NOT_FOUND` also have no catalog client copy for the already-fixed actions, but those actions currently use fallbacks. `CRM_WORKFLOW_FAILED` has copy, but it is automation-specific and unsuitable for a stage save.
Copy flags: No approved client copy exists in `ERROR_CATALOG` for `CRM_CONFIG_MISSING`, `CRM_TENANT_NOT_FOUND`, or `CRM_AUDIT_WRITE_FAILED`; support's provisional ticket copy is not approval.
Source: Review session 29 Nov 2026; `lib/errors/codes.ts`, `app/(client)/pipeline/actions.ts`, `components/client/PipelineBoard.tsx`, `lib/auth/session.ts`, `lib/auth/actions.ts`, `app/(client)/support/actions.ts`, `app/(client)/calendar/actions.ts`, `app/(client)/contacts/actions.ts`, `app/(client)/settings/actions.ts`, `app/booking/[slug]/actions.ts`, `lib/auth/membership-actions.ts`, `lib/theme/actions.ts`

---

ID: D-068
Date: 2026-11-29
Area: errors
Context: D-061, D-063 and D-064 found that each SQL function inserting its own audit row could fail without a health event; D-066 fixed only `set_tenant_theme`
Decision: Add one security-definer `public.audit_log_insert(...)` helper that performs the audit insert and re-raises `CRM_AUDIT_WRITE_FAILED` with the original message in `detail`. `set_tenant_theme`, `set_tenant_contact_deleted` and `restore_tenant_record` all call it. Add one `mapSqlAuditFailure` result mapper in `lib/db/audit.ts`; it detects the marker, builds the audit AppError with the tenant id, logs one health event, and returns the audit code. `setTenantTheme`, `setContactDeleted` and `restoreDeletedTenantRecord` use it. The contact action no longer logs the audit code a second time because the data layer already logged it.
Alternatives considered: Put a copy of the exception handler in each SQL function (rejected: three copies of the same guarantee and the next RPC would miss it); write the health event from PL/pgSQL (rejected: it splits logging between SQL and the app and skips the server console path); map the failure separately in each action (rejected: restore has no shared action helper and the three results would drift); match an `audit_log` string in arbitrary RPC errors (rejected: role and constraint failures can mention the same table).
Why: The SQL function is the only layer that knows which insert failed. A shared helper preserves that fact across the RPC boundary, while a shared mapper gives every path the same tenant-scoped health record and one logging decision. The helper runs inside the function's transaction, so a failure still rolls back the theme, contact or restore write.
Status: agent's call — pending riv
Outcome: `supabase/migrations/20261129000100_shared_audit_failure.sql` (shared helper and all three function replacements), `lib/db/audit.ts` (`mapSqlAuditFailure`), `lib/db/theme.ts`, `lib/db/contacts.ts` (`setContactDeleted` now takes the tenant id), `lib/db/deleted-records.ts`, `app/(client)/contacts/actions.ts` (does not double-log the audit code). Typecheck 0 on 29 Nov 2026. D-070 later confirmed the migration had been applied to dev; no live audit failure was exercised.
Copy flags: No new client copy. Theme and contact-delete client messages are unchanged. Restore's non-audit failures keep their existing message; an audit failure there now shows the existing `CRM_AUDIT_WRITE_FAILED` admin message instead of the misleading `CRM_DELETED_RECORD_NOT_FOUND`.
Source: Build session 29 Nov 2026; `rules.md` §9, D-061, D-063, D-064, D-066; `supabase/migrations/20261129000100_shared_audit_failure.sql`, `lib/db/audit.ts`, `lib/db/theme.ts`, `lib/db/contacts.ts`, `lib/db/deleted-records.ts`, `app/(client)/contacts/actions.ts`, `app/(admin)/admin/clients/actions.ts`

---

ID: D-069
Date: 2026-11-29
Area: security
Context: Assessment of enforcing the audit invariant at the database layer; no implementation in this session
Decision: Recommend the service-role-only version. Keep one security-definer write function, have all app writes call it through the service-role client, revoke table insert from `authenticated` and `service_role`, drop the direct-insert policy, and keep `select` for admin reads. Do this in two phases: add the RPC and switch the app first, then revoke direct insert after verification.
Alternatives considered: Grant the write function to `authenticated` so the current client-support path can call it with the user JWT (rejected: any signed-in client could forge audit rows for its own tenant, because the function cannot distinguish a server action from a direct RPC); keep client inserts under RLS (rejected: the only insert policy is admin-only, so client support audits already fail); have the SQL functions write the health event directly (rejected: splits logging and skips the server console); add a second service-role-only function alongside the shared insert helper (rejected: two privileged writers and a larger surface).
Why: The database is the only layer that can stop a future app path, a forgotten service-role call or a direct PostgREST insert from bypassing the audit table. Routing through one service-role function also fixes the current client-support audit gap without letting clients choose actor, role or tenant. The table owner and migrations can still write, so this is an application-role invariant, not an absolute database invariant.
Status: agent's call — pending riv
Outcome: No code or migration changed. Current facts: `authenticated` and `service_role` have `select, insert` on `audit_log`; the only insert policy is `audit_log_admin_insert` (`is_praxis_admin()`); `lib/db/audit.ts` is the only TS writer; support actions use the user client, so client support audits currently fail that policy. Plan: Phase 1 add one service-role write function returning the inserted row, switch `recordAudit` to the service-role RPC (including support, onboarding and OAuth), deploy and verify; Phase 2 revoke insert from `authenticated`, `service_role`, `anon` and `public`, drop `audit_log_admin_insert`, and verify direct inserts fail while all callers pass. Rollback is re-granting insert and recreating the policy; existing audit rows are untouched. Tests must cover client support, admin tenant/null audits, service-role onboarding/OAuth, forged tenant/actor rejection, direct insert denial, and exactly one health event on a forced audit failure.
Copy flags: No copy change; this is a security and data-access decision.
Source: Review session 29 Nov 2026; `supabase/migrations/20261127000000_initial_schema.sql`, `20261127000001_grants.sql`, `20261129000100_shared_audit_failure.sql`, `lib/db/audit.ts`, `app/(client)/support/actions.ts`, `lib/db/onboarding.ts`, `lib/oauth/callback.ts`

---

ID: D-070
Date: 2026-11-29
Area: database
Context: Verify which `set_tenant_contact_deleted` definition is live and whether `20261128001100_tenant_membership.sql` was applied, because both the 00600 and 01100 bodies contain the direct-audit-insert gap
Decision: Record only; no source or database change. The live dev database has the 00100 shared-audit definition, not the 00600 or 01100 body.
Alternatives considered: Trust the migration files' order (rejected: it cannot distinguish an applied migration from a repo-only one); trust the decision log's "not applied" note (rejected: direct live inspection disproves it); rely on a migration ledger (not available: the project has no `supabase_migrations.schema_migrations` table).
Why: The live function definition is the only evidence that closes the gap between what the repository says and what the database actually runs.
Status: agent's call — pending riv
Outcome: Direct query of the configured dev Postgres on 29 Nov 2026: `set_tenant_contact_deleted` uses `public.app_current_role()`, `public.app_current_tenant_id()` and `public.audit_log_insert`, and does not contain a direct `insert into public.audit_log`. `audit_log_insert` exists, is security definer, is owned by `postgres`, has the `CRM_AUDIT_WRITE_FAILED` marker, is executable by `service_role` but not `authenticated`. `set_tenant_theme` and `restore_tenant_record` also use the shared helper. 01100 is applied: `tenant_members` exists, `set_active_tenant(uuid)` exists, and `app_current_tenant_id()` reads `active_tenant_id`. The database has no project migration ledger, so this is live-schema evidence rather than a recorded version row. No live audit failure was exercised.
Copy flags: None.
Source: Verification session 29 Nov 2026; `supabase/migrations/20261128001100_tenant_membership.sql`, `20261129000100_shared_audit_failure.sql`, live `pg_proc`/`pg_get_functiondef` queries against the configured dev database

---

## Corrections

A correction records where a spec or a report now reads wrong. The spec wins; the agent does not edit spec files.

- `pr-axis-crm-platform-spec.md` §5 line 213 ("A user belongs to exactly one tenant") and §4.1 (`profiles` columns) are superseded by the tenant membership spec, approved 29 Nov 2026. The spec files still read the old model; Marcus updates them. Source: membership spec header, "Supersedes".
- `pr-axis-crm-admin-actions-spec.md` lines 65, 197, 199, 203 and 661 still describe suspension as an account-wide ban, including the confirm dialog and the toast wording. The code is membership-level (D-032) and now says the login loses access to this one business. The spec owner needs to approve the new wording and update those lines; the agent does not edit spec copy. Source: build session 29 Nov 2026; `supabase/migrations/20261128001200_membership_suspension.sql`; `components/admin/clients/admin-actions/UsersGroup.tsx`.
- `pr-axis-crm-toast-notification-spec.md` §6 has no rows for the User suspended and User unsuspended toasts, so their copy has no approved source; the old wording existed only in the admin-actions spec. Riv needs to add both rows before the copy is treated as final.
- The choose-business gate and its copy have no source in any spec; D-048 removed the suspended-business banner, so the gate wording needs riv's sign-off before it is treated as final. No spec sentence describes what the client sees when its active business becomes unusable.
- The support audit-failure copy has no approved source in `pr-axis-crm-support-ticketing-spec.md` or `pr-axis-crm-toast-notification-spec.md` §6. The provisional wording in D-049 needs riv's approval before it is treated as final.
- `20261128001200` did not backfill a legacy auth ban that had no `profiles.suspended_at`, so those memberships looked usable while sign-in was blocked. `20261129000000` now backfills every future `auth.users.banned_until` onto the login's memberships; the migration has not been applied to dev in this session.
- The platform settings refactor report claimed the Resend functions live in a file that does not exist. At the refactor they lived in `lib/providers/platform.ts`; the later OAuth commit `084ee99` extracted them into `lib/email/resend.ts`, which now exists and is imported by `platform.ts`. The decisions file spec §3 still says "no `lib/email/resend.ts`"; that wording is out of date at HEAD, though the original correction was right. Source: decisions file spec §3; `78f3ce2`, `084ee99`.
- The decisions file spec §2 preamble says "one codebase per client tenant". Platform spec §3 line 26 and line 67 say one codebase re-sold to many clients, each client a tenant inside the one app. The platform spec wins; this file's preamble follows it. Source: `pr-axis-crm-platform-spec.md` §3.
- `pr-axis-crm-platform-spec.md` §4.1 does not yet include `tenant_members` or `profiles.active_tenant_id`, which the membership model adds. Source: membership spec §3.

## Gaps

One line per thing that could not be sourced from the repo. Where the agent looked is named.

- Build reports are not in the repo. A search for build-report markdown returned none, so the per-fix Problem, Fix and Why for the commits whose subject is only "audited and fixed" (`6a58244`, `ae15300`, `9ca955a`, `a4319db`, `78f3ce2`) could not be reconstructed beyond file-level diffs. Fix-level entries appear only where the evidence exists.
- The push-identity decision is dated 25 Nov 2026, but the earliest commit in the repo is dated 28 Nov 2026. Whether the history was re-created or the dates are committer dates could not be verified from the repo. Source of the decision: decisions file spec §3.
- The OAuth spec, the n8n webhook settings spec, the platform settings refactor spec, the onboarding standalone spec and Marcus's master decisions file are not in this repo. The decisions sourced to them rest on the decisions file spec §3, not on the original documents.
- Module isolation batch G-094 to G-098: no commit message or report in the repo names those gate numbers. The only source is decisions file spec §3.
- Membership migrations `20261128001100` and `20261128001200` were applied to the dev database on 29 Nov 2026 through the IPv4 pooler (`aws-0-ap-southeast-1.pooler.supabase.com:5432`). The direct host in `DATABASE_URL` still publishes no A or AAAA record from this machine. Schema, function grants and RLS are proven by the throwaway two-business fixture; the admin suspend and unsuspend UI was exercised in a browser on 29 Nov 2026 (D-046). The client banner was exercised on 29 Nov 2026 (D-043).
- Strict audit failure paths (`CRM_AUDIT_WRITE_FAILED` from support actions, theme, OAuth connect and callback) were forced to fail in dev on 29 Nov 2026 through a temporary env-gated failure at `recordAudit`, removed afterwards. The support copy that resulted is pending riv's approval (D-049).
- Reset password and change email mail delivery is unverified: the test addresses use `example.com`, which has no mailbox. Supabase accepted the requests and the API changed the address, but no message was received.
- Meta Tech Provider registration, the n8n workflow import, and an end-to-end automation run have no evidence in the repo; each lives in an external portal or VM.
- The membership spec's gate 1 (live migration match plus a re-run no-op) could not run on this machine for the connection reason above; the migration exists and typechecks but is not proven applied.
- The decisions file spec §3 says the refactor created "no lib/email/resend.ts". At HEAD the file exists, added later by `084ee99`. The original correction was accurate for its commit; the spec sentence no longer describes HEAD (see D-016 and Corrections).
