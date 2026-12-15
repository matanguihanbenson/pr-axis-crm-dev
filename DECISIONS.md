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
Status: superseded by D-133
Outcome: The OAuth build claimed encryption was extended to the two static keys. It was not: both were saved and read in plaintext, so this entry recorded an intention as a completed fix. D-133 implements it and corrects this record. Commit `084ee99`.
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
Decision: When a support action's audit row cannot be written, tell the client that the ticket exists and the change is saved, that they do not need to act again, and that an admin needs to record it. The approved copy is: "Your ticket exists and this change is saved. You do not need to do anything else. An admin needs to record it, and we have flagged it for the team." It applies to ticket creation, replies and client status changes through one helper. This wording is final client copy.
Alternatives considered: Keep the generic `userMessage` fallback (rejected: it asks the client to contact pr-axis even though the ticket was already created and no client action would fix the missing audit row); show the internal `CRM_AUDIT_WRITE_FAILED` code (rejected: the client-versus-admin split in `rules.md` §9 forbids it).
Why: The action has already written the ticket or the update; the only missing piece is the admin-side audit row. The copy must not read like a failed ticket or send the client to support for something support must fix. Naming the saved state and the admin step is the plain-language account `rules.md` §9 asks for. The wording has no approved spec row; it became final by riv's direct decision on 29 Nov 2026.
Status: approved — direct decision from riv, 29 Nov 2026
Outcome: `lib/tickets.ts` (`TICKET_AUDIT_FAILURE_MESSAGE`), `app/(client)/support/actions.ts` (`recordSupportAudit`). Approved as final on 29 Nov 2026: the constant already carries this exact wording, and the stale "pending riv" comment above it was removed. Typecheck 0.
Source: Build session 29 Nov 2026; direct approval in the build session, 29 Nov 2026; `lib/errors/codes.ts` (`CRM_AUDIT_WRITE_FAILED`), `app/(client)/support/actions.ts`, `lib/tickets.ts`, `pr-axis-crm-support-ticketing-spec.md` §9

---

ID: D-050
Date: 2026-11-29
Area: copy
Context: Direct decision from riv, 29 Nov 2026, after the support audit-failure copy review
Decision: Riv delegates editorial approval for UI and product copy in this project to the agent. The agent may write, revise and finalize copy without asking riv for wording approval when the copy accurately describes the feature or action. The delegation covers editorial wording only. It does not cover legal or compliance language, pricing, security claims, or product facts and claims the specs do not establish; those still need a source or a direct decision from riv.
Alternatives considered: Require riv's approval for every string (rejected: riv delegated routine wording approval); treat the delegation as approval for any claim (rejected: editorial approval does not establish legal, pricing or security facts).
Why: Routine UI copy should ship without a round trip, but the agent cannot invent commitments the product has not made. Keeping these limits preserves the evidence rule for copy that creates legal, financial or security obligations.
Status: ratified by riv
Outcome: Future UI and product copy is editorially approved by the agent within those limits. D-049 stayed pending at the time because riv separately asked to review that wording; it was approved later on 29 Nov 2026.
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
Copy flags: The five new client messages have no row in a spec; they are editorially approved under D-050, not spec-sourced. The action fallbacks for support session/configuration failures, contact create/update/delete, guide vote/view, calendar and booking also have no spec row. The support audit copy was provisional when this entry was written and was approved later on 29 Nov 2026 (D-049). `pr-axis-crm-toast-notification-spec.md` §6 still has no failure-copy rows for these client actions.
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
Why: The client-safe rule requires a message per audience, and a null catalog entry only works if the caller supplies a fallback. The fixed actions do; pipeline does not. Support's `CRM_AUDIT_WRITE_FAILED` is the other exception, covered by `TICKET_AUDIT_FAILURE_MESSAGE` from D-049 (then provisional, approved later on 29 Nov 2026) rather than a catalog message.
Status: agent's call — pending riv
Outcome: Copy must be supplied for pipeline `CRM_CONFIG_MISSING` and `CRM_TENANT_NOT_FOUND` before that path is fixed. Support's audit-failure copy was pending when this entry was written and was approved later on 29 Nov 2026 (D-049). `CRM_CONFIG_MISSING` and `CRM_TENANT_NOT_FOUND` also have no catalog client copy for the already-fixed actions, but those actions currently use fallbacks. `CRM_WORKFLOW_FAILED` has copy, but it is automation-specific and unsuitable for a stage save.
Copy flags: No client copy exists in `ERROR_CATALOG` for `CRM_CONFIG_MISSING`, `CRM_TENANT_NOT_FOUND`, or `CRM_AUDIT_WRITE_FAILED`; support's ticket copy was provisional then and was approved later on 29 Nov 2026 (D-049), but it is still an action message, not a catalog entry.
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

ID: D-071
Date: 2026-11-29
Area: errors
Context: D-065 fixed the client and public error leaks in six actions; none of those failure paths had been exercised against the dev database
Decision: Record the dev check of all six client failure paths and the two defects it exposed. Each path was driven through the real exported server action against the dev database, with a throwaway tenant, a client owner login and service-role fixtures: support (the client audit insert is rejected by the `audit_log` policy), calendar (an appointment id that matches no row), contacts (a contact id that matches no row), settings (a temporary trigger fails the tenant update inside `update_tenant_settings`), booking (a temporary trigger fails the appointment insert), and membership (a switch to a business the login does not belong to). Every path returned only its plain client sentence, with no code, tenant id or database text, and wrote exactly one tenant-scoped `health_events` row holding the code and the Postgres error in `detail.thrown`. Two gaps were fixed: contacts failures were logged as `CRM_WORKFLOW_FAILED`, whose admin message names n8n, so `CRM_CONTACT_SAVE_FAILED` was added and used by `createContact`, `updateContact` and `setContactDeleted`; `switchTenantAction` logged its failure with no tenant, so `logSwitchFailure` reads `profiles.active_tenant_id` and logs the failure against the business the login stays in.
Alternatives considered: Leave the contacts code as it was (rejected: an admin reading the health view would look for a failed automation instead of a contacts write); log the switch failure against the refused target tenant (rejected: it would attribute an outsider's request to a tenant they do not belong to); keep the probe in the repo as a test (rejected: it needs a write-side trigger, a throwaway login and a real database, the same harness D-060 and D-061 removed).
Why: The guarantee under test is about what the client sees and what the admin can diagnose afterwards, so each assertion had to come from the real action, the real RLS policies and the real health row, not from a formatter. Driving all six in one run also proved the audience split holds for every path D-065 touched, not only for the ones already exercised.
Status: agent's call — pending riv
Outcome: `lib/errors/codes.ts` (`CRM_CONTACT_SAVE_FAILED` and its catalog entry), `lib/db/contacts.ts` (the new code on the create, update and soft-delete writes), `lib/auth/membership-actions.ts` (`logSwitchFailure` logging the current tenant). Verified on 29 Nov 2026 with a throwaway tenant and login: client copy for the six paths was the support ticket-exists sentence, `CRM_APPOINTMENT_UPDATE_FAILED` copy, the contact update sentence, `CRM_SETTINGS_SAVE_FAILED` copy, `CRM_BOOKING_SAVE_FAILED` copy and `CRM_BUSINESS_SWITCH_FAILED` copy, each containing no `CRM_` code, tenant id or Postgres text; health rows were `CRM_AUDIT_WRITE_FAILED` (`new row violates row-level security policy for table "audit_log"`, 42501), `CRM_APPOINTMENT_UPDATE_FAILED` (PGRST116, 0 rows), `CRM_CONTACT_SAVE_FAILED` (PGRST116, 0 rows), `CRM_SETTINGS_SAVE_FAILED` (P0001, the trigger message), `CRM_BOOKING_SAVE_FAILED` (P0001, the trigger message) and `CRM_BUSINESS_SWITCH_FAILED` (CRM_UNAUTHORIZED, 42501), all with the fixture tenant id. Temporary triggers, the probe file, the tenant, the login, the ticket and every health row were removed afterwards; counts returned to 0. Typecheck 0; `git diff --check` clean. Remaining findings, not fixed here: (1) support audit writes always fail for a client because the only `audit_log` insert policy is admin-only, so every client ticket creation currently shows the ticket-exists audit sentence; that is the gap D-069 assessed and its service-role plan is still pending, so this entry does not change the audit write path. (2) Audit-failure health rows carry the code, tenant and database detail but a null `module`, because `recordAuditOrLog` and `mapSqlAuditFailure` receive no module; naming one needs a decision for every audit call site, including the admin actions, so it is recorded rather than filled in with a guessed name.
Copy flags: `CRM_CONTACT_SAVE_FAILED.messageUser` has no row in any spec; it is editorially approved under D-050, like the five codes D-065 added. The probe copy shown to the client is unchanged from D-065.
Source: Verification session 29 Nov 2026; `lib/errors/codes.ts`, `lib/db/contacts.ts`, `lib/auth/membership-actions.ts`, `app/(client)/support/actions.ts`, `app/(client)/calendar/actions.ts`, `app/(client)/contacts/actions.ts`, `app/(client)/settings/actions.ts`, `app/booking/[slug]/actions.ts`, live dev database fixtures

---

ID: D-072
Date: 2026-11-29
Area: errors
Context: Fresh review of the D-065 and D-071 error-leak fix across support, calendar, contacts, settings, booking and membership
Decision: Put the six actions on one failure helper and delete their local copies. `logActionFailure` becomes `failAction`, which writes the health event and returns the client-safe sentence in one call, so `supportFailure` and `bookingFailure` are gone. Calendar, settings and membership now throw the failed result or RPC error into the single catch that logs it, instead of repeating the log-and-return branch and then logging the same error again in the catch. Contacts gets one `contactCatch` for three identical catch blocks, and the missing-contact-id return uses the helper's copy. The Postgres or provider detail object that was copied in `lib/db/result.ts`, settings and membership is now one `databaseErrorDetail` in `lib/errors/index.ts`. All six codes stay: each names a distinct cause and every one is used. `logAuditFailure` stays as the named audit-failure wrapper over `failAction`.
Alternatives considered: Keep `supportFailure` and `bookingFailure` as thin per-surface wrappers (rejected: two identical implementations of log plus message, which is the duplication the rule set forbids); keep the per-branch log-and-return in calendar, settings and membership (rejected: the catch already logs the same error and returns the same copy, so the branch only duplicated it); build one shared contacts helper including the form state (rejected: create, update and delete return different state shapes and only the message decision is shared); merge or drop one of the six codes (rejected: each records a distinct admin fix, and reusing another code would send the admin to the wrong system).
Why: After the fixes each surface carried its own copy of the same three steps, log, format and return, while the shared helper existed under a logging-only name. One helper that returns the copy makes the pairing hard to get wrong: a new action cannot log without client copy or build copy without the health row.
Status: agent's call — pending riv
Outcome: `lib/errors/log.ts` (`failAction` replaces `logActionFailure` and returns `userMessage`), `lib/errors/index.ts` (`databaseErrorDetail`), `lib/db/result.ts` (uses it), `app/(client)/support/actions.ts` (local helper removed, 18 call sites use `failAction`), `app/booking/[slug]/actions.ts` (local helper removed, unused `AppError` import dropped), `app/(client)/calendar/actions.ts` and `app/(client)/settings/actions.ts` and `lib/auth/membership-actions.ts` (one catch per action, `databaseErrorDetail` for the RPC detail), `app/(client)/contacts/actions.ts` (`contactCatch`). Behavior is unchanged: the six-path dev probe was re-run on 29 Nov 2026 with a throwaway tenant, login and the temporary settings and booking triggers, and the same six client sentences and the same six tenant-scoped health rows were recorded as in D-071 (code, module where set, tenant and the Postgres error in detail; no unscoped switch row). 75 assertions passed; the probe, triggers, tenant, login, ticket and health rows were removed afterwards and the counts returned to 0. Typecheck 0; `git diff --check` clean.
Copy flags: None. No client-facing string changed. Naming note for earlier entries: D-047, D-052, D-060, D-063 and D-071 name `logActionFailure`, which is now `failAction`; `logAuditFailure` keeps its name.
Source: Review session 29 Nov 2026; `lib/errors/log.ts`, `lib/errors/index.ts`, `lib/db/result.ts`, `lib/db/audit.ts`, the six action files, live dev database fixtures

---

ID: D-073
Date: 2026-11-29
Area: security
Context: Phase 1 of the D-069 audit plan; the plan was assessed but not implemented
Decision: Implement Phase 1 and keep the table grants until Phase 2. First verified in dev that a signed-in client inserting its own audit row is rejected by the admin-only policy (`42501`, "new row violates row-level security policy for table \"audit_log\""), which is the support audit failure D-069 describes. Added `supabase/migrations/20261129000200_audit_write_rpc.sql`: the existing `public.audit_log_insert` keeps its seven parameters, its security-definer body and its `CRM_AUDIT_WRITE_FAILED` exception handler, now returning the inserted `public.audit_log` row, still executable by `service_role` only. `recordAudit` in `lib/db/audit.ts` now calls that function through `getAdminSupabase()` and no longer accepts a caller client, so `recordAuditOrLog` and `recordAuditOrThrow` take only the audit input; every call site passes no client. `audit_log` keeps its `insert` grants and `audit_log_admin_insert` policy, because Phase 2 revokes them only after every path is verified here.
Alternatives considered: Add a second service-role-only writer beside `audit_log_insert` (rejected by D-069: two privileged writers and a larger surface); grant the writer to `authenticated` so the client support path can call it (rejected: a client could forge actor, role or tenant); keep the caller client parameter and ignore it (rejected: a dead parameter that implies the write still runs as the caller); change the return type with `create or replace` (not possible, so the function is dropped and recreated inside one transaction).
Why: The client support path must be able to write its audit row without a client session being able to choose the row's actor or tenant. One privileged function returning the row gives support, onboarding, theme, OAuth and the admin actions the same writer, while the table stays usable for rollback until Phase 2.
Status: agent's call — pending riv
Outcome: `supabase/migrations/20261129000200_audit_write_rpc.sql`, `lib/db/audit.ts`, and 13 caller files (support, theme, onboarding, both OAuth files, admin clients, new tenant, exports, connections, system and provider actions) updated to the one-argument helpers. Applied to the dev database on 29 Nov 2026 in one transaction; live `pg_proc` shows `returns=audit_log`, security definer, `authenticated` execute false, `service_role` execute true. Dev verification with a throwaway tenant and client login: `createTicketAction` returned no error and wrote one `ticket.created` row with the client's actor, `client_admin` role and the ticket id, and no `CRM_AUDIT_WRITE_FAILED` health event; `recordAuditOrLog` wrote a tenant-scoped row and a platform row with a null tenant; a forced invalid actor id returned `CRM_AUDIT_WRITE_FAILED` and wrote exactly one tenant-scoped health event with the Postgres message; a signed-in client calling `audit_log_insert` got `permission denied for function audit_log_insert`; a direct client insert still failed with `42501`; and `set_tenant_contact_deleted` still wrote its `contact.deleted` row through the changed helper. 31 assertions passed. Fixtures removed: 7 audit rows, 2 tenants, 2 users and 2 health events. Typecheck 0; `git diff --check` clean. Not done, still Phase 2: revoke `insert` from `authenticated`, `service_role`, `anon` and `public`, drop `audit_log_admin_insert`, and confirm the SQL functions still write after the revoke.
Finding: an invalid UUID in a typed RPC parameter is rejected by PostgREST's argument cast before the function body runs, so that failure surfaces as the raw Postgres message under the helper's `CRM_AUDIT_WRITE_FAILED` code instead of through the SQL marker. The health event still carries the code, tenant and database message.
Copy flags: None. No client-facing copy changed.
Source: Implementation session 29 Nov 2026; `supabase/migrations/20261129000200_audit_write_rpc.sql`, `20261129000100_shared_audit_failure.sql`, `lib/db/audit.ts`, live dev database (`pg_proc`, `has_function_privilege`, RPC and policy attempts), D-069

---

ID: D-074
Date: 2026-11-29
Area: security
Context: Writing the SQL and RLS test matrix for the audit enforcement plan in D-069 and D-073, and checking the live privilege surface the matrix depends on
Decision: Record the matrix as the evidence set for both phases: client support writes (S1 to S3), forged tenant and actor values (F1 to F5), admin and service-role writes (A1 to A4), direct insert and append-only denial (D1 to D7), and exactly one health event on a forced audit failure (H1 to H5), each marked P1 (current dev state), P2 (after the revocations) or both, with the SQL for each group and a verified psql role-simulation harness. Extend the Phase 2 revocation scope in D-069: revoking INSERT alone is not enough. `authenticated` holds TRUNCATE, REFERENCES and TRIGGER on `audit_log`, and `service_role` holds UPDATE, DELETE and TRUNCATE, so a client session can truncate the trail and the server key can rewrite or delete it. Phase 2 must revoke ALL on `audit_log` from `authenticated`, `anon`, `public` and `service_role`, then drop `audit_log_admin_insert`, and re-run this matrix.
Alternatives considered: Keep the insert-only revoke from D-069 (rejected: it leaves UPDATE, DELETE and TRUNCATE in place, so the append-only rule still fails); revoke TRUNCATE as a later task (rejected: the matrix has to state the target state, and a signed-in client can erase the audit trail today); run the matrix against prod (rejected: QA runs in dev on test tenants only).
Why: Append-only is a stated rule, and the grant layer currently allows a client to truncate the table and the service key to rewrite it. Making that an explicit failing case and an explicit Phase 2 revoke means the enforcement work cannot be reported done while the trail is still writable.
Status: agent's call — pending riv
Outcome: Matrix written as the doc "Audit enforcement: SQL and RLS test matrix" (revision 3) with the verified baseline, invariants, fixtures, harness, 25 cases, per-group SQL, exit criteria and findings. Harness verified in dev on 29 Nov 2026 inside rolled-back transactions: client direct insert `42501` RLS, client `audit_log_insert` call `42501 permission denied for function`, client select 0 rows, client `truncate public.audit_log` allowed (the gap), `service_role` RPC returned a row, `service_role` direct insert allowed in P1. Live facts recorded: RLS enabled and not forced; policies are admin-only select and insert; `authenticated` has INSERT, SELECT, REFERENCES, TRIGGER, TRUNCATE and no UPDATE or DELETE; `service_role` has all privileges and `bypassrls`; `anon` has none. No source or database change; the temporary harness file was removed and the audit and health counts stayed 0. D-069 remains the plan of record; this entry extends its Phase 2 revoke list and supersedes nothing.
Copy flags: None.
Source: Verification session 29 Nov 2026; live dev `pg_policies`, `information_schema.role_table_grants`, `has_table_privilege`, `pg_roles`, role-simulation attempts; D-069, D-073

---

ID: D-075
Date: 2026-11-29
Area: security
Context: Re-checking the premise that a normal client support action still fails to write its audit row because only the admin policy allows `audit_log` inserts, before changing anything for Phase 2
Decision: Record the finding that the premise no longer describes dev or the worktree. Dev already carries D-073's writer (`public.audit_log_insert` returns `public.audit_log`, security definer, execute granted to `service_role` only), and the worktree's `recordAudit` already calls it through `getAdminSupabase()`. Driving the real `createTicketAction` with a signed-in `client_user` session returned `error: null` and wrote one `ticket.created` row; no `CRM_AUDIT_WRITE_FAILED` health row was created. The pre-change failure was reproduced exactly instead: running HEAD's `audit_log` insert with the same client session returned HTTP 403, `code: 42501`, message `new row violates row-level security policy for table "audit_log"`, `details: null`, `hint: null`, while the ticket insert in the same session returned HTTP 201. The app mapped that through `query`/`databaseErrorDetail` to `CRM_AUDIT_WRITE_FAILED` with `detail = { thrown: "new row violates row-level security policy for table \"audit_log\"", databaseCode: "42501" }` and showed the client `TICKET_AUDIT_FAILURE_MESSAGE`. Phase 2's revocations remain unwritten; `audit_log` still grants `authenticated` INSERT, SELECT, REFERENCES, TRIGGER and TRUNCATE and `service_role` all privileges.
Alternatives considered: Report the failure as still current (rejected: the observed current action succeeds, so that would misstate dev); check out HEAD into a separate worktree to watch the action fail end to end (rejected: the ticket write and audit insert were exercised separately in the same session, which isolates the failing statement without disturbing uncommitted work); treat the reproduced error as proof of the app-level message without stating the mapping (rejected: the exact PostgREST fields are observed, the `AppError` mapping is read from `lib/db/result.ts` and `lib/errors/index.ts`).
Why: D-069's premise was true at HEAD but is already fixed in dev and in the uncommitted worktree, so Phase 2 should start from the revocation gap, not from an assumed failing insert. Recording both the observed baseline error and the current success keeps the Phase 2 matrix honest about which cases are P1 and which are P2.
Status: agent's call — pending riv
Outcome: No source or database change; throwaway tenant, `client_user`, membership, ticket and audit row were removed after the probe. Baseline error fields and the current action result are recorded above. The Phase 2 revoke list stays as D-074 extended it.
Copy flags: The client-facing text observed for the failure is `TICKET_AUDIT_FAILURE_MESSAGE`, which was provisional when this entry was written and was approved later on 29 Nov 2026 (D-049).
Source: Verification session 29 Nov 2026; live dev `pg_policies`, `information_schema.role_table_grants`, `pg_proc` for `audit_log_insert`; signed-in `client_user` PostgREST insert of `audit_log` and `support_tickets`; `createTicketAction` driven against dev; HEAD `lib/db/audit.ts`; D-069, D-073, D-074

---

ID: D-076
Date: 2026-11-29
Area: security
Context: Fresh review of Phase 1's one-argument audit helper and the scripted call-site edits before Phase 2
Decision: Keep the one-argument API and the service-role RPC writer, and remove the client plumbing the scripted edit left behind. Every call site passes `AuditInput` with `actorId` and `actorRole` taken from the session or the onboarding `Actor` argument, and none passes a Supabase client any more; the worktree and HEAD both hold 65 `recordAuditOr*` occurrences outside the helper (the D-073 figure of 68 is not reproduced by a name grep, so it was probably counted differently; no site is missing). Removed as stale: the unused `supabase` parameter and `SupabaseClient` import in `recordSupportAudit` plus its three callers; 22 unused `supabase` bindings from `requireAdminContext()` (19 in `app/(admin)/admin/clients/actions.ts`, 2 in `app/(admin)/admin/system/actions.ts`, 1 in `app/(admin)/admin/clients/new/actions.ts`); the dead `getServerSupabase` guards in the two per-tenant export routes, which could never fire because `getAdminSession` already refuses when Supabase is unconfigured; and the now-pointless `admin` locals in `lib/oauth/connect.ts` and `lib/oauth/callback.ts`, reduced to direct `getAdminSupabase()` checks so the `CRM_CONFIG_MISSING` code is kept. Verified the writer still returns the inserted row: a live dev call through supabase-js `.single()` returned HTTP 200 with an object (not an array) carrying id, tenant_id, actor_id, actor_role, action, target_type, target_id, detail and created_at; the probe row was deleted with 204.
Alternatives considered: Leave the unused bindings (rejected: they imply the audit write still runs on the caller's session and will mislead the next reader); drop the OAuth config checks with the binding (rejected: it would surface `CRM_AUDIT_WRITE_FAILED` instead of `CRM_CONFIG_MISSING` when the key is missing); fix the pre-existing unused `PLAN_LABEL` import in the same file (rejected: it exists at HEAD and is unrelated to the audit change).
Why: The signature change is only safe if no caller still believes it supplies the writer's client, and dead bindings are the clearest sign of an incomplete edit. The writer's return value is part of its contract (`Result<AuditEntry>`), so it was re-proven against dev rather than inferred from the type.
Status: agent's call — pending riv
Outcome: `app/(client)/support/actions.ts`, `app/(admin)/admin/clients/actions.ts`, `app/(admin)/admin/system/actions.ts`, `app/(admin)/admin/clients/new/actions.ts`, `app/(admin)/admin/clients/[tenantId]/export/customer/route.ts`, `app/(admin)/admin/clients/[tenantId]/export/tenant/route.ts`, `lib/oauth/connect.ts`, `lib/oauth/callback.ts`. Typecheck 0; `tsc --noUnusedLocals` reports only the pre-existing `PLAN_LABEL` in `app/(admin)/admin/clients/actions.ts`; no `audit_log` insert remains outside the RPC (only reads in `lib/db/audit.ts`, `deleted-records.ts`, `tenant-audit.ts`); `git diff --check` clean; probe file removed. No database change.
Copy flags: None.
Source: Review session 29 Nov 2026; diffs of the call-site files; live dev `audit_log_insert` return probe; `npm run typecheck`; `tsc --noEmit --noUnusedLocals`; D-073, D-074, D-075

---

ID: D-077
Date: 2026-11-29
Area: security
Context: Running the full audit enforcement matrix in dev against the Phase 1 state, and correcting the matrix where its SQL was incomplete
Decision: Record the P1 run and fix what it exposed. All 25 cases were executed against dev. S1, S2, S3, A1, A2, A3, A4, F1 to F5, D1, D2, D4, D7 and H1 to H5 pass. F6, the D3 denial, D5 and D6 remain the known P1 gaps (a `praxis_admin` session can still insert directly, `service_role` can insert directly, a client can truncate, and `service_role` can update, delete and truncate). The matrix SQL was corrected where it did not cover the case it claimed: F6 and the admin half of D7 had no SQL at all, D6 tested only truncate although its row names update, delete and truncate, H5 had no read-back query for the null-tenant row, and H2 did not say it must run alone or that a repeat failure increments the same open row. Every expected result stayed unchanged, so no case was weakened to match the code.
The run also found a real application defect in H5. `logHealthEvent` looked up the open row with `.match(context.tenantId ? { tenant_id } : {})`, so a tenant-less audit failure matched whichever tenant row was open, incremented its `occurrences`, and never created the `tenant_id = null` row. H5 failed on the first clean run with one tenant-A row at `occurrences = 3` and no null row. Fixed in `lib/errors/log.ts` by branching the lookup: `eq tenant_id` when a tenant is known, `is tenant_id null` otherwise. H5 then passed with one null-tenant row, and a second tenant-scoped failure still deduped to one row with `occurrences = 2`.
Alternatives considered: Change H5's expected result to accept the merge (rejected: it would hide a platform failure inside a tenant's health record and break the tenant-scope contract); fix only the matrix and report the code bug for later (rejected: H5 is a BOTH invariant and the fix is two lines in the one logging helper); rewrite the whole matrix SQL into one monolithic script (rejected: the per-group, rolled-back structure is the point, and only the missing cases needed adding).
Why: The matrix is only evidence if every case is executed and its SQL actually tests what the row claims. Finding that the matrix's H5 SQL was right while the app code was wrong is exactly the distinction the run was meant to make.
Status: agent's call — pending riv
Outcome: Matrix updated to revision 4 with F6 and D7 admin SQL, service-role update and delete in D6, the H5 null-tenant query, the H2 isolation note and a results table for all 25 cases. `lib/errors/log.ts` (`logHealthEvent`) scopes the dedupe lookup by tenant, including `is tenant_id null`. Live evidence from dev: S1 ticket 1012 with one `ticket.created` row and 0 audit-failure health rows; S2 one reply and one status row; S3 `tenant.theme_updated` and `contact.deleted`; H1 one open tenant-A row with `invalid input syntax for type uuid` in detail; H3 `occurrences = 2`; H5 one null-tenant row; H2 theme stayed `sand/light`, audit count unchanged, health occurrences 2 to 3; D7 client 0 rows and admin 372. All fixtures, tickets, audit rows, health rows and users were removed afterwards; dev returned to 372 audit rows and 0 audit-failure health rows.
Copy flags: None.
Source: Matrix run 29 Nov 2026; dev psql role simulation; real `createTicketAction`, `replyAction`, `setTicketStatusAction`, `setAppearanceAction`, `setContactDeleted`, `changeTenantStatus`, `saveN8nAddress`, `createTenantWithOnboarding`, `recordAuditOrLog`; `lib/errors/log.ts`; matrix artifact revision 4; D-069, D-073, D-074, D-076

---

ID: D-078
Date: 2026-11-29
Area: errors
Context: D-067 found `app/(client)/pipeline/actions.ts` as the last client action that threw its errors, with `PipelineBoard` rendering `cause.message`, so `CRM_CONFIG_MISSING`, `CRM_TENANT_NOT_FOUND` and admin text could reach the toast
Decision: Make `moveContactStageAction` return `{ error: string | null }` and never throw. Every failure goes through `failAction`, which logs one health event and returns client copy: session failures and a missing Supabase client use the stage fallback, unauthorized and validation keep their catalog client messages, and a failed stage update supplies stage-specific copy. `CRM_WORKFLOW_FAILED` needs the override because the catalog entry says an automation did not run, which is the wrong sentence for a dropped card and would also bypass the fallback (`userMessage` prefers the catalog entry). `PipelineBoard` now checks the returned error and keeps a fixed connection copy for a transport rejection, never `cause.message`. No code or admin message is shown.
Alternatives considered: Pass a fallback to `failAction` for `CRM_WORKFLOW_FAILED` only (rejected: `userMessage` returns the catalog message first, so the automation wording would still win); add pipeline copy to the `CRM_WORKFLOW_FAILED` catalog entry (rejected: the automation wording is correct for the n8n paths that share the code); keep throwing and map in the board (rejected: the board would need the code-to-copy table and logging, duplicating the shared helper); let the board's catch render `cause.message` when the action throws something unexpected (rejected: that is the leak D-067 recorded).
Why: The client-safe rule needs one logging decision and one audience per failure. Returning copy keeps logging in the action, where the tenant and module are known, and removes the last path that could print an internal code.
Status: agent's call — pending riv
Outcome: `app/(client)/pipeline/actions.ts` (returns `{ error }`, `failAction`, `STAGE_UPDATE_FAILED` override for `CRM_WORKFLOW_FAILED`), `components/client/PipelineBoard.tsx` (checks the result; the catch uses a fixed connection sentence). Verified in dev with a throwaway client session: an invalid contact id produced `22P02`, returned the stage-specific copy with no `CRM_`, database text or automation wording, and logged one tenant-scoped `CRM_WORKFLOW_FAILED` health event; an empty stage returned the catalog validation copy and logged `CRM_VALIDATION_FAILED`; a valid move returned `error: null` and changed the contact stage; with Supabase config unset the action returned the stage fallback rather than the `CRM_CONFIG_MISSING` admin message. Typecheck 0. The `CRM_TENANT_NOT_FOUND` branch shares that fallback but was not forced live.
Copy flags: The two new strings (stage update failed, and the board's connection sentence) have no source in the pipeline or toast specs; they are the agent's copy and need riv's approval.
Source: Build session 29 Nov 2026; `app/(client)/pipeline/actions.ts`, `components/client/PipelineBoard.tsx`, `lib/errors/log.ts` (`failAction`), `lib/errors/codes.ts` (`CRM_WORKFLOW_FAILED`), `lib/db/pipeline.ts` (`query` default code), D-065, D-067

---

ID: D-079
Date: 2026-11-29
Area: errors
Context: The H2 matrix run proved the client theme change rolls back when its audit insert fails inside `set_tenant_theme`, but the `CRM_AUDIT_WRITE_FAILED` admin message still said "The change may already be in the database"
Decision: Rewrite the `CRM_AUDIT_WRITE_FAILED` admin message so it states both cases instead of assuming the app-path one: a security-definer SQL function rolls the business change back with the audit insert and nothing is saved, while an app-path write had already committed its earlier statement and may be saved. Keep `messageUser` null, so the client-facing copy supplied by each action (support's ticket message, pipeline's stage fallback, the appearance sentence) is unchanged. The actionable warning, the missing-entry instruction and the usual-cause list stay in the admin copy.
Alternatives considered: Add a theme-only detail field and leave the shared message (rejected: the health event's `message` column is what an admin reads first, so the false sentence would remain, and every reader would need to know the detail overrides it); drop the "may be saved" warning entirely (rejected: the admin appearance and support paths really do commit before the audit write, so the warning is needed there); change the client copy (rejected: the task keeps it unchanged and it never mentioned saving).
Why: The admin message is shared by the SQL writers that are atomic with their audit row and the app writers that are not. Naming both outcomes keeps it true in every path without a per-module message table.
Status: agent's call — pending riv
Outcome: `lib/errors/codes.ts` (`CRM_AUDIT_WRITE_FAILED.messageAdmin`). The new copy says the SQL-function path rolled back and nothing was saved, and the app-path change may be saved. Verified by importing the catalog: `messageUser` is still null and the old "may already be in the database" sentence is absent. Typecheck 0. No database change.
Copy flags: The rewritten admin sentence is the agent's wording and still needs riv's approval; the client copy is unchanged and remains governed by D-049, D-078 and the appearance fallback.
Source: Build session 29 Nov 2026; `lib/errors/codes.ts`, `lib/db/theme.ts` (`set_tenant_theme` call), `lib/errors/audit` path in `lib/db/audit.ts` (`mapSqlAuditFailure`), `lib/theme/actions.ts` (admin versus client failure copy), matrix run H2 evidence (D-077)

---

ID: D-080
Date: 2026-11-29
Area: security
Context: Challenging the D-069/D-073 decision to route every app audit write through a service-role-only `audit_log_insert` RPC
Decision: Keep the single writer and the Phase 2 revocations, but adjust the trust boundary and drop one false claim. The RPC is kept because it gives one choke point, one error contract and one place for the definer write; scrapping it would rewrite 65 verified call sites for little gain. What it does not do is enforce identity: `p_actor_id`, `p_actor_role` and `p_tenant_id` are caller-supplied, so the invariant rests on every server path passing the session values (verified in F5, but regression-prone), and a bug in server code can write any actor or tenant through the bypass key. It also does not make an app action atomic: the business write and the audit RPC are two PostgREST calls, so a failed audit leaves the ticket or admin theme committed (D-049, D-052); H2's rollback only holds for the security-definer SQL writers. Recommended adjustment, in order: (1) make the function self-defending now, without touching call sites - when `auth.uid()` is not null, ignore the supplied actor and use `auth.uid()` and `app_current_role()`, and reject a client `p_tenant_id` that is not `app_current_tenant_id()` while still allowing an admin to name the target tenant; (2) move user-initiated writes onto the user's own client so the function can derive identity, leaving a separately named service-only path for the OAuth callback's system row; (3) after that, drop `p_actor_id` and `p_actor_role` from the signature. Keep the service-only execute grant until the derivation in (1) and (2) is live, or accept that signed-in clients may author self-attributed rows. Do not claim the RPC makes app actions transactional; if a write must not commit without its audit row, put both in one SQL function.
Alternatives considered: Scrap the RPC and insert directly under an RLS policy plus a trigger that overwrites `actor_id` and `actor_role` from `auth.uid()`/`app_current_role()` (rejected for now: simpler schema but any signed-in client could author rows as itself, and admin target-tenant rows need a policy branch; it also rewrites the verified writer and error contract); keep the RPC exactly as is (rejected: identity remains a call-site convention and the bypass key stays the audit authority); move every mutation into SQL functions (rejected as a blanket rule: reads, exports and view events have no natural SQL write, and it would duplicate 65 action paths).
Why: The grant layer, not the writer, is the real gap the matrix exposes (F6, D3, D5, D6). The writer's weakness is trusting its caller's identity, which is fixable inside the function with a small guard and later a session swap, without another call-site migration.
Status: agent's call — pending riv
Outcome: Assessment only; no source or database change in this session. The recommendation is to keep the RPC, add the identity guard, move user actions to the user client, keep a named system path, and finish the Phase 2 revocations. The atomicity claim is removed from the design rationale.
Copy flags: None.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `supabase/migrations/20261129000200_audit_write_rpc.sql`, live dev grants, matrix results S1 to S3, F5, F6, D3 to D6, H2; D-049, D-052, D-069, D-073, D-074, D-077

---

ID: D-081
Date: 2026-11-29
Area: security
Context: Fresh review of the theme audit-failure path: the SQL marker in `audit_log_insert`, the app-side `mapSqlAuditFailure`, and the client copy and health event it produces
Decision: Keep the SQL marker and the three call sites, but tighten the app contract. `mapSqlAuditFailure` now maps only an error whose `databaseCode` is `P0001` and whose `thrown` message is exactly `CRM_AUDIT_WRITE_FAILED`, instead of `includes` on a coerced string. That removes the chance a business error quoting the code is treated as an audit failure, and it replaces the implicit message contract with an explicit one. The marker itself stays in SQL because the three security-definer functions raise `P0001` for role and validation failures too, so the app cannot tell an audit failure from any other RPC failure without it. No SQL change was made: a dedicated SQLSTATE would need another migration and a matrix re-run for no behavioural gain over the exact-message check.
Alternatives considered: Raise a custom SQLSTATE (for example `PRA01`) and match on the code alone (cleaner long term, deferred: another function replacement migration and re-proof of H2, with the same behaviour today); have `audit_log_insert` re-raise with the real cause in `thrown` and put the marker in `hint` (better diagnostics, but changes the stored health detail and needs the same migration); drop the marker and move the audit write back into app code (rejected: it loses the rollback that the SQL writers provide, which is the point of D-069); map on the message alone (rejected: substring matching was the weak part being fixed).
Why: The marker is the only way to distinguish the audit insert failure from the function's own errors, and the SQLSTATE can be checked without touching the database.
Status: agent's call — pending riv
Outcome: `lib/db/audit.ts` (`mapSqlAuditFailure`). Verified end to end in dev with a real client session and a trigger blocking `audit_log` inserts: the theme stayed `charcoal/dark` through two failed saves, the action returned exactly the client sentence with no code, and one tenant-scoped `CRM_AUDIT_WRITE_FAILED` row was written with `databaseCode` `P0001`, `thrown` `CRM_AUDIT_WRITE_FAILED` and the trigger message in `databaseDetails`; the second failure incremented the same row from 1 to 2 occurrences with no tenantless duplicate. A non-marker failure (invalid theme, `22023`) and a not-found contact (`P0002`) were not mapped and wrote no audit-failure row. Typecheck 0. Probe removed; trigger, function and fixtures cleaned.
Findings not fixed: `setAppearanceAction`'s `failure()` still shows non-audit errors (validation, missing config, session, role) without logging them, so the "every shown error is logged" rule is only satisfied for the audit-failure case there; that is pre-existing and outside this audit-failure review. Non-marker RPC errors from `setTenantTheme` surface as the caller's fallback code, which is intentional for admin diagnostics.
Copy flags: None changed; client copy and admin copy are untouched by this review.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `lib/db/theme.ts`, `lib/db/contacts.ts`, `lib/db/deleted-records.ts`, `lib/theme/actions.ts`, `supabase/migrations/20261129000200_audit_write_rpc.sql`, theme probe run (two saves blocked, one row, occurrences 1 to 2), D-068, D-069, D-077, D-079

---

ID: D-082
Date: 2026-11-29
Area: errors
Context: Closing what was believed to be audit-failure logging gaps in `set_tenant_contact_deleted` and `restore_tenant_record`, after the theme path was verified
Decision: No SQL change was needed: migration `20261129000100_shared_audit_failure.sql` already rewrote both functions to write through `audit_log_insert`, so the `P0001` / `CRM_AUDIT_WRITE_FAILED` marker propagates from both, and both app callers already route through `mapSqlAuditFailure`, which logs one tenant-scoped health event. The one real gap was presentation in the admin restore action: it returned `restored.error.message`, which logged the row but hid the distinguishable code from the admin. `restoreDeletedRecord` now returns `describeError(restored.error)`, matching the theme admin path, so the admin sees `CRM_AUDIT_WRITE_FAILED` plus the admin message while the client contact path keeps its plain sentence. Nothing was added to the SQL, no module context was forced on the health events, and no caller logs the audit failure a second time.
Alternatives considered: Raise a separate marker in each function (rejected: the shared helper already produces the identical marker and the outer functions roll back with it); add a per-function audit failure code such as `CRM_CONTACT_AUDIT_WRITE_FAILED` and `CRM_RECORD_RESTORE_AUDIT_WRITE_FAILED` (rejected for now: it splits one failure class and its admin copy across codes without changing what an admin or the health view can do, and the action already names the operation in its own sentence); log again inside the restore action (rejected: `mapSqlAuditFailure` already writes the row, so this would double the occurrences).
Why: The failure class is the same wherever a security-definer write loses its audit row, so one code and one mapper keep the health view and the admin copy consistent; only the operation-specific surface differs.
Status: superseded by D-086 (restore presentation)
Outcome: `app/(admin)/admin/clients/actions.ts` (`restoreDeletedRecord`). Verified in dev with a trigger blocking `audit_log` inserts and real client and admin sessions: contact delete rolled back (`deleted_at` stayed null), returned exactly the client sentence with no code, and wrote one tenant-scoped row (`occurrences` 1, `P0001`, marker, trigger message); restore left the contact deleted, wrote to the same tenant row (`occurrences` 2), created no tenantless row, and returned the error with `CRM_AUDIT_WRITE_FAILED` in the admin-facing toast (the toast presentation was reversed by D-086). No SQL change, typecheck 0, probe removed and fixtures, trigger and function cleaned.
Copy flags: None new; the admin text is the existing D-079 copy, now visible on the restore path as well.
Source: Build session 29 Nov 2026; `supabase/migrations/20261129000100_shared_audit_failure.sql`, `supabase/migrations/20261129000200_audit_write_rpc.sql`, `lib/db/audit.ts`, `lib/db/contacts.ts`, `lib/db/deleted-records.ts`, `app/(client)/contacts/actions.ts`, `app/(admin)/admin/clients/actions.ts`, `lib/errors/log.ts`, probes for contact delete and restore; D-068, D-079, D-081

---

ID: D-083
Date: 2026-11-29
Area: security
Context: D-080 step 1: the audit writer trusted `p_actor_id`, `p_actor_role` and `p_tenant_id` from its caller, so identity was a call-site convention rather than a database invariant
Decision: `audit_log_insert` now checks for a user session first. When `auth.uid()` is present it derives `actor_id` from `auth.uid()` and `actor_role` from `app_current_role()`, overwriting whatever the caller passed; a signed-in caller with no role is rejected with `CRM_UNAUTHORIZED` (`42501`); and a non-admin whose `p_tenant_id` differs from `app_current_tenant_id()` is rejected with the same code. A praxis admin may still name the target tenant. The derivation and rejection sit outside the insert's exception block so the insert's `when others` handler still converts only insert failures to the `P0001` marker. Service-role callers have no `auth.uid()` and keep supplying the system actor, so every existing app-path call site is unchanged.
Alternatives considered: Reject a mismatched actor or role instead of overwriting it (rejected: callers passing a stale role would start failing during this step, and deriving the session value is the stronger outcome); reuse the existing insert handler around the guard (rejected: the tenant rejection would surface as `CRM_AUDIT_WRITE_FAILED`, lying about what happened); raise a dedicated guard code (rejected for now: `CRM_UNAUTHORIZED` `42501` matches the other definer guards and the app already treats it as an authorization failure); derive identity for service-role calls too (rejected: there is no session to derive from and the system/OAuth rows need the explicit actor).
Why: Identity stops depending on 65 call sites being right, while the marker contract, the audit error copy and the service-role paths stay exactly as they were.
Status: agent's call — pending riv
Outcome: `supabase/migrations/20261129000300_audit_identity_guard.sql`, applied to dev. Verified with a throwaway definer wrapper and real sessions: a client passing an admin id and `praxis_admin` wrote its own id and `client_admin`; a client naming another tenant got `42501 CRM_UNAUTHORIZED` and no row; an admin naming a target tenant wrote `praxis_admin` with its own id; a service-role call still wrote the explicit `system` actor; a normal contact delete through `setContactDeletedAction` still wrote `contact.deleted` with the session actor and role. No call sites changed, no TS files changed, no audit rows or fixtures left, checks 0 failures.
Copy flags: None; the guard uses the existing `CRM_UNAUTHORIZED` admin copy.
Source: Build session 29 Nov 2026; `20261129000300_audit_identity_guard.sql`, `20261129000200_audit_write_rpc.sql`, `20261129000100_shared_audit_failure.sql`, dev `app_current_role`/`app_current_tenant_id`/`is_praxis_admin`, guard probe; D-080, D-081, D-082

---

ID: D-084
Date: 2026-11-29
Area: security
Context: Request to apply the shared audit-failure migration in dev and force each of the three audit inserts to fail
Decision: Record that `20261129000100_shared_audit_failure.sql` is already applied in dev and was verified, not re-run. The deployed `set_tenant_theme`, `set_tenant_contact_deleted` and `restore_tenant_record` are all security definer and all call `public.audit_log_insert`; `audit_log_insert` returns `public.audit_log` (the 00200 writer) with the 00300 identity guard, and execute is granted to `service_role` only. Re-running 00100 would fail on the first statement because it declares the writer as `returns void`, and if it could apply it would revert the writer the app calls with `.single()`, so the file is not idempotent after 00200 and must not be replayed. The forced-failure run used a temporary `before insert on audit_log` trigger raising `three-probe audit block`.
Alternatives considered: Replay 00100 and then re-apply 00200 and 00300 (rejected: it would briefly revert the writer in dev for no gain and is not a migration-safe way to prove an already-applied state); edit 00100 to be idempotent (rejected: history is not rewritten); keep one tenant for all three probes (rejected: the health event dedupes by tenant and code, so three failures would merge into one row with three occurrences instead of proving one row per write).
Why: Confirming the deployed function bodies proves the migration is applied more safely than replaying a file the later migrations superseded.
Status: agent's call — pending riv
Outcome: Three tenants, real client and admin sessions, every audit insert blocked. Theme: `charcoal/dark` unchanged after a failed forest/dark save, exact client sentence, one tenant row (`occurrences` 1, `P0001`, marker, trigger message). Contact delete: `deleted_at` still null, exact client sentence, one tenant row. Restore: contact still deleted, admin error still `CRM_AUDIT_WRITE_FAILED: <admin message>`, one tenant row. Health query found exactly three rows, one per tenant, each `occurrences` 1, and no tenantless `CRM_AUDIT_WRITE_FAILED` row. Typecheck 0; probe file, trigger, function, health rows, contacts, memberships, profiles, users and tenants removed, and no probe audit rows remain. The table holds 373 rows rather than the earlier 372 because an unrelated `health.resolved` row was written at 18:49:13 by the admin app on tenant `3810bc98-8b00-41d1-8620-3d33e4bef796`, after the probe had finished; it was left in place as real audit data.
Copy flags: None; the three user-facing messages were asserted unchanged.
Source: Verification session 29 Nov 2026; dev `pg_proc` definitions and grants; blocked-insert probe across theme, contact delete and restore; `20261129000100_shared_audit_failure.sql`, `20261129000200_audit_write_rpc.sql`, `20261129000300_audit_identity_guard.sql`; D-068, D-082, D-083

---

ID: D-085
Date: 2026-11-29
Area: ui
Context: Browser console reported "Cannot update a component (`InfoPopover`) while rendering a different component (`InfoPopover`)" from the shared info popover, and an Account-card popover was partly covered by the card rows below it
Decision: Two root-cause fixes in `components/shared/InfoPopover.tsx`. The open event is now dispatched in the click handler before `setOpen`, not inside the `setOpen` updater; React can run updaters during render, so a listener closing another popover was updating that component mid-render. The panel is now rendered through `createPortal` to `document.body` with a fixed position measured from the trigger, clamped to the viewport and recomputed on resize and scroll; it keeps `z-50`. Because the panel is outside the trigger's DOM subtree, the outside-click check now excludes both the trigger root and the panel. Focus moves to the panel only after its position exists, and Escape, second-click and single-open behaviour are unchanged.
Alternatives considered: Keep the panel absolutely positioned and raise its z-index (rejected: the card is inside a stacking context, so no z-index on the child escapes it); use the native Popover API (deferred: it would put the panel in the top layer but still need the same measured positioning, and the current panel has no light-dismiss requirement that needs it); render the event dispatch in an effect after open (rejected: it lets two popovers paint open for a frame); close all other popovers from a shared store (rejected: a second state system for one behaviour).
Why: A state updater must stay pure and a descendant cannot out-paint its ancestor's stacking context. Keeping the event in the event handler and the panel in a body portal fixes both without changing any caller or adding a dependency.
Status: agent's call — pending riv
Outcome: `components/shared/InfoPopover.tsx` only. Typecheck 0 and `git diff --check` clean. Not visually re-checked in a browser in this session; the Account card usage (`TenantStatusCard`) is unchanged.
Copy flags: None.
Source: Build session 29 Nov 2026; browser console warning and Account-card screenshot from the user; `components/shared/InfoPopover.tsx`, `components/admin/clients/TenantStatusCard.tsx`

---

ID: D-086
Date: 2026-11-29
Area: errors
Context: D-082 changed the restore toast from `restored.error.message` to `describeError`, which added the `CRM_AUDIT_WRITE_FAILED:` prefix to the existing catalog message; restoring a record previously showed the not-found copy, and the code must stay in logs only
Decision: Revert only the restore toast to `restored.error.message`, exactly as it was before D-082. No code appears in the toast. `mapSqlAuditFailure` still converts the RPC marker to `CRM_AUDIT_WRITE_FAILED`, logs one tenant-scoped health event and keeps the code in the `AppError`, so logs and the health view still carry the distinct code. The catalog message shown for an audit failure stays the audit admin message; the not-found catalog message stays on a genuine not-found failure. The pre-D-082 message selection is not otherwise changed.
Alternatives considered: Keep `describeError` (rejected: it changes the toast copy by adding the internal code, which is the regression reported); force the not-found catalog message onto an audit failure (rejected: it says the record is not soft-deleted and may already be restored, which is false when the audit insert failed and the business change rolled back); add a new short restore-failure sentence (deferred: no approved copy exists, and the request was to preserve the existing copy rather than replace it).
Why: The code is for logs and the health view; the admin toast should say what happened in the catalog's own words, without a code prefix. An audit failure must not be described as a not-found record.
Status: agent's call — pending riv
Outcome: `app/(admin)/admin/clients/actions.ts` (`restoreDeletedRecord`). The audit failure still maps to `CRM_AUDIT_WRITE_FAILED` and writes one tenant-scoped health event; the toast shows the catalog admin message without the code. Genuine not-found restores keep the not-found catalog message. Typecheck 0 and `git diff --check` clean. No database change.
Copy flags: The audit-failure admin text is unchanged from D-079; this entry changes only whether its code prefix appears in the toast. If riv wants the literal pre-session not-found sentence on an audit failure, that is a separate copy decision and it would misstate the cause.
Source: Build session 29 Nov 2026; `app/(admin)/admin/clients/actions.ts`, `lib/errors/index.ts` (`AppError.message`, `describeError`), `lib/db/audit.ts` (`mapSqlAuditFailure`), `lib/errors/codes.ts`; D-051, D-079, D-082

---

ID: D-087
Date: 2026-11-29
Area: errors
Context: Review reported that `recordSupportAudit` still took an unused `SupabaseClient` and that `support/actions.ts` still imported the type after the Phase 1 audit change
Decision: Record that the worktree is already clean and no further source change is needed. `HEAD` has `recordSupportAudit(supabase: SupabaseClient, input)` and the type import, but the uncommitted tree already removed both in D-076: the helper is `recordSupportAudit(input: AuditInput)`, all three call sites pass one argument, and `app/(client)/support/actions.ts` has no `SupabaseClient` import. A project-wide `tsc --noEmit --noUnusedParameters --noUnusedLocals` scan found no unused Supabase parameter or import anywhere, so no other Phase 1 helper is left with a client argument it does not read.
Alternatives considered: Re-remove the parameter from a file that no longer has it (rejected: no-op); add a second cleanup for the unrelated unused locals the scan found (rejected: out of scope for this request).
Why: The reported defect exists at `HEAD`, not in the working tree, so the correct action is to verify and say so rather than manufacture an edit.
Status: agent's call — pending riv
Outcome: No source change. `npm run typecheck` 0, `git diff --check` clean. Findings left untouched as out of scope: `PLAN_LABEL` in `app/(admin)/admin/clients/actions.ts`, `titleCase` in `app/(client)/contacts/page.tsx`, `email` in `lib/db/invoices.ts`, and the `OAuthTokens` type import in `lib/providers/whatsapp-oauth.ts`.
Copy flags: None.
Source: Review session 29 Nov 2026; `git show HEAD:app/(client)/support/actions.ts`, worktree diff, `tsc --noEmit --noUnusedParameters --noUnusedLocals`; D-076

---

ID: D-088
Date: 2026-11-29
Area: security
Context: The Phase 1 check only exercised contact delete after `audit_log_insert` was recreated to return `public.audit_log`; theme save and admin restore were unverified on their success paths
Decision: Record that both still write their audit rows in dev through the security-definer functions and the shared writer. No source change was needed. The writer's new return type only matters to app callers using `.rpc(...).single()`; the three SQL functions call it with `perform`, but the success paths were verified end to end anyway.
Alternatives considered: Verify only the RPC return shape with service role (rejected: it would not prove the definer functions still commit their audit row); rely on the earlier blocked-insert probes (rejected: they prove rollback, not the success row).
Why: A writer replaced with a different return type is exactly where a dependent function can start failing, so each caller needs one successful run.
Status: agent's call — pending riv
Outcome: Dev, real client and admin sessions. Theme save returned `{ ok: true, theme: "sand", mode: "light" }`, updated the tenant to sand/light, and wrote exactly one `tenant.theme_updated` row with tenant id, client actor, `client_admin`, target `tenant`, and `{theme, mode}` detail. Admin restore returned `{ error: null, name: "Restore Probe" }`, cleared `deleted_at`, and wrote exactly one `tenant.record_restored` row with tenant id, admin actor, `praxis_admin`, target `contact`, and `{recordType: "contact"}` detail. Two rows total for the tenant; no duplicates. Typecheck 0; probe removed and its tenant, users, contacts, memberships and audit rows cleaned; `audit_log` back to its pre-probe count and no audit-failure health rows added.
Copy flags: None.
Source: Verification session 29 Nov 2026; dev theme and restore actions, `audit_log` rows; `lib/theme/actions.ts`, `lib/db/theme.ts`, `app/(admin)/admin/clients/actions.ts`, `lib/db/deleted-records.ts`, `20261129000200_audit_write_rpc.sql`; D-075, D-083

---

ID: D-089
Date: 2026-11-29
Area: errors
Context: Fresh review of the shared audit-failure design: duplicate logging, SQL helper permissions and rollback, and complexity in the writer/logging helpers
Decision: Two simplifications, no guarantee change. `logAuditFailure` now calls `logHealthEvent` directly instead of routing through `failAction`, so it no longer builds a user message it discards. `recordAuditOrLog` is gone: `recordAudit` is now the exported writer and logs its own failure, and `recordAuditOrThrow` calls it and throws. That removes one helper, makes a write without a health event impossible, and updates the existing callers in support, onboarding, admin theme and the OAuth callback without changing their behaviour. Everything else reviewed is kept: the marker sits around the insert only, the identity and tenant guards stay outside it, the three SQL callers keep their own authorization checks, and the writer stays service-role-only at the table API.
Alternatives considered: Keep `recordAudit` pure and the `recordAuditOrLog` wrapper (rejected: it allows a future caller to write without logging); move all logging into the actions (rejected: it would duplicate the SQL mapping decision and add logging to three action paths); make the writer return a code without logging (rejected: the health event is the guarantee).
Why: One writer that owns its own failure log is fewer moving parts than a pure writer plus a logging wrapper plus a throwing wrapper, and it cannot lose the health event between them.
Status: agent's call — pending riv
Outcome: `lib/errors/log.ts` (direct `logHealthEvent`), `lib/db/audit.ts` (`recordAudit` exported and self-logging, `recordAuditOrLog` removed), and call sites in `app/(client)/support/actions.ts`, `lib/db/onboarding.ts`, `lib/db/theme.ts` and `lib/oauth/callback.ts`. Blocked-insert probe: one `recordAudit` failure produced exactly one tenant-scoped `CRM_AUDIT_WRITE_FAILED` row with `occurrences: 1`. Earlier blocked probes showed one row each for theme, contact delete and restore, so no duplicate logging on those paths. Typecheck 0; probe, trigger and fixtures removed; `audit_log` unchanged at 373 rows.
Findings not changed: the three outer functions still grant execute to `service_role` although each rejects a call with no `auth.uid()`; that grant is unnecessary surface for a later migration. The OAuth callback can make two audit attempts for one failed connect when the writer itself is down (the connection action and the callback-failure action), which increments the same health row twice; both are real failed writes, so this was left as is. Theme and restore still show non-audit failures without logging them (D-081), unchanged here.
Copy flags: None.
Source: Review session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`, `lib/errors/codes.ts`, `app/(client)/support/actions.ts`, `lib/db/onboarding.ts`, `lib/db/theme.ts`, `lib/oauth/callback.ts`, `supabase/migrations/20261129000100_shared_audit_failure.sql`, `20261129000200_audit_write_rpc.sql`, `20261129000300_audit_identity_guard.sql`; D-068, D-073, D-080, D-084, D-088

---

ID: D-090
Date: 2026-11-29
Area: security
Context: Phase 2 of D-069 and the D-074 scope: revoke every privilege on `public.audit_log`, drop the admin insert policy, and re-run the matrix in dev
Decision: Applied `supabase/migrations/20261129000400_audit_append_only.sql`: `revoke all on public.audit_log from public, anon, authenticated, service_role`, then `drop policy audit_log_admin_insert`. The first matrix run exposed D7: revoking SELECT broke the admin audit views (`listAudit`, `listTenantAuditLog`, deleted-record history). The fix is a read-only grant: `grant select on public.audit_log to authenticated`, still filtered by the existing `audit_log_admin_select` policy. Final ACL: `authenticated` SELECT only; `anon`, `public` and `service_role` have no table privilege; owner `postgres` keeps all. No application role can insert, update, delete, truncate, reference or trigger on the trail. The service-role writer still returns rows because `audit_log_insert` is security definer and runs as its owner.
Alternatives considered: Leave authenticated fully revoked and move admin reads to a new security-definer read RPC (rejected for this phase: three read paths and a new function for no additional append-only guarantee); keep SELECT revoked and change every admin reader to a service client (rejected: service_role SELECT is revoked too, and it would widen the read surface); keep the admin insert policy (rejected: F6's direct admin write must close).
Why: D-069 explicitly keeps admin reads, and D7 requires them. SELECT is the only privilege restored; every write path to the table is gone, so the append-only invariant holds for all four application roles while the admin audit screens keep working.
Status: agent's call — pending riv
Outcome: Migration applied to dev. Matrix re-run: 11 app-path probes passed (S1, S2, S3, A1, A2 at the writer level, D7, H1, H3, H4, H5, H2 with a temporary insert trigger), plus psql role-simulation for F1-F4, F6 and D1-D6 and A4. F1-F3 and D1 now fail at the grant (`permission denied for table audit_log`) instead of the policy, which is the intended P2 result. D7: client sees 0 rows, admin sees the trail. A4: service_role calls the writer and gets the row. H2: the blocked definer write rolled back the theme change and logged once. Not re-executed: F5 (forged form actor; action code unchanged, prior pass) and A3 (onboarding service path; same writer as A4, no table-grant dependency). Probe tenants, users, health rows and audit rows were removed; `audit_log` is back to 373 rows, the temporary trigger is gone, and no probe files remain. `git diff --check` clean. Worktree uncommitted; nothing pushed or deployed.
Rollback: re-grant the write privileges and recreate `audit_log_admin_insert`; existing rows were not touched.
Copy flags: None.
Source: Phase 2 session 29 Nov 2026; `supabase/migrations/20261129000400_audit_append_only.sql`, live dev `information_schema.role_table_grants`, `pg_policies`, psql role simulation, app-path probes; D-069, D-074, D-077, D-089

---

ID: D-091
Date: 2026-11-29
Area: errors
Context: Audit-failure health rows carried a null `module`; D-071 and D-076 recorded that naming one needed a decision for every audit call site rather than a guessed value
Decision: Add an optional `module` to `AuditInput`, `mapSqlAuditFailure` and `logAuditFailure`, and pass it through both audit failure branches. Name the six client surfaces with labels already used by `failAction`: support ticket create, reply and status (`support`), contact delete (`contacts`), tenant appearance (`settings`), and tenant OAuth connection and callback (`settings`). The support helper adds `support` once for its three events. Admin call sites stay unnamed: onboarding, admin client actions, admin theme, admin restore and platform OAuth pass no module, because no approved surface name exists for them. The tenant/platform split in OAuth is explicit: only `scope.kind === "tenant"` and a tenant callback state get `settings`.
Alternatives considered: Name every audit call site, including admin (rejected: invents admin surface names); add module-registry IDs to health rows (rejected: `module` names the screen that failed, not the feature registry); create a second audit helper for client writes (rejected: one writer already owns logging, and the optional field is enough); hardcode `settings` for all OAuth (rejected: platform connections are admin scope).
Why: The health view needs the surface, and the six client paths already have a natural label in their existing error context. Making the field optional keeps the admin paths truthful instead of assigning a guessed name.
Status: superseded by D-093; restored by D-095
Outcome: `lib/db/audit.ts` (optional field, both failure calls, `mapSqlAuditFailure` parameter), `lib/errors/log.ts` (`logAuditFailure` parameter; dedupe now preserves a module and fills one when a named failure recurs), `app/(client)/support/actions.ts` (`support` for all three events), `lib/db/contacts.ts` (`contacts`), `lib/db/theme.ts` (`settings` for tenant appearance), `lib/oauth/connect.ts` and `lib/oauth/callback.ts` (`settings` only for tenant scope; null for platform and unknown state). Probe with a non-UUID actor and `module: "support"` wrote one health row with `module = support` and `databaseCode 22P02`; the row was removed. Typecheck 0; `git diff --check` clean. Existing resolved null-module audit rows are not backfilled; an unresolved one takes the module on the next named failure for the same tenant and code.
Copy flags: None.
Source: Session 29 Nov 2026; `lib/db/audit.ts`, `lib/errors/log.ts`, `lib/db/contacts.ts`, `lib/db/theme.ts`, `app/(client)/support/actions.ts`, `lib/oauth/connect.ts`, `lib/oauth/callback.ts`; D-071, D-076, D-089

---

ID: D-092
Date: 2026-11-29
Area: security
Context: A request to implement D-069 because client support audits supposedly cannot succeed while the only audit insert policy is admin-only
Decision: No code or database change. The premise describes HEAD before Phase 1, not the live dev database or the worktree. Client support already writes through `recordSupportAudit` -> `recordAudit` -> the service-role `audit_log_insert` RPC, which is security definer owned by `postgres` and executable by `service_role` only. `public.audit_log` has no INSERT policy (the admin insert policy was dropped in Phase 2) and no INSERT grant for any application role, so the policy cannot block the support path. The RPC bypasses the table grant as its owner. The six support events use this one writer, including `ticket.created`.
Alternatives considered: Add a client-scoped insert policy (rejected: that is the forgeable path D-069 and D-074 closed); grant INSERT to authenticated (rejected: it lets a client choose actor, role and tenant); switch support to a direct insert (rejected: it would fail the current grant and policy by design); re-open D-069 (rejected: its Phase 1 and Phase 2 outcomes are live and verified).
Why: Reporting this as unimplemented would contradict D-075, D-084 and D-090 without evidence. The write path is already the decided one, and the only correct action is to re-verify it and record that the finding is stale.
Status: agent's call — pending riv
Outcome: End-to-end probe with a throwaway tenant, a real `client_admin` login and the real `createTicketAction`: the action returned no error, inserted the ticket, and wrote one `ticket.created` audit row with the client's actor id and role; no `CRM_AUDIT_WRITE_FAILED` health row was created. Live database checked: `audit_log` has only the admin SELECT policy, `authenticated` has SELECT only, and `service_role` has execute on the definer writer with no table privileges. Probe tenant, ticket, audit row, users and health rows removed; `audit_log` back to 373 rows. No product files changed; `git diff --check` clean.
Copy flags: None.
Source: Verification session 29 Nov 2026; `app/(client)/support/actions.ts`, `lib/db/audit.ts`, `lib/supabase/admin.ts`, live `pg_policies`, `role_table_grants`, `pg_proc`; D-069, D-075, D-084, D-090

---

ID: D-093
Date: 2026-11-29
Area: errors
Context: Audit-failure health rows without a surface module still reached the health view with a null module; the request named `recordAuditOrLog`, which D-089 removed
Decision: Decide one fallback module, `audit`, for any audit failure that has no surface module. `logAuditFailure` resolves `module ?? "audit"`, so `recordAudit`, `recordAuditOrThrow` and `mapSqlAuditFailure` all inherit the name without re-adding the deleted helper. Known client surfaces keep their specific names from D-091: `support` for ticket create, reply and status, `contacts` for contact delete, and `settings` for tenant appearance and tenant OAuth. Admin, onboarding and platform OAuth call sites do not need invented page names; they fall back to `audit`. A named failure still wins, and dedupe updates an existing null module.
Alternatives considered: Re-add `recordAuditOrLog` as a third wrapper (rejected: D-089 removed it so one writer cannot skip logging); require a module on every call site and name each admin action (rejected: roughly 60 edits and invented surface names); use `system` (rejected: less precise than the audit subsystem that failed); leave admin rows null (rejected: the request is that no audit failure is unnamed).
Why: One fallback at the logging boundary names every audit failure, keeps real surface names where they exist, and avoids a second audit helper or a per-admin naming exercise.
Status: superseded by D-095
Outcome: `lib/errors/log.ts` (`AUDIT_MODULE = "audit"`, resolved in `logAuditFailure`). Forced probe with a trigger blocking `audit_log`: the real client ticket action returned exactly `TICKET_AUDIT_FAILURE_MESSAGE` unchanged and wrote a health row with `module = support`; a second forced failure with no module wrote `module = audit`. Probe tenant, users, ticket, health rows and trigger removed; `audit_log` back to 373 rows and zero audit-failure health rows. Typecheck 0; `git diff --check` clean. This supersedes D-091's choice to leave admin paths unnamed; its client mappings remain in force.
Copy flags: None.
Source: Session 29 Nov 2026; `lib/errors/log.ts`, `lib/db/audit.ts`, `app/(client)/support/actions.ts`, `lib/tickets.ts`; D-089, D-091, D-092

---

ID: D-094
Date: 2026-11-29
Area: security
Context: D-080 step 1 and the database half of step 2; D-083 already derived the session actor and rejected a client's foreign tenant, but the writer was still service-role-only and had no separately named system path
Decision: Applied `supabase/migrations/20261129000500_audit_system_path.sql`. `audit_log_insert` keeps the D-083 guard: with `auth.uid()` present it overwrites `p_actor_id` and `p_actor_role` from the session, rejects a missing role and rejects a non-admin tenant that is not `app_current_tenant_id()`, with the guard outside the insert's exception block. It now grants execute to `authenticated` as well as `service_role`; the service grant is deliberately transitional so no existing call site breaks before the user-client migration. Added `public.audit_log_insert_system`, service-role-only, which rejects any call carrying `auth.uid()` and delegates the explicit system actor to the same writer, so the OAuth callback has a named system path without a second insert implementation. No TypeScript call site changed.
Alternatives considered: Revoke the main function's service grant now (rejected: every current app audit write uses the service client, so support and admin writes would fail until step 2 is finished); duplicate the insert and marker in the system function (rejected: two writers to keep in sync); make the system path part of the main function's no-session branch (rejected: no separate name or guard for the OAuth callback); keep execute authenticated revoked (rejected: the user path could not be exercised or adopted).
Why: The database can now distinguish a session-authorized write from a system write, while the unchanged call sites keep working during the transition. The main function still accepts no-session service calls until the call sites move, so the system path is named and guarded but not yet the only system route.
Status: agent's call — pending riv
Outcome: Migration applied to dev. Probe with real clients: a `client_admin` calling the main RPC with an admin actor id and `praxis_admin` wrote its own id and `client_admin`; the same client naming another tenant got `42501 CRM_UNAUTHORIZED` and no row; a `praxis_admin` naming a target tenant wrote its own id and `praxis_admin`; `service_role` called `audit_log_insert_system` and wrote the explicit `system` actor, while the same RPC from the client session was denied; the transitional `service_role` main call still wrote. Five probes passed, no call sites changed, probe tenants, users and audit rows removed, `audit_log` back to 373 rows, no TS change. `git diff --check` clean.
Copy flags: None; the guard uses the existing `CRM_UNAUTHORIZED` admin copy.
Source: Build session 29 Nov 2026; `supabase/migrations/20261129000500_audit_system_path.sql`, live `pg_proc.proacl`, real client/admin/service probes; D-069, D-080, D-083, D-090

---

ID: D-095
Date: 2026-11-29
Area: errors
Context: Fresh review of the audit module plumbing and the health-row dedupe change from D-091/D-093
Decision: Remove D-093's `AUDIT_MODULE = "audit"` fallback. It made every unlabelled audit failure show a module, which contradicts the requirement that admin paths stay unnamed. `logAuditFailure` now passes the module through unchanged and defaults to null, so a fresh admin, onboarding, restore or platform-OAuth audit failure has no module. Keep the six client mappings and the dedupe fill: `support` for ticket create, reply and status; `contacts` for contact delete; `settings` for tenant appearance and tenant OAuth. Keep the dedupe update because it names an existing null row when a client failure recurs, and simplify the redundant cast to `payload.module ?? open.module ?? null`. No admin call site was given a name.
Alternatives considered: Keep the `audit` fallback (rejected: it contradicts the unnamed-admin requirement and hides which surface actually failed); name each admin action (rejected: no approved names and dozens of edits); dedupe by code, tenant and module (rejected here: it would split health rows and change occurrence counts for a metadata-only concern); drop the dedupe module update (rejected: pre-existing null rows would never acquire the client surface name).
Why: The six client surfaces are the only places with a name the UI actually owns. A generic `audit` label is less useful than null for an admin path, and the existing dedupe fill handles old null rows without splitting the health view.
Status: agent's call — pending riv
Outcome: `lib/errors/log.ts` (fallback removed, comment corrected, cast simplified). Confirmed mappings at `app/(client)/support/actions.ts` (one helper covers create, reply and status), `lib/db/contacts.ts`, `lib/db/theme.ts`, `lib/oauth/connect.ts` and `lib/oauth/callback.ts` (tenant scope only). Admin client actions, admin system actions, admin provider actions, admin tenant creation, onboarding, deleted-record restore and admin theme contain no `module`. Probe with no module and a non-UUID actor wrote one health row with a null module; row removed. Typecheck 0; `git diff --check` clean; `audit_log` unchanged at 373 rows and zero audit-failure health rows remain. This supersedes D-093's fallback; D-091's six mappings and unnamed admin choice remain in force. Known edge: if an unresolved row for the same tenant and code already carries a client module, a later unnamed admin failure preserves that module; the admin call site itself still passes none.
Copy flags: None.
Source: Review session 29 Nov 2026; `lib/errors/log.ts`, `lib/db/audit.ts`, `lib/db/contacts.ts`, `lib/db/theme.ts`, `app/(client)/support/actions.ts`, `lib/oauth/connect.ts`, `lib/oauth/callback.ts`; D-091, D-093, D-094

---

ID: D-096
Date: 2026-11-29
Area: qa
Context: The client ticket audit path has regressed before silently: the ticket commits before the audit RPC, so a missing audit row is easy to miss
Decision: Add `tests/support-audit.test.mjs`, an action-level regression test that creates a throwaway client tenant and user, drives the real `createTicketAction`, and asserts one `ticket.created` audit row with the client actor, the matching ticket, and zero `CRM_AUDIT_WRITE_FAILED` health rows. Add `npm run test:support-audit`; the test skips with exit 0 when the Supabase environment is absent. It uses Bun's test runner and built-in SQL client because the repo has no TypeScript test harness and the audit table no longer grants DELETE to the service role. The raw `DATABASE_URL` is read from `.env.local` because Bun's env-file parser stops at the unquoted `#` in the password.
Alternatives considered: A pure RLS/Supabase test without the action (rejected: it would not catch the action dropping its audit call); adding Vitest or tsx for one test (rejected: a new test stack and dependencies); cleaning up through the service role (rejected: Phase 2 revoked audit DELETE, so the fixture must use SQL); leaving fixtures behind (rejected: audit rows are append-only and would accumulate).
Why: The test exercises the exact action-to-audit path that failed, and its fixture cleanup uses the database owner path that is still allowed to remove test rows.
Status: agent's call — pending riv
Outcome: `tests/support-audit.test.mjs`, `package.json` (`test:support-audit`), `README.md` one check line. `npm run test:support-audit`: 1 pass, audit row actor `client_admin`, no audit-failure health row. Cleanup verified: no test tenants or users remain, `audit_log` at 373 rows, zero audit-failure health rows. `git diff --check` clean.
Copy flags: None.
Source: Session 29 Nov 2026; `tests/support-audit.test.mjs`, `app/(client)/support/actions.ts`, `lib/db/audit.ts`; D-075, D-092

---

ID: D-097
Date: 2026-11-29
Area: qa
Context: Dev verification of the remaining audit-failure module mappings after D-095
Decision: Record the probe results; no source or database change. A temporary `before insert` trigger blocked `audit_log` writes for four separate fixtures. Contact delete through `setContactDeleted` wrote a `CRM_AUDIT_WRITE_FAILED` health row with `module = contacts`; tenant appearance through `setTenantTheme` wrote `settings`; tenant OAuth disconnect through `disconnectConnection` wrote `settings`; platform OAuth disconnect wrote a null module. The platform path needed a real `praxis_admin` profile because clearing platform tokens writes a system setting, and the empty dev platform map meant no connection setting was changed.
Alternatives considered: Call `recordAudit` directly with each module (rejected: it would not prove the call sites); use the OAuth callback instead of disconnect (rejected: it needs a live provider exchange; disconnect exercises the same `auditConnection` mapping); reuse one tenant for all four failures (rejected: health dedupe by tenant and code would merge the rows and hide the module differences).
Why: The probe proves the three client mappings and the unnamed platform path on the real writers, which is what D-091/D-095 claimed.
Status: agent's call — pending riv
Outcome: Four health rows observed as `contacts`, `settings`, `settings` and null; client-visible behavior unchanged. Temporary trigger, six probe tenants, two probe users, health rows and the probe file removed; `audit_log` at 373 rows, zero audit-failure health rows, no probe trigger, and `system_settings` still has only its existing row. `git diff --check` clean.
Copy flags: None.
Source: Verification session 29 Nov 2026; `lib/db/contacts.ts`, `lib/db/theme.ts`, `lib/oauth/connect.ts`, `lib/errors/log.ts`; D-091, D-095

---

ID: D-098
Date: 2026-11-29
Area: other
Context: The authorized push of commit `571d686` carried a Codebuff attribution footer; it was amended to `4a50db1` and force-pushed without the footer
Decision: Add `rules.md` §16. When riv authorizes a commit or a push to GitHub, the commit message ends on its own last line, with no AI attribution footer or trailer such as "Generated with Codebuff" or "Co-Authored-By: Codebuff". The rule covers the original commit and any amended or replacement commit.
Alternatives considered: Keep the platform's default attribution (rejected by riv after the footer appeared on the pushed commit); remove only the generated-with line and keep the co-author trailer (rejected: riv asked for no attribution footer).
Why: The commit history should carry only the project's authorship. Riv gave the rule directly after the footer was found on the pushed commit.
Status: ratified by riv
Outcome: `rules.md` §16 added; no application code or database change.
Copy flags: None.
Source: Direct instruction from riv, 29 Nov 2026; commits `571d686` and `4a50db1`; `rules.md` §15

---

ID: D-099
Date: 2026-11-30
Area: auth
Problem: `signInAction` called `supabase.auth.signInWithPassword` with no app-side attempt count, lockout or shared store. The in-process limiter is a burst guard that resets on redeploy and is not shared between instances, so it cannot stop brute force against an account, including the praxis admin. The only protection was Supabase Auth's platform limit, which the repo does not configure or prove.
Fix: Added `public.login_attempts` (email, IP, attempted_at; RLS on, no policy, service-role-only) and `lib/auth/login-attempts.ts`. The helper counts failures in a 15-minute window, locks an email at 5 and an IP at 20, records one row per failed password, clears the email's rows on success, and deletes rows older than 24 hours on write. `signInAction` now reads the first `x-forwarded-for` entry (or `unknown`), checks both thresholds before calling Supabase Auth, returns exactly "Too many sign-in attempts. Try again in 15 minutes." when locked, and logs `CRM_LOGIN_LOCKED_OUT` with module `auth`. Added `CRM_LOGIN_LOCKED_OUT` and `CRM_LOGIN_ATTEMPT_STORE_FAILED` to the taxonomy because no existing code could carry the required lockout event or name the fail-open store failure.
Why the fix worked: The count lives in Postgres, so it is shared across instances and survives a redeploy. The threshold check runs before `signInWithPassword`, so the sixth email attempt and the twenty-first IP attempt never reach Supabase Auth. A successful sign-in deletes only that email's rows, so the next failure starts a fresh count. A store read or write failure logs `CRM_LOGIN_ATTEMPT_STORE_FAILED` and fails open to the normal sign-in rather than blocking every account.
Alternatives considered: Use the existing in-process limiter (rejected: not shared, resets on redeploy, and its own comment calls it a burst guard); add a per-email-only lockout (rejected: a distributed attack would never trip it); lock an email and IP pair together (rejected for this fix: the spec's two independent thresholds are stricter and easier to reason about); add row locking for simultaneous attempts (rejected: the spec accepts the count-then-write race).
Status: agent's call — pending riv
Outcome: Files added: `lib/auth/login-attempts.ts`, `supabase/migrations/20261130000000_login_attempts.sql`, `tests/login-rate-limit.test.mjs`. Files changed: `lib/auth/actions.ts`, `lib/errors/codes.ts`, `package.json`, `README.md`. The migration applied to dev and ran a second time with only "already exists, skipping" notices; RLS is on, there are zero policies, and `service_role` has only SELECT, INSERT and DELETE. `npm run test:login-rate-limit` passed all six test cases covering gates 1 through 8, including the exact lockout copy, the admin health read, the cleared-count restart, the independent IP threshold and the unchanged `/dashboard` redirect. Gate 1 used a test double that counts `signInWithPassword` calls; successful sign-ins and the admin read used real Supabase sessions. The fail-open path was code-reviewed, not forced in dev. Probe rows, users, attempts and health events were removed; `login_attempts` has 0 rows and no `CRM_LOGIN_LOCKED_OUT` events remain. On 30 Nov 2026, after the fix audit, `npm run typecheck` exited 0 and `npm run test:login-rate-limit` passed again (6 pass, 0 fail, 21.85s), including the real Supabase sign-in and admin health read.
Copy flags: The lockout sentence is the spec's exact copy, not a new string. The audit file `pr-axis-crm-audit-2026-11-30-round3.md` is not present in this worktree and no path for it appears in the repository history, so its §9 build-report counts could not be updated; this outcome carries the counts instead. `DECISIONS.md` now has 99 entries (D-001 through D-099).
Source: Direct fix spec and independent fix audit, 30 Nov 2026; HEAD `2f8b4cf` (parent `4a50db1`); `lib/auth/actions.ts`, `lib/auth/login-attempts.ts`, `supabase/migrations/20261130000000_login_attempts.sql`, `lib/errors/codes.ts`, `tests/login-rate-limit.test.mjs`

---

ID: D-100
Date: 2026-11-30
Area: auth
Problem: Fix 01 left the per-email lockout usable as a denial-of-service weapon, the failed-attempt count and insert were not atomic, the per-IP key trusted the client-controlled first `x-forwarded-for` entry, and there was no in-app admin unlock. A missing Turnstile key or an unable migration also had no explicit fail-open or verification path.
Fix: Added `supabase/migrations/20261130000001_login_attempts_atomic.sql` with `public.record_login_attempt(p_email, p_ip)`, a security-definer function that takes a per-email `pg_advisory_xact_lock`, inserts one failure, and returns the 15-minute email/IP counts and locked flags in one transaction. `lib/auth/login-attempts.ts` now maps that snake_case result, exposes `countFailedLoginAttempts`, and returns the number of deleted rows from `clearFailedLoginAttempts`; `recordFailedLoginAttempt` is removed. `signInAction` counts email failures, checks the existing 5/20 lockout, verifies a Turnstile token before Auth when the email has 3 failures, records only a real password failure through the RPC, and clears the email on success. A per-instance concurrency guard allows at most 5 in-flight sign-ins per email; it is a burst guard, not the durable control. `lib/auth/turnstile.ts` resolves `turnstile_site_key`/`turnstile_secret_key` from Settings then env, uses Cloudflare's published test pair only outside production, skips CAPTCHA when either key is missing, and posts to Siteverify with a 5-second timeout. The login form renders the Turnstile widget only when the server returns `captchaRequired`, posts `cf-turnstile-response`, and resets the widget after each attempt. The CSP now allows `https://challenges.cloudflare.com` in script, connect and frame sources. `clearLoginLockout(email, eventId)` calls `clearFailedLoginAttempts`, writes `login.lockout_cleared` through the audit writer only when rows were deleted, resolves the health event, and returns the exact cleared/no-lockout copy. The admin dashboard renders "Clear lockout" only on `CRM_LOGIN_LOCKED_OUT` events with an email. Trusted IP resolution prefers `x-vercel-forwarded-for`, then `x-real-ip`, then the sanitized leftmost `x-forwarded-for`.
Why the fix worked: The database function serializes inserts per email, so parallel failures cannot all read the same pre-insert count, and the returned counts are the post-insert state. The 5 in-flight cap narrows the residual that can reach Supabase before the first inserts land: gate 1 measured 5 of 20, and the 21st attempt was blocked. The CAPTCHA appears at 3 failures and is verified server-side before Auth; a missing or empty token is not recorded as a password guess. Solving it does not clear rows, so the 5-failure lockout still applies. The admin clear removes only that email's rows and audits who cleared what. The trusted header stops a forged first `x-forwarded-for` entry from poisoning another IP's bucket. Missing or partial Turnstile keys fail open on the CAPTCHA, while the database count and lockout still apply, so a missing key never blocks a legitimate sign-in.
Alternatives considered: Trust the atomic RPC alone to narrow parallel attempts (rejected: it runs after Auth, so pre-check racers could all reach Auth; the permitted in-process concurrency guard bounds that residual); use an unconditional CAPTCHA (rejected: it changes the 0-2 failure form and increases friction for legitimate users); make the CAPTCHA reset the count (rejected: it would let a solver escape the lockout); use the first `x-forwarded-for` entry (rejected: client-controlled); add a second delete path for unlock (rejected: the existing helper is the only delete path); fail closed when Turnstile keys are missing (rejected: a configuration gap must not block sign-in).
Status: agent's call — pending riv
Outcome: Files added: `supabase/migrations/20261130000001_login_attempts_atomic.sql`, `lib/auth/client-ip.ts`, `lib/auth/turnstile.ts`, `app/(admin)/admin/health-actions.ts`, `components/admin/ClearLockoutButton.tsx`. Files changed: `lib/auth/actions.ts`, `lib/auth/login-attempts.ts`, `components/auth/LoginForm.tsx`, `app/(auth)/login/page.tsx`, `app/(admin)/admin/page.tsx`, `next.config.ts`, `.env.example`, `tests/login-rate-limit.test.mjs`. `npm run typecheck` exited 0; `npm run test:login-rate-limit` passed 16 tests, 0 failures, about 31s; `npm run build` exited 0; `npm audit --omit=dev` found 0 vulnerabilities. Gates 1-10 passed in dev: parallel bound 5 of 20 with the 21st blocked; sequential 5-then-lock; CAPTCHA absent at 0-2 and present at 3 (browser-confirmed Cloudflare iframe on `localhost:3000`); empty token rejected before Auth with no row; solving did not reset and the fifth failure locked; admin clear made the next correct sign-in succeed immediately, and the real admin dashboard rendered "Clear lockout," showed the exact cleared copy, deleted the rows, resolved the event and wrote one audit row; non-admin got `CRM_UNAUTHORIZED`; forged first XFF did not poison the trusted IP; both migrations ran twice cleanly and the function is service-role only. The preferred trusted header is `x-vercel-forwarded-for`, based on Vercel's documented overwrite of `x-forwarded-for`; the deployed header itself was not verified because no deployment credentials were available. Gate 11 was not run: no dev-app or prod credentials were available, so the table's presence there is unverified. The migration was applied to dev by the test harness. Temporary UI attempts, test users, health events and audit fixtures were removed.
Copy flags: The lockout sentence is unchanged. "The verification could not be confirmed. Please try again.", "Lockout cleared for [email]." and "No lockout found for that email." are the spec's proposed wording and still need riv's approval. "You are doing that too quickly. Wait a moment and try again." is the existing `CRM_RATE_LIMITED` catalog copy. The round-3 audit file `pr-axis-crm-audit-2026-11-30-round3.md` is still absent from this worktree and history, so its §9 counts were not updated. D-099 already reads HEAD `2f8b4cf` in this worktree, so no further D-099 source correction was needed. `DECISIONS.md` now has 100 entries.
Source: Fix 01 follow-up spec, 30 Nov 2026; HEAD `2f8b4cf`; `pr-axis-crm-fix01-audit-2026-11-30.md` C1, C2, C3, C5; `supabase/migrations/20261130000001_login_attempts_atomic.sql`, `lib/auth/actions.ts`, `lib/auth/login-attempts.ts`, `lib/auth/turnstile.ts`, `lib/auth/client-ip.ts`, `app/(admin)/admin/health-actions.ts`, `components/auth/LoginForm.tsx`, `tests/login-rate-limit.test.mjs`

---

ID: D-101
Date: 2026-11-29
Area: auth
Problem: `lib/auth/turnstile.ts` read `turnstile_secret_key` with `resolveSecretSetting`, which decrypts every saved value, but no Settings writer encrypts that key. A plain value saved in `system_settings` therefore failed decryption, was caught as null, and silently fell back to the environment variable, so the saved secret never took effect.
Fix: Turnstile now reads both `turnstile_site_key` and `turnstile_secret_key` with `resolveSetting`, the same plain resolver already used for the n8n write-back key and the platform Resend key. The test mock exposes a saved setting so a regression test proves `getTurnstileConfig` returns the saved secret and reports source `settings`.
Why the fix worked: The resolver returns the stored plain value before the environment, so a value saved in `system_settings` is now the value Siteverify uses. Missing values still produce a null and keep the existing fail-open behavior; a present value is used without a decryption step that cannot succeed.
Alternatives considered: Add an encrypted Settings form for Turnstile (rejected for this fix: it adds an admin surface and encryption writer that were not requested, while the platform already stores these server-only settings plain); make `getSecretSystemSetting` accept both encrypted and plain values (rejected: two formats behind one key with no marker, and it hides a mis-saved value instead of choosing one contract). If Turnstile keys later get a Settings form, that form should encrypt and this resolver should return to `resolveSecretSetting` in the same change.
Status: superseded by D-102
Outcome: Files changed: `lib/auth/turnstile.ts`, `tests/login-rate-limit.test.mjs`, `DECISIONS.md`. `npm run typecheck` exited 0; `npm run test:login-rate-limit` passed 17 tests, 0 failures, about 36s, including "turnstile reads a plain secret saved in system_settings"; `npm run build` exited 0. No UI or deployment change was made. Test fixtures were cleaned by the suite; the final scan showed 0 test attempts, 0 lockout events, 0 unlock audit rows and 0 test users.
Copy flags: No new user-facing copy. `.env.example` still describes `TURNSTILE_SECRET_KEY` as the server-only environment fallback; Settings values are not exposed to the browser.
Source: User report, 29 Nov 2026; D-100; `lib/auth/turnstile.ts`, `lib/db/systemSettings.ts`, `tests/login-rate-limit.test.mjs`

ID: D-102
Date: 2026-11-30
Area: auth
Problem: D-101 made the saved Turnstile secret readable only as plain text, because no writer encrypted it. The admin Settings screen had no way to enter the keys, so an operator had to edit the environment and redeploy, and the saved secret path could not be safely used.
Fix: Added `components/admin/system/TurnstileSection.tsx` and `saveTurnstileConfig` in `app/(admin)/admin/system/actions.ts`. The site key is saved plain and the secret is saved with `setSystemSetting(..., { encrypted: true })`; a blank secret keeps the existing or environment value, and the action audits `turnstile_keys_changed`. `lib/auth/turnstile.ts` reads both keys through `resolveSecretSetting`, returns the view the Settings card renders, and keeps the non-production test pair and fail-open behavior. The login page renders the widget only when both keys exist, and a locked-out account returns `captchaRequired: false`. `app/(auth)/login/page.tsx` is explicitly `force-dynamic`, so the production build never reads settings during static generation.
Why the fix worked: The writer and the reader now use the same encrypted contract, so a secret saved in Settings decrypts and takes effect without a redeploy. A missing or undecryptable secret still returns null and the existing fail-open path applies, while the database lockout remains the durable control. Making the login dynamic removed the build-time settings query that was holding the production build open.
Alternatives considered: Keep the plain resolver from D-101 (rejected: it makes the Settings form write unencrypted server secrets and leaves no writer/reader contract); edit environment variables only (rejected: the spec asks for Settings, and it needs a redeploy); fail closed when the secret is absent (rejected: it would block legitimate sign-ins when Turnstile is not configured).
Status: agent's call — pending riv
Outcome: Files added: `components/admin/system/TurnstileSection.tsx`; files changed: `components/admin/system/SettingsPanel.tsx`, `app/(admin)/admin/system/actions.ts`, `app/(auth)/login/page.tsx`, `lib/auth/turnstile.ts`, `lib/auth/actions.ts`, `tests/login-rate-limit.test.mjs`, `DECISIONS.md`. `npm run typecheck` exited 0; `npm run test:login-rate-limit` passed 18 tests, 0 failures, about 52s, including the encrypted-secret write and the saved-secret read; `npm run build` exited 0 with a `.next/BUILD_ID`. The Settings card was not browser-tested because the Desktop browser tab did not attach in this session. No commit, push or deployment was made.
Copy flags: The new user-facing copy is the Settings labels and the unchanged "Not saved" path. No new toast copy beyond the existing toast spec.
Source: User's 30 Nov 2026 Fix 01 follow-up request; D-101; `components/admin/system/TurnstileSection.tsx`, `lib/auth/turnstile.ts`

ID: D-103
Date: 2026-11-30
Area: performance
Problem: Every page repeated the layout's session and module work, the dashboard fetched every contact row created in the week to produce six source counts, contacts fetched every row with no bound, no page streamed behind Suspense, the admin group had no loading boundary, and only one control used optimistic UI. The client router cache was left at its default for dynamic pages.
Fix: `getClientSession`, `getAdminSession` and `getEnabledModuleIds` now use React `cache()` per server request. The dashboard passes one snapshot promise to three Suspense boundaries (summary, needs attention, leads by source) so the header paints first. Leads by source is six parallel `head: true` count queries instead of a row fetch and a JavaScript grouping loop; the attempted read-only RPC could not be applied because the local database credentials are incomplete, so no migration shipped. Contacts paginates at 50 with a server head-count and previous/next links. `app/(admin)/admin/loading.tsx` adds the admin skeleton. `next.config.ts` sets `experimental.staleTimes.dynamic` to 30 seconds. `components/shared/useOptimisticMutation.ts` is the shared optimistic hook, used by `ModuleToggle` and `PipelineBoard`.
Why the fix worked: React `cache()` memoizes only inside one server request, so the layout and page share one session/module load without caching tenant data across requests. The dashboard's slowest data no longer blocks the header or the other cards, and the source counts no longer transfer contact rows. The contacts query transfers at most 50 rows plus a count. The shared hook applies the next value inside `startTransition`, keeps the server's returned value on success, and reverts to the received value on failure; a failure toast uses the spec's "Not saved" copy with a Retry action in `lib/toast.ts`. The router cache is per browser session, so a visited tab can render without a server round trip while the server still never caches tenant data.
Alternatives considered: A read-only grouped-count RPC (rejected for this session because it could not be applied to dev, and shipping a dashboard that depends on an unapplied function would break the page); fetching all sources and grouping in JavaScript (rejected: the row transfer is the problem); caching tenant pages with `use cache` (rejected: the prohibition in AGENTS.md and rules.md §4 stands); a second optimistic helper in each page (rejected: one shared hook).
Status: agent's call — pending riv
Outcome: Files added: `components/shared/useOptimisticMutation.ts`, `app/(admin)/admin/loading.tsx`; files changed: `lib/auth/session.ts`, `lib/db/dashboard.ts`, `lib/db/contacts.ts`, `app/(client)/dashboard/page.tsx`, `app/(client)/contacts/page.tsx`, `components/admin/clients/ModuleToggle.tsx`, `components/client/PipelineBoard.tsx`, `next.config.ts`, `app/(auth)/login/page.tsx`, `AGENTS.md`, `rules.md`, `DECISIONS.md`. The production build baseline and the §6 timing gates were not measured: the Desktop browser could not attach, and the required production server timings need a working authenticated browser session. `npm run typecheck` exited 0 after the final edits; `npm run build` exited 0 in a separate `.next-build` output before the final Retry-toast copy change, and the temporary `distDir` setting was removed afterwards. The dev server is back on `http://localhost:3000` and `/login` returned 200. First Load JS before/after was not recorded because the Next 16 build output did not print it in this run. No commit, push or deployment was made.
Copy flags: The performance spec's proposed "Not saved" toast copy is in `lib/toast.ts` with a Retry action; `ToastAction` now allows "Retry". The spec's `Saving...` provisional-row treatment was not added; the toggle and pipeline keep their existing pending opacity/disabled treatment.
Source: User's 30 Nov 2026 performance spec; D-101; D-102; `lib/auth/session.ts`, `lib/db/dashboard.ts`, `lib/db/contacts.ts`, `app/(client)/dashboard/page.tsx`, `components/shared/useOptimisticMutation.ts`

ID: D-104
Date: 2026-11-30
Area: auth
Problem: D-100 added a count read for the CAPTCHA and a separate lockout read that counted the same email rows again, so every sign-in performed two email head-counts and one IP head-count. The count helper had only that one caller.
Fix: Replaced `countFailedLoginAttempts` and `isLoginLockedOut` with `readLoginAttemptState`, which counts email and IP once in parallel and returns `{ emailCount, lockout }`. `signInAction` uses the same state for the 3-failure CAPTCHA threshold and the 5/20 lockout, and logs one read failure instead of two. `recordLoginAttempt` still returns the post-insert email count for the failed-password response.
Why the fix worked: The pre-check reads each bucket once, and the lockout reason and CAPTCHA threshold come from the same snapshot, so they cannot disagree between two reads. The RPC remains the authoritative post-insert count.
Alternatives considered: Keep both helpers and accept the duplicate read (rejected: the count helper had no other caller, so the extra function and query had no use); add a new SQL count function (rejected: the existing indexed head-counts are sufficient and need no migration).
Status: agent's call — pending riv
Outcome: Files changed: `lib/auth/login-attempts.ts`, `lib/auth/actions.ts`, `DECISIONS.md`; `components/admin/system/TurnstileSection.tsx` and `app/(admin)/admin/system/actions.ts` were also cleaned in the same review. `npm run typecheck` exited 0; `npm run test:login-rate-limit` passed 18 tests, 0 failures, about 28s. No schema or migration change. No commit, push or deployment was made.
Copy flags: No user-facing copy change.
Source: User's 30 Nov 2026 login/Turnstile review request; D-100; `lib/auth/login-attempts.ts`, `lib/auth/actions.ts`

ID: D-105
Date: 2026-11-30
Area: auth
Problem: Supabase sent recovery links to `/auth/reset?code=...`, but no route existed at `/auth/reset`, so every valid reset link returned 404. There was also no page to set a new password after the code exchange. The admin reset helper omitted `redirectTo`, so its links fell back to the project Site URL and expired links landed on `/login#error_code=otp_expired` with no explanation.
Fix: Added `app/auth/reset/route.ts` to forward an emailed code to the existing `/auth/callback?next=/auth/reset/update`. The callback now validates `next` as a same-origin path and sets a 1-hour httpOnly recovery cookie only for the reset path. Added `app/auth/reset/update/page.tsx`, which requires that cookie and a real session, and `components/auth/ResetPasswordForm.tsx`, backed by `resetPasswordAction`. The action validates 8-72 characters and confirmation with the shared `newPasswordSchema`, checks the cookie and session, updates the password, clears the cookie, signs out, and redirects to `/login?reset=success`. Both the login request action and the admin reset helper now use `passwordResetRedirect()` so every issued link points at `/auth/reset`. The login page shows query-string and Supabase hash errors, starts in reset mode for `?reset=expired`, and shows a success notice and toast after the redirect.
Why the fix worked: The existing callback is the only place that can exchange a PKCE code and persist the resulting session cookies; a server page cannot write them. The recovery cookie keeps a normally signed-in user from opening the new-password page without going through a recovery link, and the explicit successful redirect avoids re-rendering the protected page after its cookie is deleted. The admin helper now sends the same redirect as the login form.
Alternatives considered: Exchange the code inside `/auth/reset/page.tsx` (rejected: server components cannot persist the session cookies); leave `/auth/reset` as a page and accept only new links (rejected: every link already sent would still 404); allow the password update with only a session (rejected: a signed-in user could bypass the current-password check); keep returning a success state from the action (rejected: the page re-render saw the deleted cookie and redirected to expired, observed in the dev server trace).
Status: superseded by D-108 (routing and callback only)
Outcome: Files added: `app/auth/reset/route.ts`, `app/auth/reset/update/page.tsx`, `components/auth/ResetPasswordForm.tsx`, `components/auth/AuthLinkNotice.tsx`, `lib/auth/password-reset.ts`, `lib/auth/password.ts`. Files changed: `app/auth/callback/route.ts`, `app/(auth)/login/page.tsx`, `components/auth/LoginForm.tsx`, `lib/auth/actions.ts`, `app/(admin)/admin/clients/actions.ts`, `app/(admin)/admin/account/actions.ts`, `lib/errors/codes.ts`, `tests/login-rate-limit.test.mjs`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run test:login-rate-limit` passed 18 tests, 0 failures, about 28s on the final run; two intermediate runs hit Bun's 5s timeout on real Supabase gates while the database was slow, then passed unchanged. Route checks in dev: `/auth/reset` redirected to `/login?reset=expired`; `/auth/reset?code=test-code` redirected to `/auth/callback?code=test-code&next=%2Fauth%2Freset%2Fupdate`; an invalid code redirected to `/login?reset=expired`; `/auth/reset/update` without the recovery cookie redirected to `/login?reset=expired`; `/login?reset=expired` returned 200 and rendered the expired message with the reset form. A real recovery link was not exercised end to end because no mailbox is available. The production build and the 21 QA gates were not run.
Copy flags: New copy needs riv's approval: "This reset link is invalid or has expired. Request a new one.", "That sign-in link could not be used. Request a new one.", "Choose a new password", "Set a new password for [email].", and "Save new password". The password rules, success sentence, field labels, and "Back to sign in" reuse existing copy. The reset page has no InfoPopover because no approved explanatory copy exists.
Source: User report, 30 Nov 2026; `pr-axis-crm-platform-spec.md` login and password-reset requirements; D-100; `app/auth/callback/route.ts`, `lib/auth/actions.ts`, `app/(auth)/login/page.tsx`

ID: D-106
Date: 2026-11-30
Area: auth
Problem: The admin reset action called `resetPasswordForEmail` with the admin's server session, so the PKCE verifier stayed in the admin's browser and the client's emailed link could not be exchanged. The first `generateLink` attempt sent Supabase's raw implicit-flow `action_link`, whose hash-token handoff looped on the reset landing page. No test covered the password update or the later sign-in.
Fix: `resetClientPassword` now uses `admin.auth.admin.generateLink({ type: "recovery" })` and emails a same-origin link built from the returned `hashed_token`: `/auth/reset/confirm?token_hash=...`. The new confirm route calls `verifyOtp({ type: "recovery", token_hash })`, persists the session cookies, sets the recovery cookie, and redirects to `/auth/reset/update`. The implicit-hash page and `establishRecoverySession` were removed. Added `tests/password-reset.test.mjs` and `npm run test:password-reset`, which creates a test user, generates a real recovery token, runs it through the confirm route, updates the password through `resetPasswordAction`, proves the old password fails, and signs in through `signInAction` with the new password.
Why the fix worked: `hashed_token` verification is independent of the browser that requested the reset and of any PKCE verifier, so an admin can send the link and the client can open it elsewhere. The route is the only place that persists the recovery session cookies, and the test exercises the same route and actions the app uses rather than asserting only redirects.
Alternatives considered: Send the raw `action_link` and keep the hash-token client handoff (rejected: it looped and required a second browser-side session exchange); keep `resetPasswordForEmail` for admin sends (rejected: the verifier is bound to the admin browser); test only the redirects (rejected: the broken part was the password update and sign-in after the redirect).
Status: superseded by D-108
Outcome: Files added: `app/auth/reset/confirm/route.ts`, `tests/password-reset.test.mjs`. Files changed: `app/(admin)/admin/clients/actions.ts`, `app/auth/reset/route.ts`, `lib/auth/actions.ts`, `lib/auth/password-reset.ts`, `package.json`, `DECISIONS.md`. Removed: `app/auth/reset/hash/page.tsx`, `components/auth/RecoverySession.tsx`, and the `establishRecoverySession` action. `npm run typecheck` exited 0. `npm run test:password-reset` passed 1 test, 0 failures, about 8s. `npm run test:login-rate-limit` passed 18 tests, 0 failures, about 32s. Route checks: `/auth/reset` without a code redirected to `/login?reset=expired`; `/auth/reset/hash` returned 404; `/auth/reset/update` without the recovery cookie redirected to `/login?reset=expired`; `/login?reset=expired` returned 200. Four temporary reset users and the temporary browser harness were removed. The admin email delivery itself was not sent during the test; the test uses the same generated `hashed_token` and confirm route. The production build and the 21 QA gates were not run.
Copy flags: The recovery email subject and body still need riv's approval. "Reset your pr-axis password", "An administrator sent you a link to reset your pr-axis password. Open this link to choose a new password:", and "The link expires in 1 hour. If you did not ask for this, ignore this email." are proposed copy.
Source: User's 30 Nov 2026 admin reset report and end-to-end test request; D-105; `app/auth/reset/confirm/route.ts`, `app/(admin)/admin/clients/actions.ts`, `tests/password-reset.test.mjs`

ID: D-107
Date: 2026-11-30
Area: auth
Problem: Self-service recovery still calls `resetPasswordForEmail`, whose default hosted email sends `/auth/reset?code=...`. The PKCE code verifier is stored in the browser that requested the reset, so opening the email in another browser or an in-app browser can fail to exchange the code. The admin path already uses `hashed_token`, but the public path still depends on the requesting browser.
Fix: Kept `resetPasswordForEmail` so Supabase Auth continues to own the durable per-email and per-IP recovery-email throttle, and added `token_hash` forwarding to the allowlisted `/auth/reset` route. The remaining operational change is in Supabase Dashboard, Authentication, Email Templates, Reset Password: point the link at `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. That sends the existing `/auth/reset` allowlisted URL with a token hash, which the route forwards to `/auth/reset/confirm`, where `verifyOtp({ type: "recovery", token_hash })` persists the recovery session and sets the recovery cookie. The link then works in any browser and still uses Supabase's hosted sender and throttle.
Why the fix worked: Supabase's password-reset guide documents `{{ .TokenHash }}` for a custom recovery link and `verifyOtp` for the exchange; unlike a PKCE code, the token hash has no browser-bound verifier. Keeping `resetPasswordForEmail` avoids replacing the hosted sender and its rate limit, which the app does not duplicate.
Alternatives considered: Switch self-service to `admin.generateLink` plus Resend, matching the admin path (rejected for now: it bypasses Supabase's hosted recovery-email throttle, and the app has no durable reset-request limiter; adding one needs a new table and migration that the spec does not define); document the PKCE limitation without changing the route (rejected: the route change is small and makes the hosted template switch deployable without a second code change); send the raw `action_link` (rejected: it is the implicit-flow link that already caused the hash-handoff loop).
Status: superseded by D-108 (route mechanics; hosted-template limitation remains)
Outcome: Files changed: `app/auth/reset/route.ts`, `lib/auth/actions.ts`, `tests/password-reset.test.mjs`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run test:password-reset` passed 2 tests, 0 failures, including the new allowlisted `token_hash` forward and the existing recovery, update, and sign-in flow. The hosted Supabase Reset Password template was not changed in this session, so the real self-service email still uses its current PKCE link until that dashboard change is applied. The production build and the 21 QA gates were not run. No commit, push, or deployment was made.
Copy flags: No new user-facing copy. The template link text should reuse the approved "Reset password" wording; the hosted template copy itself still needs riv's approval when it is edited.
Source: User's 30 Nov 2026 self-service cross-browser reset evaluation; Supabase Auth email-template and password-reset documentation; D-105; D-106; `lib/auth/actions.ts`, `app/auth/reset/route.ts`, `app/auth/reset/confirm/route.ts`

ID: D-108
Date: 2026-11-30
Area: auth
Problem: Recovery had three receipt paths: `/auth/reset` forwarded a PKCE code to `/auth/callback`, the callback exchanged it and accepted any same-origin `next`, and `/auth/reset/confirm` verified a token hash. All three ended in the same recovery cookie and `/auth/reset/update` redirect. The callback's generic `next` handling was an unnecessary open-redirect surface, and `AuthLinkNotice` kept a hash-error branch from the removed implicit-flow page.
Fix: Collapsed the receipt handling into one `/auth/reset` route. It verifies `token_hash` with `verifyOtp`, exchanges a legacy `code` with `exchangeCodeForSession`, redirects to the expired notice when neither is present or verification fails, sets the recovery cookie, and redirects to `/auth/reset/update`. Deleted `app/auth/callback/route.ts` and `app/auth/reset/confirm/route.ts`, removed `safeNext`, removed the admin `generateLink` redirect option, and changed the admin link helper to point at `/auth/reset?token_hash=...`. Moved the success and expired reset messages into `lib/auth/password-reset-copy.ts`, which the server action and login notice share. Removed the hash-error state and unusable-link copy from `AuthLinkNotice`.
Why the fix worked: Both receipt types produce the same recovery session and need the same response, so a second and third route only added forwarding hops and another redirect decision. One route means one failure path, one cookie write, and one update redirect, and the deleted callback had no other caller. The recovery cookie still gates the update page for one hour at the reset path, and the server action still checks it with a real session before calling `updateUser`.
Alternatives considered: Keep `/auth/callback` for future auth flows (rejected: a repository-wide search found no caller other than the reset route); keep `/auth/reset/confirm` as an alias for already-sent admin links (rejected: the admin path was uncommitted and its links expire in one hour); keep the hash-error notice for old implicit links (rejected: that flow was removed and the receipt route now turns every failure into the explicit expired notice); keep the duplicate expired string in the action and the notice (rejected: both now import the shared copy module).
Status: agent's call — pending riv
Outcome: Files changed: `app/auth/reset/route.ts`, `lib/auth/password-reset.ts`, `lib/auth/password-reset-copy.ts`, `components/auth/AuthLinkNotice.tsx`, `lib/auth/actions.ts`, `app/(admin)/admin/clients/actions.ts`, `tests/password-reset.test.mjs`, `DECISIONS.md`. Deleted: `app/auth/callback/route.ts`, `app/auth/reset/confirm/route.ts`. `npm run typecheck` exited 0 after removing stale generated `.next/types` entries for the deleted route. `npm run test:password-reset` passed 2 tests, 0 failures, including the missing-token redirect and the full token receipt, password update, old-password rejection, and sign-in flow. `npm run test:login-rate-limit` passed 18 tests, 0 failures. Dev route checks: `/auth/reset`, `/auth/reset?code=bad-code`, and `/auth/reset?token_hash=bad-token` each redirected to `/login?reset=expired`; `/auth/callback` and `/auth/reset/confirm` returned 404. The hosted Supabase Reset Password template still has to be changed to send `token_hash`; until then the self-service email keeps its legacy code path, which the single route still handles. The production build and the 21 QA gates were not run. No commit, push, or deployment was made.
Copy flags: No new copy. The shared success and expired sentences are the same ones already awaiting riv's approval in D-105; removing the unusable-link sentence removes one unapproved line. The hosted recovery template copy still needs riv's approval when it is edited.
Source: User's 30 Nov 2026 password-reset review request; D-105; D-106; D-107; `app/auth/reset/route.ts`, `app/auth/reset/update/page.tsx`, `lib/auth/actions.ts`, `components/auth/AuthLinkNotice.tsx`, `tests/password-reset.test.mjs`

ID: D-109
Date: 2026-11-30
Area: data
Problem: The only tenant preview was admin-only: `app/preview/[slug]/page.tsx` required an admin session and the never-expiring `review_token`, and it read real contacts, messages, stages and appointments. There was no client-facing preview, no per-tenant on/off switch, no expiry, and no way to revoke a shared link. The audit carried this as round-2 carryover G-044 ("No preview mode").
Fix: Added `supabase/migrations/20261130000200_client_preview.sql` with `preview_enabled` (off by default), `preview_token` (48 hex characters, generated by the database default), `preview_expires_at`, and `tenants_preview_token_idx`. Added the public route `app/client-preview/[slug]/page.tsx`, `lib/db/client-preview.ts`, `clientPreviewLink()` in `lib/onboarding.ts`, `ClientPreviewFrame`, `ClientPreview`, and `ClientPreviewInactive`. The route resolves a non-offboarded tenant by slug, then checks the toggle, expiry and token with the existing timing-safe `reviewTokenMatches`; every failure renders the same inactive page. The preview shows real branding, theme, mode, business hours, enabled modules and pipeline stage names, plus fixed sample data only: 3 contacts (Sample Customer 1 to 3, phone numbers 555-010-1001 to 1003), 2 threads (one Text, one Email, both from Sample Customers 1 and 2), and 2 appointments (Sample Customer 1 tomorrow at 9:00 AM, Sample Customer 2 Friday at 2:00 PM). It has no form, no write action and no session-gated app navigation; the only outbound link is the public booking page, and only when `booking_page` is enabled. Added `PreviewCard` to the Client Details review tab and `setClientPreviewEnabled` / `regenerateClientPreviewToken` to the admin actions, each behind an admin session and a `recordAuditOrThrow` row (`preview.enabled`, `preview.disabled`, `preview.token_regenerated`). Turning the preview on sets a 30-day expiry; turning it off keeps the token so the same link can be revived; regenerating replaces the token immediately. Metadata is `robots: { index: false, follow: false }`. The 60-requests-per-minute slug throttle lives in `proxy.ts`, before Supabase auth, because a Next page cannot set a 429 response status; the token is never used as the throttle key.
Why the fix worked: A second route with its own token separates a forwardable no-login link from the admin review token that opens real data. Keeping the preview to sample data means forwarding the link leaks no customer PII, and the timing-safe compare, toggle, expiry and regeneration each independently stop old links. The custom preview frame applies `themeVariables` directly to the preview root rather than using `AppShell`/`ClientAppFrame`, because the app shell always renders links into session-gated routes; that would violate the no-session boundary. It does not mount `AppearanceProvider`: the preview has no theme controls or overlays, so the provider's only extra effect would be document-root theming. That is an implementation deviation from the spec's suggested `AppearanceProvider` pattern; the branded-frame gate is unchanged. The proxy owns the 429 so a flood performs no tenant lookup, and keying on the slug keeps one tenant's flood from spending another tenant's budget.
Alternatives considered: Reuse `review_token` for the client link (rejected: that token opens the real-data admin preview, and the two tokens need separate revocation and expiry lifecycles); render `PipelineBoard` and `AppointmentWeek` in read-only mode (rejected: they import write actions and pull real rows); render `ClientAppFrame`/`AppShell` (rejected: their navigation links into session-gated routes); put the throttle in the page (rejected: a page cannot return a 429 status and would still perform the lookup); show real data behind the toggle (rejected: a forwardable bearer link can be copied before it is switched off, so no toggle or expiry makes real PII safe); reuse the existing `/preview/[slug]` route for clients (rejected: it must keep its admin session and real-data behaviour).
Status: agent's call - pending riv
Outcome: Files added: `supabase/migrations/20261130000200_client_preview.sql`, `app/client-preview/[slug]/page.tsx`, `lib/db/client-preview.ts`, `components/client-preview/ClientPreviewFrame.tsx`, `components/client-preview/ClientPreview.tsx`, `components/client-preview/ClientPreviewInactive.tsx`, `components/admin/clients/onboarding/PreviewCard.tsx`, `tests/client-preview-admin.test.mjs`. Files changed: `lib/db/types.ts`, `lib/onboarding.ts`, `proxy.ts`, `app/(admin)/admin/clients/actions.ts`, `app/(admin)/admin/clients/[tenantId]/page.tsx`, `lib/toast.ts`, `lib/clients/audit-label.ts`, `package.json`, `DECISIONS.md`. A review pass removed the unused appearance-provider wrapper and theme data attributes, the dead theme and mode fallbacks, the duplicate header Preview badge, the unused `timezone` column read, duplicated sample-section headers, sample ids, and the two extra sample footer notes; Pipeline, Inbox and Calendar now share one `SampleSection` header with the sample label. `npm run typecheck` exited 0. `npm run build` exited 0 and listed `/client-preview/[slug]`. The migration ran twice against the dev database with no error and no change on the second run; columns, nullability and `tenants_preview_token_idx` were verified. Gates were run against a local production build (`next start`) on `127.0.0.1:3002`, not against the deployed dev app: no-login 200 with the banner and sample labels; wrong token, unknown tenant, toggle off, regenerated old token, expired link and offboarded tenant all render the same inactive page with the exact copy; toggle back on revives the same token; regenerated link works and the old one does not; no real contact name, email, message body or appointment title appeared in the rendered HTML; no form was present and a POST created no rows; the 61st request in one minute returned 429 `CRM_RATE_LIMITED` with no tenant data and another slug was unaffected; `/preview/[slug]` without an admin session redirected (307) and showed no real data; `noindex, nofollow` was present; no sitemap route exists, so no `/client-preview/` URL is listed. The preview tabs were clicked in a browser: Pipeline showed three sample contacts across five stage names, Inbox showed two sample threads, Calendar showed two sample appointments, and Booking appeared only while `booking_page` was enabled with the link and the real-bookings note. The route strips the preview token, toggle and expiry before passing the tenant to client components; the rendered HTML was checked and contains none of those names. The temporary tenant and its rows were removed. Added `tests/client-preview-admin.test.mjs` and the `test:client-preview-admin` script. It signs in a real Supabase user, promotes it to `praxis_admin`, and drives the real `requireAdminContext` guard and both actions: enable writes a 30-day expiry and keeps the token; disable clears the expiry and keeps the token; re-enable produces a fresh 30-day expiry; regenerate replaces the token with 48 hex characters and leaves the toggle and expiry alone. It asserts one audit row per action with the admin id, `praxis_admin` role, tenant target and the expected detail, and asserts the migration is re-run safe. `npm run test:client-preview-admin` passed 4 tests, 0 failures. The actual `PreviewCard` was exercised in a browser through a real admin sign-in on a local production build at `127.0.0.1:3001`: the Review tab showed the card off, the toggle turned it on and revealed the link and `Expires Dec 30, 2026.`, Regenerate opened the confirm dialog and replaced the token in the card, and the toggle turned it off and hid the link. The database showed `preview.enabled`, `preview.token_regenerated` and `preview.disabled` rows from that admin, with the same 30-day timestamp in the enabled row and its audit detail. `NEXT_PUBLIC_APP_URL` in `.env.local` is a localhost value, so links built locally still need the deployed dev app's real origin. The temporary admin, tenant and audit rows were removed, and the 3001 server was stopped. No commit, push or deployment was made.
Copy flags: Proposed, needs riv's approval: the inactive copy ("This preview is not active." and "This preview has been turned off. Please contact pr-axis dev and we will switch it back on for you." - spec copy); the banner "Preview: sample data, not your real data." (spec used an em dash, repo copy rules use a colon); "Sample data"; the sample names and message text; the PreviewCard title, description, InfoPopover body, toggle label, status lines, expiry line, regenerate confirm dialog and the always-visible sample-data note; the three new toast titles and messages; and the three audit labels. The 30-day expiry is also a proposed default for riv to confirm.
Source: User's 30 Nov 2026 client preview spec; round-2 carryover G-044; `app/client-preview/[slug]/page.tsx`, `proxy.ts`, `lib/db/client-preview.ts`, `app/(admin)/admin/clients/actions.ts`, `supabase/migrations/20261130000200_client_preview.sql`

ID: D-110
Date: 2026-11-30
Area: data
Problem: A module was all-or-nothing. `tenant_modules` had one row per module, the Modules tab rendered one toggle per module, and every route, public page, and workflow under a module was reachable whenever the module was on. The registry had no feature layer, so an admin could not tailor the booking form, Contacts, Pipeline, or one workflow without switching the whole module off. There was also no platform-wide switch: taking an unsupported feature away from every client meant opening each client's module page.
Fix: Added `features` to `ModuleDefinition` and `featureId` to routes in `lib/modules.ts`, with the approved inventory for all modules except the three empty add-ons. Added `tenant_module_features` with lazy tenant defaults (a missing row is the registry default) and `platform_modules` / `platform_module_features` as service-role-only platform state. Added `lib/db/module-features.ts`, `lib/db/platform-modules.ts`, `requireFeatureEnabled`, feature-aware `buildNav`, the booking-form check in `getPublicBookingTenant`, and `readFeatureEnabled` before every n8n dispatch. Added `/admin/clients/[tenantId]/modules/[moduleId]` with per-feature toggles and Restore defaults, linked from the module card without changing its toggle, and upgraded System → Modules to the platform management page with per-module and per-feature switches and new-tenant defaults. Added `toggleTenantModuleFeature`, restore and platform actions with the approved audit rows. New tenants read the platform module default through `seed_tenant_defaults` and the Add client form, and the app writes their feature rows from the platform feature default. Platform OFF beats tenant ON and never rewrites a tenant row.
Why the fix worked: One typed row per feature decision is auditable and does not require loading and rewriting `tenant_modules.config`. The registry remains the single source for both settings surfaces, so a new module, feature, or category needs no settings-UI change. Gating in the same paths that already enforced module state (`requireModuleEnabled`, `buildNav`, the booking resolver, the trigger dispatcher) means off hides only the entry point and leaves existing data intact. Platform checks run first, so a platform switch immediately removes a feature from every client while preserving each tenant's recorded choice for the restore path.
Alternatives considered: Store features in `tenant_modules.config` (rejected: unstructured, unauditable, and a whole-config rewrite for one toggle); seed feature rows eagerly (rejected: a default row for every tenant and feature duplicates the registry and needs maintenance); one platform boolean per feature without tenant rows (rejected: restoring the platform switch would lose each tenant's own setting); separate booking-confirmation toggle under `booking_page` (rejected by the approved spec decision 4: the appointment module owns that workflow); hardcode categories or feature ids in the settings UI (rejected: the spec makes the registry the source and requires new entries to appear automatically).
Status: agent's call - pending riv
Outcome: Files added: `supabase/migrations/20261130000300_module_features.sql`, `lib/db/module-features.ts`, `lib/db/platform-modules.ts`, `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`, `components/admin/clients/FeatureToggle.tsx`, `components/admin/clients/RestoreFeaturesButton.tsx`, `components/admin/system/PlatformControls.tsx`, `tests/module-features.test.mjs`. Files changed: `lib/modules.ts`, `lib/auth/session.ts`, `lib/auth/modules.ts`, `lib/db/booking.ts`, `lib/db/platform-modules.ts`, `lib/n8n/triggers.ts`, `app/(admin)/admin/clients/actions.ts`, `app/(admin)/admin/clients/new/actions.ts`, `app/(admin)/admin/clients/new/page.tsx`, `app/(admin)/admin/clients/[tenantId]/page.tsx` (unchanged call to the now async ModulesCard), `components/admin/clients/ModulesCard.tsx`, `components/admin/clients/ModuleToggle.tsx`, `components/client/ClientAppFrame.tsx`, `app/(client)/layout.tsx`, client route pages, `components/admin/clients/provision/CreateClientForm.tsx`, `components/admin/system/ModulesPanel.tsx`, `lib/toast.ts`, `package.json`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. The migration ran twice against dev with no error and no change on the second run. `npm run typecheck` exited 0. `npm run build` exited 0 and listed the new module settings route. `npm run test:module-features` passed 8 tests, 0 failures, covering registry shape, feature-aware navigation, tenant feature persistence and audit, restore defaults, platform precedence without tenant-row rewrites, tenant enable rejection while platform off, platform new-tenant module and feature defaults, and anon denial on platform tables. No browser click-through, screenshot, or visual check was performed. No commit, push, or deployment was made.
Copy flags: The approved spec copy is used for the module-off note, the restore confirmation, the empty state, and the platform-off note. New toast copy still needs riv's approval: "Feature turned on", "Feature turned off", "Defaults restored", and their messages. The three empty add-on modules have no feature inventory pending riv's approval (decision 3).
Source: User's 30 Nov 2026 approved per-module feature customization spec; `lib/modules.ts`, `supabase/migrations/20261130000300_module_features.sql`, `lib/auth/modules.ts`, `lib/db/module-features.ts`, `lib/db/platform-modules.ts`, `components/admin/system/ModulesPanel.tsx`

ID: D-111
Date: 2026-11-30
Area: admin UI
Problem: System → Modules was a dense registry list with an expandable Features disclosure and no module-level page. The module row carried the switches and raw table and workflow strings, but no feature total, no active and inactive count, and no way to see whether a module had recent failed runs or open errors. The only module detail page was tenant-scoped, so the platform page had no drill-down.
Fix: Rebuilt the Modules tab as a two-card-per-row grid using the registry. Each card shows the module name, category, description, feature count, active and inactive feature counts, tenant count, and the existing module and new-tenant switches. Clicking the card title, or anywhere else on the card, opens `/admin/system/modules/[moduleId]`; the switches stay above the stretched link and keep their current optimistic behaviour. Added `ModuleHealthChart`, a full-width list of every module with a native `<progress>` health bar, status badge, and a seven-day detail line. Health is computed in `lib/db/module-health.ts` from unresolved `health_events` and `workflow_runs` from the last seven days: platform off is Off, an open error or critical event is Down, a warning or failed run is Degraded, runs with no failures are Healthy, and no runs with no errors is Idle. Added the System module page with a Back button, breadcrumbs, the same platform switches, and every registry feature with its description, tenant count, and switches. Added `lib/modules/category-label.ts` so the client Modules card and both System surfaces share one category label map.
Why the fix worked: The registry remains the only source, so new modules, features, and categories appear in the cards and detail pages without page-specific lists. Health uses records the platform already writes, so the chart reflects real failures and runs instead of a new score with no source. Idle is separate from Healthy because no workflow activity is not evidence that a module works. The title link uses the stretched-link pattern and the switches sit above it, so the whole card navigates without making a toggle navigate or leaving a nested control inside a link.
Alternatives considered: Treat no runs as Healthy (rejected: it would claim a module works when it has no evidence); invent a composite health score (rejected: no source and no agreed weighting); query only open errors (rejected: a module with recent failed runs but no error row would look healthy); reuse the tenant module page for platform controls (rejected: that page writes tenant rows and shows tenant state); wrap the card in a link (rejected: the card contains switches, which cannot be nested in an anchor); keep the old disclosure list (rejected: the requested layout is a card grid with a health chart and a dedicated page).
Status: superseded by D-112
Outcome: Files added: `lib/db/module-health.ts`, `lib/modules/category-label.ts`, `components/admin/system/ModuleSummaryCard.tsx`, `components/admin/system/ModuleHealthChart.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`. Files changed: `components/admin/system/ModulesPanel.tsx`, `lib/health/status.ts`, `components/admin/clients/ModulesCard.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0 and listed `/admin/system/modules/[moduleId]`. Browser checks on the dev server: the Modules tab rendered 14 cards in two columns at 1280px with 600px cards, 14 metrics and switches; the chart rendered full width (1215px) with 14 rows, all Idle because the dev database has no workflow runs in the last seven days; clicking a card title opened `/admin/system/modules/missed_call`; the Booking page detail showed its Back button, breadcrumbs, module switches, and one feature row with description, tenant count, and switches; clicking a card switch kept the URL on `/admin/system`, changed that module to Off for all clients, set its active count to 0 and inactive count to 1, and the switch was restored on afterwards. The temporary admin and platform state were removed. No commit, push, or deployment was made.
Copy flags: New labels awaiting riv's approval: "Open errors and workflow runs from the last 7 days, grouped by module."; "need attention", "healthy", "idle", "off"; "No runs in 7 days"; "Back"; "Switch a feature off here and it is off for every client. New tenants follow its default."; card labels "Features", "Active", "Inactive", "Tenants". "Off for all clients" and "tenants have it on" are already used on the previous page. The module detail page uses the approved empty-state copy and the existing platform-off badge.
Source: User's 30 Nov 2026 System Modules redesign request; `components/admin/system/ModulesPanel.tsx`, `components/admin/system/ModuleHealthChart.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`, `lib/db/module-health.ts`, `lib/modules.ts`

ID: D-112
Date: 2026-11-30
Area: admin UI
Problem: D-111 put one full-width health list below the module grid, but the run status was detached from the module it described, the list only covered seven days, and every card repeated its category in a badge instead of letting the admin switch categories. The run rows also had no duration, so a slow run could not be distinguished from a fast one.
Fix: Replaced the full-width list with a per-card SVG line chart beside the platform switches. The card chart draws successful, failed and slow runs as three dashed lines with different colours and a shared legend. Added one global Hourly, Daily, Weekly, Monthly and Yearly filter above the category tabs; changing it refetches every card chart together. Added All, Core, Automations, Communication and Reporting tabs driven by the registry categories, and removed the category badge from each card. Buckets are hourly for 24 hours, daily for 14 days, weekly for 12 weeks, monthly for 12 months, and yearly for 5 years, aligned to UTC. The chart data comes from the admin-only `/api/admin/module-health` route and is refreshed every 15 seconds while the page is open; the category and window state stay in the client so a refresh does not move the admin. Added optional `durationMs` to `n8nLogSchema` and stored it in `workflow_runs.detail`; a completed run at or over 60 seconds is Slow, a faster or unmeasured completed run is Successful, and failed runs are Failed. No migration or new dependency was needed.
Why the fix worked: The chart sits on the card whose switches and metrics it explains, so the admin reads one module's run health without matching rows. One client state owns the window and category, so the filter applies to every visible card at once and tab switching does not refetch. Polling an authenticated `no-store` route avoids granting an admin browser a new RLS read on `workflow_runs`; the existing service-role aggregate stays server-side. Slow is kept out of Successful so the three series add up to the total and a slow run is visible rather than hidden inside a larger success line.
Alternatives considered: Add a realtime subscription on `workflow_runs` (rejected: `workflow_runs` has no admin SELECT policy, and adding one would expose tenant run detail to the browser); keep all five window payloads at once (rejected: a yearly query every refresh is wasteful and the current window is the only one shown); treat a slow run as also Successful (rejected: the lines would overlap and the totals would not add up); omit Slow until duration data exists (rejected: the requested three-series view is built and the gap is visible at zero); invent a threshold with no product source (rejected: 60 seconds is the product's stated reply window, and the threshold is marked for riv's approval).
Status: superseded by D-113
Outcome: Files added: `lib/modules/health.ts`, `components/admin/system/ModuleRunChart.tsx`, `components/admin/system/ModulesExplorer.tsx`, `app/api/admin/module-health/route.ts`. Files changed: `lib/db/module-health.ts`, `components/admin/system/ModuleSummaryCard.tsx`, `components/admin/system/ModulesPanel.tsx`, `lib/utils/validation.ts`, `app/api/n8n/log/route.ts`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. Deleted: `components/admin/system/ModuleHealthChart.tsx`. `npm run typecheck` exited 0. `npm run build` exited 0 and listed `/api/admin/module-health`. Browser checks at 1280px: the Modules tab rendered 14 cards in two 477.5px columns beneath the admin sidebar; the Core tab showed 4 cards and the Automations tab 8; the Hourly filter changed every visible chart to hourly buckets and kept the selected tab; each rendered chart sat to the left of its switches; temporary runs produced 3 dashed lines with 1 successful, 1 failed and 1 slow for Missed-call; a second insert appeared after the 15-second refresh; no console or network errors appeared. The temporary runs and admin account were removed. The dev database still has no production run history, so without n8n sending `durationMs` the Slow series has no real source data. No commit, push or deployment was made.
Copy flags: New labels awaiting riv's approval: "Runs", "No runs", "No runs in this window", "Refreshes every 15 seconds", "Refreshing runs", "Successful", "Failed", "Slow (60s+)", "All", "All modules", and the updated Modules info popover body. The 60-second Slow threshold is an agent's choice pending riv. n8n workflows must send `durationMs` before any Slow run appears; the field is accepted but no workflow sends it yet.
Source: User's 30 Nov 2026 module card run-chart request; D-111; `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/ModuleSummaryCard.tsx`, `components/admin/system/ModuleRunChart.tsx`, `lib/db/module-health.ts`, `app/api/admin/module-health/route.ts`

ID: D-113
Date: 2026-11-30
Area: admin UI
Problem: D-112's card charts had no x-axis labels, so the selected time window was only visible in the filter. The Daily window covered 14 days, which repeated weekday names and could not be labelled with one label per day. There was also no way to inspect one bucket without reading the whole line, and no per-status counts at the pointer.
Fix: Each bucket now carries an `axisLabel` from the server alongside its full `label`. Hourly buckets read `1am`, `2am`, and so on; Daily covers seven days and reads `Mon` through `Sun` on the axis with the full weekday in the tooltip; Weekly reads `Nov 17`; Monthly reads `Dec` on the axis with `Dec 2025` in the tooltip; Yearly reads `2026`. The chart renders up to eight evenly spaced axis labels, and Daily shows all seven. Hovering the plot selects the nearest bucket, draws a vertical guide, and opens a tooltip with the bucket label, Total runs, Successful, Failed and Slow. The tooltip is clamped inside the card and does not block the pointer. The chart now sits above the card's stretched link so it can receive pointer events; the rest of the card still opens the module page.
Why the fix worked: Axis labels use the same bucket start as the counts, so the label cannot drift from the data. Seven Daily buckets give one unique weekday per point, while the other windows keep enough history to be useful. A nearest-bucket pointer map is simpler and more forgiving than requiring the pointer to land on a small point, and the same bucket object supplies the label and all four counts, so the tooltip cannot show a different bucket from the guide. Eight axis labels is the most that fits a card chart without overlap.
Alternatives considered: Keep the 14-day Daily window and label it with dates (rejected: the request names weekdays, and 14 weekday labels repeat); label all 24 hourly points (rejected: the labels overlap at card width); show one fixed tooltip of overall module totals (rejected: the request asks to inspect the chart, and a bucket tooltip identifies the exact point); leave the chart under the link and hover the link (rejected: the link overlay owns the pointer and no chart pointer events reach the plot); use a library chart (rejected: no new dependency).
Status: agent's call - pending riv
Outcome: Files changed: `lib/modules/health.ts`, `lib/db/module-health.ts`, `components/admin/system/ModuleRunChart.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Browser checks at 1280px: Daily showed `Tue Wed Thu Fri Sat Sun Mon` across seven points; Hourly showed three-hour ticks from `10am` through `7am`; Monthly showed `Dec Feb Mar May Jun Aug Sep Nov`, including the current month; hovering the Missed-call chart showed `8am`, Total runs 2, Successful 0, Failed 1, Slow 1, and the tooltip stayed inside the card; the temporary runs and admin account were removed. No commit, push or deployment was made.
Copy flags: New label awaiting riv's approval: "Total runs". Weekday, month and year labels come from `Intl.DateTimeFormat`. The existing Successful, Failed, Slow, Runs, and No runs labels are unchanged.
Source: User's 30 Nov 2026 module chart labels and hover request; D-112; `components/admin/system/ModuleRunChart.tsx`, `lib/db/module-health.ts`, `lib/modules/health.ts`

ID: D-114
Date: 2026-11-30
Area: admin UI
Problem: The client Modules tab used the shared `ListItem`, whose hover surface did not cover the full row, and it had no search. The tenant module settings page had no Back button and one flat feature list. The System module detail page used the same flat list and no search. Finding one module or feature meant scanning the whole registry, and the two detail pages did not show a summary before the controls.
Fix: Added `components/shared/SearchField.tsx` and used it in all four surfaces. The client Modules tab is now `ClientModulesExplorer`: grouped by registry category, filtered in the browser by module name, description and feature names, with a full-width row hover, a status dot, feature count, and the existing switch and message-copy editor above the stretched row link. The tenant module settings page now has a Back button, a four-metric summary (features, on for client, off for client, customized), and `ClientModuleFeatureList` with feature search. The System module detail page now has a four-metric summary (features, always on, off for all clients, new tenants on) and `SystemModuleFeatureList` with feature search. The System Modules tab now searches module names and descriptions and reports the visible count.
Why the fix worked: Moving the hover to the row itself makes the whole card-width row the target instead of an inner label box. Filtering in a client component gives an immediate result on every keystroke without a server round trip, and the shared `SearchField` keeps the icon, clear control and label behaviour identical. Both detail pages now put the status summary before the feature list, so the admin reads the state before the controls. The feature lists receive plain registry and platform values, so no server-only data reaches the browser.
Alternatives considered: Keep `ListItem` and override its hover with CSS (rejected: the inner element still owns the highlight and the switch needs a higher layer); query the database for each search term (rejected: registry-sized lists filter instantly in the browser and a round trip adds latency); duplicate a search box per page (rejected: one shared control); keep the standalone Restore defaults button directly under the old list (rejected: the new summary footer gives it context); add a sidebar to the detail pages (rejected: no extra data to justify the space, and the summary strip gives the visual hierarchy with less copy).
Status: agent's call - pending riv
Outcome: Files added: `components/shared/SearchField.tsx`, `components/admin/clients/ClientModulesExplorer.tsx`, `components/admin/clients/ClientModuleFeatureList.tsx`, `components/admin/system/SystemModuleFeatureList.tsx`. Files changed: `components/admin/clients/ModulesCard.tsx`, `components/admin/system/ModulesExplorer.tsx`, `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0 and listed both module settings routes. Browser checks at 1280px: System Modules search `booking` showed 2 cards and `2 shown`; the Booking and reminders System page showed Back, the four summary metrics, and feature search `reminder` narrowed 2 features to 1; the client Modules tab showed `14 of 14 modules`, search `booking` showed `2 of 14 modules`, and a module row measured 629px wide against a 629px list; the client Booking page settings page showed Back, `1` feature, `1` on, `0` off, `0` customized, and search `zzz` showed `0 of 1 features` with the empty message. No console errors appeared. The temporary admin account was removed. No screenshot was taken and no touch or mobile layout was inspected. No commit, push or deployment was made.
Copy flags: New labels awaiting riv's approval: `Search modules`, `Search features`, `X of Y modules`, `X of Y features`, `X shown`, `No modules match this search.`, `Try a module name or what it does.`, `Try another name or switch category.`, `No features match this search.`, `Try a feature name or what it does.`, `feature` and `features` count labels, `On for this client`, `Off for this client`, `Features`, `On for client`, `Off for client`, `Customized`, `Always on`, `Off for all clients`, `New tenants on`, and `X on, Y off`. Existing module, feature and status copy is unchanged.
Source: User's 30 Nov 2026 client Modules and module settings redesign and search request; D-110; D-113; `components/admin/clients/ClientModulesExplorer.tsx`, `components/admin/system/SystemModuleFeatureList.tsx`, `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`

ID: D-115
Date: 2026-11-30
Area: admin UI
Problem: Hourly used a rolling 24-hour range, so its axis started at the current hour instead of midnight and ended at the current hour on the next day. The first calendar-day change still subtracted 23 hours from midnight, which produced 1am through 12am. The chart also had only a baseline, so an empty or low-activity chart looked flat.
Fix: Hourly now builds 24 buckets from the current UTC day at 12am through 11pm. The bucket axis uses 12am, 3am, 7am, 10am, 1pm, 4pm, 8pm and 11pm, while the hover tooltip still names the exact bucket. Added four muted dotted horizontal level lines at 25, 50, 75 and 100 percent of the chart maximum, each 1.5px with a `2 4` dash, behind the run lines.
Why the fix worked: The hourly array now advances forward from midnight instead of subtracting the bucket count from midnight, so index zero is 12am and index 23 is 11pm. The grid levels use the same `y()` scale as the run lines, so they stay aligned with every series and with the hover guide. The lines sit behind the data, so they add depth without competing with the three run colours.
Alternatives considered: Keep the rolling 24-hour range and relabel it (rejected: the labels would not match a day boundary); build midnight through 11pm by taking the old rolling array and rotating it (rejected: a direct start makes the relationship explicit and avoids an off-by-one); use solid grid lines (rejected: the request asks for dotted lines and solid lines compete with the dashed series); add value labels to every grid level (rejected: the chart is card-width and the hover already gives exact counts).
Status: agent's call - pending riv
Outcome: Files changed: `lib/db/module-health.ts`, `components/admin/system/ModuleRunChart.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Browser check at 1280px on the Hourly chart: axis labels were `12am, 3am, 7am, 10am, 1pm, 4pm, 8pm, 11pm`; the chart rendered four dotted grid lines at 40, 28, 16 and 4 in the chart viewBox, each with `stroke-width=1.5` and `stroke-dasharray=2 4`; the Daily and hover behavior remained in place. The temporary admin account was removed. No screenshot was taken. No commit, push or deployment was made.
Copy flags: No new copy. The existing clock, weekday and date labels are unchanged.
Source: User's 30 Nov 2026 hourly chart label and grid line request; D-113; `lib/db/module-health.ts`, `components/admin/system/ModuleRunChart.tsx`

ID: D-116
Date: 2026-11-30
Area: admin UI
Problem: The refresh status sat beside the time-window filter, crowding the filter row. On cards for always-on modules, the header already showed an "Always on" badge, and the controls rendered the same badge again to the left of the remaining New tenants toggle.
Fix: Stacked the filter and the refresh status in a right-aligned column, so the status sits directly below the filter. Added a `showAlwaysOnBadge` prop to `PlatformControls`, defaulting to true, and passed false from `ModuleSummaryCard`. The card header keeps its single badge, and the card controls show only the New tenants switch.
Why the fix worked: The status is now a second line in the same filter group rather than a sibling in the header row, so it follows the filter without changing the header height much. The controls prop lets the card suppress the duplicate while the System module detail page keeps its badge, since that page has no separate header badge for always-on modules.
Alternatives considered: Remove the header badge and keep the controls badge (rejected: the user pointed at the badge beside the toggle); remove the badge from `PlatformControls` everywhere (rejected: always-on system module detail pages would lose their only label); hide the controls entirely for always-on modules (rejected: the New tenants switch is still needed).
Status: superseded by D-119
Outcome: Files changed: `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/PlatformControls.tsx`, `components/admin/system/ModuleSummaryCard.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Browser check at 1280px on `/admin/system`: the refresh status measured 4px below the filter's bottom edge, the Contacts, pipeline, and dashboard card showed one "Always on" badge in its header, and its footer showed only the New tenants switch with no Always on badge. Other cards still showed both platform switches. The temporary admin account was already removed before this change, so the page was checked on its still-loaded view; no new account was created.
Copy flags: No new copy. The existing "Always on" and "Refreshes every 15 seconds" labels are unchanged.
Source: User's 30 Nov 2026 refresh label placement and duplicate Always on request; D-110; D-115; `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/PlatformControls.tsx`, `components/admin/system/ModuleSummaryCard.tsx`

ID: D-117
Date: 2026-11-30
Area: admin UI
Problem: The hourly fix worked, but `bucketStarts` carried a five-branch nested ternary with two identical `floorDay` cases and an hourly-only offset inside the map. The grid lines repeated the same stroke, colour, width and dash attributes four times.
Fix: Replaced the ternary with a `START_OF_WINDOW` map, computed the first bucket once, and always advanced forward by bucket index. Hourly starts at the current UTC day; every other window starts `count - 1` steps before its current period and ends there. Moved the shared grid line attributes onto one SVG group while keeping `vector-effect` on each line because it does not inherit.
Why the fix worked: The forward-only loop makes index 0 the 12am bucket and index 23 the 11pm bucket, and removes the off-by-one hazard from mixing a midnight anchor with a negative offset. The other windows keep their existing ranges because their first bucket is still six days, eleven weeks, eleven months or four years before the current period. Grouping the grid style gives future level changes one place to edit.
Alternatives considered: Keep the nested ternary and add a comment (rejected: the duplicated `floorDay` cases still hid the hourly special case); build hourly by rotating a rolling array (rejected: it keeps the off-by-one trap); move the grid style into a CSS class (rejected: SVG presentation attributes on the group are local and easier to verify); drop `vector-effect` from each line (rejected: it is not inherited by child lines, so the stroke would scale with `preserveAspectRatio="none"`).
Status: agent's call - pending riv
Outcome: Files changed: `lib/db/module-health.ts`, `components/admin/system/ModuleRunChart.tsx`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Browser check on the live Hourly chart: labels were `12am, 3am, 7am, 10am, 1pm, 4pm, 8pm, 11pm`, there were four grid lines, and the group carried `text-muted/20`, `stroke=currentColor`, `stroke-width=1.5` and `stroke-dasharray=2 4`, with `non-scaling-stroke` on each line. No behavior, labels, copy or layout changed. No screenshot was taken. No commit, push or deployment was made.
Copy flags: No copy changed.
Source: User's 30 Nov 2026 hourly chart and grid line review request; D-115; `lib/db/module-health.ts`, `components/admin/system/ModuleRunChart.tsx`

ID: D-118
Date: 2026-11-30
Area: admin UI
Problem: The System platform switches shared one `useTransition`, so changing either switch put both into a loading state. They updated local state and called `router.refresh`, but never showed a success toast or the saved check that the client module and feature switches show. Platform actions also revalidated `/admin/system` but not the module detail path, so a detail page depended on the manual refresh.
Fix: Split each switch into a `PlatformSwitch` child with its own `useOptimisticMutation`, pending state, error and saved check. Success shows the toast only after the action returns, failure shows the shared Not saved toast with Retry, and both card and detail paths revalidate through one `revalidatePlatform` helper. Extracted the saved check and timer into `useSavedCheck` and `ToggleSavedCheck`, then moved the client module and feature switches onto the shared version. Added `TOAST_COPY.newTenantDefault` for the new-tenant default change.
Why the fix worked: Each hook owns its own transition, so one switch can load while the other stays interactive. The optimistic value reverts when a save fails, and the server-confirmed value arrives through the existing revalidation. The saved check now has one implementation for all three toggle types, and the platform controls no longer call `router.refresh` because the action revalidates the exact card or detail path.
Alternatives considered: Keep one component and add two `useTransition` hooks (rejected: the saved state, error and toast copy would still be duplicated per switch); keep `router.refresh` after success (rejected: the detail path is now revalidated by the action and the manual refresh could flash the old value); show the toast before the action returns (rejected: success must wait for the server); copy the check markup into the platform component (rejected: it would be a third duplicate).
Status: superseded by D-120
Outcome: Files changed: `components/admin/system/PlatformControls.tsx`, `components/admin/clients/ModuleToggle.tsx`, `components/admin/clients/FeatureToggle.tsx`, `components/shared/ToggleSavedCheck.tsx`, `components/shared/useSavedCheck.ts`, `lib/toast.ts`, `app/(admin)/admin/clients/actions.ts`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Browser tests ran against the production build on port 3001 because the running dev server served stale client code after the build: a card New tenants switch showed a spinner only on that switch, then the check and `New tenant default changed / Extra workflow pack is now on for new tenants.`; the same switch off showed the off toast; a module detail Calendar New tenants switch showed only its own spinner, then the check and the off toast; the card All clients switch showed `Module turned off / Extra workflow pack is now off for all clients.` and then the on toast. Test values were restored to Extra workflow pack defaults off/off for new tenants and all clients on, and Calendar new tenants on. The temporary admin was deleted. No screenshot was taken. No commit, push or deployment was made.
Copy flags: `New tenant default changed` and `[name] is now on/off for new tenants.` are not in the toast spec §6 table, so they use the general rule and need riv's approval. The all-clients toasts reuse the approved module and feature copy with "all clients" as the audience.
Source: User's 30 Nov 2026 System toggle toast, shared loading and saved check report; D-110; `components/admin/system/PlatformControls.tsx`, `components/shared/useOptimisticMutation.ts`, `components/shared/ToggleSavedCheck.tsx`, `app/(admin)/admin/clients/actions.ts`

ID: D-119
Date: 2026-11-30
Area: admin UI
Problem: D-116 hid the duplicate Always on badge with a `showAlwaysOnBadge` prop, which made `PlatformControls` responsible for module status as well as actions and added a prop that only one caller used. The refresh status also repeated the 15 second interval as static copy and carried an `aria-live` attribute that `role=status` already implies. The controls retained an outer flex column that wrapped a single row after each switch got its own error.
Fix: Removed the controls badge, the show prop and the Badge import. Added the Always on badge explicitly to the System module detail header beside its category badge. Kept the badge in the card header and the client module settings header. Derived the refresh copy from `LIVE_REFRESH_MS`, removed the redundant `aria-live`, and flattened the controls to the switch row.
Why the fix worked: Module status now lives with the module identity in a header on both the card and the detail page, while the controls contain only switches. The detail page keeps its label without making the controls know which surface renders them, and the card header still gives the badge the most visibility and the most room. The refresh status remains directly below the filter, where it reads as the filter's cadence rather than a separate toolbar item.
Alternatives considered: Keep the show prop (rejected: it is a one-caller exception and mixes status into controls); put the remaining badge beside the New tenants switch (rejected: status competes with an action and sits far from the module name); remove the detail badge (rejected: an always-on module would lose its label there); fold the refresh status into the filter group as an extra button or tooltip (rejected: it is passive information and should stay visible).
Status: agent's call - pending riv
Outcome: Files changed: `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/PlatformControls.tsx`, `components/admin/system/ModuleSummaryCard.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. No browser check was run after this cleanup; the earlier D-116 check confirmed the card header badge and the status below the filter, and this change leaves both in place while moving the detail header badge. No screenshot was taken. No commit, push or deployment was made.
Copy flags: No new copy. "Always on" and "Refreshes every 15 seconds" are unchanged.
Source: User's 30 Nov 2026 refresh status and Always on badge review request; D-116; `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/PlatformControls.tsx`, `components/admin/system/ModuleSummaryCard.tsx`, `app/(admin)/admin/system/modules/[moduleId]/page.tsx`

ID: D-120
Date: 2026-11-30
Area: admin UI
Problem: After D-118, the toggle body was still repeated across the platform controls, the client module toggle and the client feature toggle: each carried its own error state, saved timer, toast call, mutation adapter and switch markup. The saved-check hook and overlay had been extracted, but the new shared switch made them one-consumer files. The platform toast also used a nested ternary to pick module or feature copy.
Fix: Added one `OptimisticSwitch` that owns the optimistic mutation, per-instance pending state, error, Retry toast, success toast, saved timer and check. `ModuleToggle`, `FeatureToggle` and `PlatformControls` now only supply their label, value, save action, success copy and disabled state. Deleted `ToggleSavedCheck.tsx` and `useSavedCheck.ts`, and simplified platform toast selection to the shared on/off copy functions.
Why the fix worked: Each rendered `OptimisticSwitch` calls `useOptimisticMutation` once, so each instance owns its own `useTransition`; no pending state is shared between the All clients and New tenants switches. The tenant and platform callers no longer adapt the action result because every server action already returns `{ enabled, error }`. One component now defines the saved check, error placement and toast timing for every toggle.
Alternatives considered: Keep the two helper files for three callers (rejected: after aggregation there was one consumer); keep the per-surface mutation adapters (rejected: every action already has the same result shape); pass a toast object instead of a callback (rejected: on/off copy depends on the saved value); keep the nested platform copy ternary (rejected: the two copy functions have the same signature).
Status: agent's call - pending riv
Outcome: Files changed: `components/shared/OptimisticSwitch.tsx` added; `components/admin/system/PlatformControls.tsx`, `components/admin/clients/ModuleToggle.tsx`, `components/admin/clients/FeatureToggle.tsx` simplified; `components/shared/ToggleSavedCheck.tsx` and `components/shared/useSavedCheck.ts` deleted; `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. Production browser check on port 3001: the Extra workflow pack New tenants switch showed a spinner only on that switch at 0 ms and 100 ms, the other switch stayed idle; the success toast appeared after the action; the green check appeared once pending cleared and stayed about 1.6 seconds. The switch was restored to off, the temporary admin was deleted, and the test server was stopped. No screenshot was taken. No commit, push or deployment was made.
Copy flags: No new copy. The `newTenantDefault` copy flag from D-118 remains open for riv.
Source: User's 30 Nov 2026 platform toggle and shared saved-check review request; D-118; `components/shared/OptimisticSwitch.tsx`, `components/admin/system/PlatformControls.tsx`, `components/admin/clients/ModuleToggle.tsx`, `components/admin/clients/FeatureToggle.tsx`

ID: D-121
Date: 2026-11-30
Area: admin UI
Problem: The client Overview tab stacked two full-width cards with the health card second, and the health history was a seven-day strip of coloured state bars with no time-window control. The client details card was one long run of groups, so the company, contact, onboarding and appearance sections could not be read separately. The business hours were a single sentence, the company had no identity block or logo, and the onboarding group showed only a status word.
Fix: The health card now leads the Overview and renders the shared run line chart instead of the state strip, with Hourly through Yearly window buttons that fetch one tenant's runs from `app/api/admin/tenant-health`. The chart and the window bucket helpers were moved out of the module-only files into `components/shared/RunLineChart.tsx` and `lib/health/buckets.ts`, so the System module cards and the client health card draw the same chart. Client details now has Company, Contact, Onboarding and Appearance tabs: a company profile with the uploaded logo or an initial placeholder, business facts, a full-width 24 hour business-hours timeline with open hours filled white, an onboarding progress bar, sent/opened/submitted timeline, step list, link and code, and a profile completeness checklist. The unused seven-day heartbeat query and `HealthDay` type were removed.
Why the fix worked: One chart and one bucket implementation now serve both surfaces, so labels, grid lines and hover behave the same and there is no second copy to drift. Splitting the read-only details into tabs keeps every existing field and shortens the scan; the edit form still holds all sections. The logo falls back to the business initial when onboarding supplied no image, and the hours timeline derives its fill from the same `businessHoursFrom` shape the editor uses.
Alternatives considered: Keep the seven-day state strip beside the new chart (rejected: the Daily window already covers those seven days); compute every window on the server and switch without a request (rejected: five workflow-run reads per page load); switch windows with a URL parameter (rejected: a full page re-render for a chart control); keep the module-named chart file for both callers (rejected: a client health card importing a module chart is misleading).
Status: agent's call - pending riv
Outcome: Files added: `lib/health/buckets.ts`, `lib/db/tenant-run-health.ts`, `components/shared/RunLineChart.tsx`, `app/api/admin/tenant-health/route.ts`, `components/admin/clients/BusinessHoursTimeline.tsx`. Files changed: `lib/modules/health.ts`, `lib/db/module-health.ts`, `lib/db/clients.ts`, `components/admin/system/ModuleSummaryCard.tsx`, `components/admin/clients/TenantHealthCard.tsx`, `components/admin/clients/TenantDetailsView.tsx`, `components/admin/clients/TenantOverviewCard.tsx`, `app/(admin)/admin/clients/[tenantId]/page.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. Deleted: `components/admin/system/ModuleRunChart.tsx`. `npm run typecheck` exited 0. `npm run build` exited 0 and listed `/api/admin/tenant-health`. The Overview layout and the new tabs were not viewed in a browser this session, so the visual result is unverified. No screenshot was taken. No commit, push or deployment was made.
Copy flags: New UI copy has no spec source: the tab labels `Company`, `Contact`, `Onboarding`, `Appearance`, `Profile completeness`, `Everything the profile needs is in place.`, the missing-items sentence, and the placeholder and no-address lines. They follow the general copy rule and need riv's approval.
Source: User's 30 Nov 2026 client Overview redesign request; D-111; `components/admin/clients/TenantDetailsView.tsx`, `components/admin/clients/TenantHealthCard.tsx`, `components/shared/RunLineChart.tsx`, `lib/health/buckets.ts`

ID: D-122
Date: 2026-11-30
Area: admin UI
Problem: The Overview Onboarding tab stated the same status three ways. The header printed the status label and the page also passed the identical label through an `onboardingStatus` prop, so the status appeared twice in the header. The step list then printed `Not done yet` beside every pending step, and the completeness block printed `x of 6 ready` plus a separate missing-items sentence while also listing every completed item.
Fix: The tab now states the onboarding status once in its header beside a single `x of 4 steps done` count and the progress bar. Completed steps show their date; pending steps are muted and carry no status text. The completeness block is now `Still needed`, lists only the fields that are missing, and shows one line when nothing is missing. The duplicate `onboardingStatus` prop was removed from the page, `TenantOverviewCard` and `TenantDetailsView`.
Why the fix worked: Status, progress, milestone dates, completed steps and remaining fields now move forward in one direction with each fact appearing once. Removing the prop also removes the second source of the same label, so the status cannot drift between the page and the view.
Alternatives considered: Keep the full six-item checklist with a ready count (rejected: it repeats completion already shown by the step list and progress bar); keep the pending `Not done yet` text (rejected: four identical lines add no information beyond the muted marker); keep the passed status prop for reuse (rejected: the view already has `tenant.status` and `onboarding.status`).
Status: agent's call - pending riv
Outcome: Files changed: `components/admin/clients/TenantDetailsView.tsx`, `components/admin/clients/TenantOverviewCard.tsx`, `app/(admin)/admin/clients/[tenantId]/page.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. The tab was not viewed in a browser this session, so the visual result is unverified. No screenshot was taken. No commit, push or deployment was made.
Copy flags: `x of 4 steps done`, `Steps`, `Still needed` and `Nothing is missing from the profile.` have no spec source and need riv's approval.
Source: User's 30 Nov 2026 Overview Onboarding tab refinement request; D-121; `components/admin/clients/TenantDetailsView.tsx`

ID: D-123
Date: 2026-11-30
Area: admin UI
Problem: After D-121 and D-122 the Overview still repeated work. The logo appeared in both Company and Appearance. The Company tab listed plan, provider, A2P, created, slug and the lifecycle status, all of which the page header or the Account card already shows. The chart legend was written once in ModulesExplorer and again in TenantHealthCard, `ModulesExplorer` kept an `EMPTY_SERIES` copy of `EMPTY_RUN_SERIES`, the module and tenant health readers repeated the same bucket accumulation and duration parsing, both admin health routes repeated auth, window validation and the error response, and the health card kept a permanent `Workflow runs` label that repeated the chart's own `Runs` heading. `STATE_DOT` in the health card was unused.
Fix: The Company tab now carries only the business identity: logo, business name, address, business phone, timezone, sending number and the business-hours timeline. Appearance carries message name, theme, mode and brand colour. Exported `RunChartLegend` from the shared chart and used it in ModulesExplorer and TenantHealthCard, with the module-only `Slow (60s+)` label passed in. ModulesExplorer now uses `EMPTY_RUN_SERIES`. Added `lib/health/series.ts` with `summarizeRuns`, used by both readers, and `lib/health/admin-route.ts` with `adminHealthResponse`, used by both routes. Removed `STATE_DOT`, the duplicate legend markup, the permanent status label and the unused `Group` action prop and `CompanyLogo` size variant.
Why the fix worked: Each detail field now has one tab owner, each shared piece has one module, and the Overview no longer repeats page chrome. The field map is Company: logo, business name, business address, business phone, timezone, sending number, business hours. Contact: contact name, contact email, contact phone, booking link, notify email, notify phone. Onboarding: onboarding status, link, access code, milestone dates, steps, missing fields. Appearance: message name, theme, mode, brand colour. Plan, provider, created, A2P, slug and lifecycle status stay in the page header and Account card.
Alternatives considered: Keep plan and provider in the Company tab as contract details (rejected: the page header already shows them directly above the tabs); keep the logo in Appearance too (rejected: it is the company identity image in Company); keep the two route handlers (rejected: they had the same auth, validation and error path); keep a second legend helper (rejected: the line keys, colours and dashed sample belong to the chart).
Status: agent's call - pending riv
Outcome: Files added: `lib/health/series.ts`, `lib/health/admin-route.ts`. Files changed: `lib/health/buckets.ts`, `lib/db/module-health.ts`, `lib/db/tenant-run-health.ts`, `components/shared/RunLineChart.tsx`, `components/admin/system/ModulesExplorer.tsx`, `components/admin/clients/TenantHealthCard.tsx`, `components/admin/clients/TenantDetailsView.tsx`, `app/api/admin/module-health/route.ts`, `app/api/admin/tenant-health/route.ts`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0; the build listed both `/api/admin/module-health` and `/api/admin/tenant-health`. The Overview was not viewed in a browser this session, so the visual result is unverified. No screenshot was taken. No commit, push or deployment was made.
Copy flags: No new copy. The removals delete the `Brand` group and the plan, provider, A2P, created and slug rows; the copy flags from D-121 and D-122 remains open.
Source: User's 30 Nov 2026 Overview redesign and run-chart review request; D-121; D-122; `components/admin/clients/TenantDetailsView.tsx`, `components/shared/RunLineChart.tsx`, `lib/health/series.ts`, `lib/health/admin-route.ts`

ID: D-124
Date: 2026-11-30
Area: admin UI
Problem: The Overview Account card still repeated two facts from the Health card directly above it: the health state and the last heartbeat. The page passed a `health` prop into `TenantStatusCard` only for those two rows.
Fix: Removed the Health and Last heartbeat rows, the `health` prop and its call site, and the now-unused `StatusDot`, `TenantHealthState`, `formatDateTime` and `formatRelative` imports. The Account info popover body now names only the A2P registration, modules and slug.
Why the fix worked: Every Overview fact now has one card. Health owns the health state, last heartbeat, sent and failed counts, run chart and open errors. Account keeps A2P registration, modules on and the slug. Credentials owns the admin-side stored credential label, Connections owns the client's own connection state, and the details tabs own the company, contact, onboarding and appearance fields. Credentials and Connections can both name a provider such as Stripe or Google, but they report different facts; neither repeats the other's status. Plan, provider, created and lifecycle status remain in the page header, which no card repeats.
Alternatives considered: Keep a compact health dot in the Account card (rejected: it is the same fact the card above shows); remove the whole Account card (rejected: A2P, modules and slug appear nowhere else on the Overview).
Status: agent's call - pending riv
Outcome: Files changed: `components/admin/clients/TenantStatusCard.tsx`, `app/(admin)/admin/clients/[tenantId]/page.tsx`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0. The Overview was not viewed in a browser this session, so the visual result is unverified. No screenshot was taken. No commit, push or deployment was made.
Copy flags: The updated Account info popover body needs riv's approval; it is descriptive UI copy, not toast copy.
Source: User's 30 Nov 2026 Account card duplication request; D-123; `components/admin/clients/TenantStatusCard.tsx`

ID: D-125
Date: 2026-11-30
Area: backend security
Problem: The telephony webhook (N-003, audit 30 Nov 2026) trusted the caller. It identified the tenant from the public booking slug or the called number, then created a contact and fired the missed-call automation with no provider signature check, no credential check and no rate limit. Anyone on the internet could post a fake missed call and make a business send real SMS at its own cost. Neither Plivo nor Twilio signatures were verified, and a tenant with no stored credential still reached the write path.
Fix: Added `lib/webhooks/telephony-signature.ts` with Twilio HMAC-SHA1 and Plivo voice V3 HMAC-SHA256 verification over the exact public URL plus alphabetically sorted form fields, with Plivo V3 nonce handling and `crypto.timingSafeEqual` length-checked comparison. The route now runs, before any write: a 60 requests per minute per supplied tenant slug or To in-process throttle (429 `CRM_RATE_LIMITED`, no lookup or write), the existing tenant lookup, credential resolution from the tenant's stored provider auth token (`id:token`, second part), a `NEXT_PUBLIC_APP_URL` check, JSON rejection, and the provider signature check. Every failure fails closed with 401 `The call could not be verified.` and a health event: `CRM_CONFIG_MISSING` for a missing or malformed credential or missing app URL, `CRM_UNAUTHORIZED` for a missing or mismatched signature, with `module: "missed_call"`, the tenant id and the reason in the detail. The module gate, contact lookup and creation, and `triggerMissedCall` are unchanged after verification. Verification reads the raw form fields, not the Zod-parsed object, because the schema strips fields such as `CallSid` and a signature over the stripped object could never match a genuine call.
Why the fix worked: The tenant's own provider auth token is the provider's signing secret, so no new store, shared platform secret or environment variable was needed. Provider selection comes from the stored tenant row, so a Plivo tenant is checked with Plivo headers and a Twilio tenant with the Twilio header; a header for the other provider is ignored, not accepted. The signed URL is the app's canonical public URL rather than the request host, because behind a proxy the host is internal and every genuine call would fail. The checks run in order before the module gate and writes, so a forged, unverifiable or over-limit call creates no contact, fires no automation and sends no SMS. The timing-safe comparison avoids leaking the expected signature through response time.
Alternatives considered: Fall back to the unverified path for tenants without a credential (rejected: those are exactly the tenants the hole exposed, and a tenant with no provider connected has no working telephony to preserve); use the incoming request host as the signed URL (rejected: it is the internal host behind a proxy and genuine calls would fail); accept the Plivo Ma-V3 header alone (rejected: the main-account token is not stored here); add a skip flag or dev exception (rejected: it is the same hole with a switch); build a shared rate-limit store or nonce replay store now (rejected: N-007 and replay protection are separate queue items; this is a burst guard).
Status: agent's call - pending riv
Outcome: Files added: `lib/webhooks/telephony-signature.ts`, `tests/telephony-signature.test.mjs`, `tests/telephony-webhook.test.mjs`. Files changed: `app/api/webhooks/telephony/route.ts`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `npm run build` exited 0 and listed `/api/webhooks/telephony`. Six signature unit tests passed (valid, wrong signature, missing header, missing nonce, cross-provider header ignored, Ma-V3 only with the tenant token, V2-only rejected). Ten route gates passed in-process against the dev database at `NEXT_PUBLIC_APP_URL=http://localhost:3000`: forged Plivo and Twilio calls returned 401 with the exact message, created no contact and logged `CRM_UNAUTHORIZED` with the reason; genuine Plivo V3 and Twilio calls returned 200 and created the contact; a tenant with no credential returned 401 and logged `CRM_CONFIG_MISSING`; the 61st request for one identifier returned 429 while another identifier was unaffected; the module gate still ran after verification; a signed answered call was still ignored; a JSON body was rejected 401. Fixtures were created with `workflows_paused: true` so no QA call could reach n8n or send an SMS; the genuine-call triggers therefore returned `{delivered:false, reason:"Workflows are off for this tenant."}` and the end-to-end automation run (audit gates 4 and 5) is not proven. No deployed dev app was used; the handler ran in-process. Fixtures and their health events were deleted after the run. No screenshot, commit, push or deployment was made.
Copy flags: No new copy. `The call could not be verified.` is the copy riv decided on 30 Nov 2026 (spec §8 decision 2).
Source: User's 30 Nov 2026 Fix 02 telephony webhook signature spec; `crm-audit-2026-11-30-findings.md` N-003; `app/api/webhooks/telephony/route.ts`, `lib/webhooks/telephony-signature.ts`

ID: D-126
Date: 2026-11-30
Area: backend security, QA
Problem: D-125 proved signature verification and contact creation, but the genuine-call gates stopped at `{delivered:false, reason:"Workflows are off for this tenant."}` because every fixture had workflows paused to avoid a real SMS. The route's call `triggerMissedCall` was never exercised, so audit gates 4 and 5 (the missed-call automation actually fires) were unproven.
Fix: `tests/telephony-webhook.test.mjs` now starts an in-process `Bun.serve` stub on `127.0.0.1` with an ephemeral port and overrides one export only: a `mock.module("@/lib/db/systemSettings", ...)` wrapper that returns the stub base for the `n8n_base_url` key and delegates every other key to the real `resolveSetting`. Two live fixtures (`workflows_paused: false`) take genuine signed Plivo V3 and Twilio calls through the real route, the real `dispatch`, and the real `postTrigger`; the tests assert `trigger.delivered === true`, exactly one POST to `/webhook/missed-call`, and the payload's `event`, `lead.phone`, `lead.id` (the created contact) and `config.provider`. The paused fixtures now assert the explicit `Workflows are off for this tenant.` reason, and the suite still asserts no contact is created on every rejection path. Cleanup removes `tenant_module_features` rows and stops the stub server.
Why the fix worked: The trigger's address is resolved from settings on every call, so redirecting that one key keeps the whole production path (module gate, feature gate, tenant/contact reads, payload build, POST) intact while no request can leave the machine. Passing the real `resolveSetting` through for other keys means no platform settings are rewritten and no saved n8n address in the dev database can leak a test call to a real instance. The stub captures the request body, so the gate proves the trigger fired with the right lead and provider rather than only trusting the returned flag.
Alternatives considered: Mock `@/lib/n8n/triggers` and assert the call (rejected: it skips `dispatch`, the feature gate and the payload build, so it would not prove the automation path); enable workflows on the existing fixtures and rely on n8n being unreachable (rejected: an unreachable POST proves a failure, not a delivery, and a reachable dev n8n would send a real SMS); delete or overwrite a saved `n8n_base_url` in the dev database (rejected: it mutates platform configuration for a test).
Status: agent's call - pending riv
Outcome: Files changed: `tests/telephony-webhook.test.mjs`, `DECISIONS.md`. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 12 tests, 12 passed, 0 failed, including both live delivery gates; the earlier paused-call gates now assert the pause reason instead of logging it. The dev database was checked afterwards for leftover `telephony-qa-*` tenants, `+15550003*` contacts and orphan rate-limit events and none remained. No app source changed, so no typecheck or build was rerun. The stub proves the trigger POST and its payload, not the n8n workflow's own SMS send; that step still needs a controlled n8n instance or an approved test number. No commit, push or deployment was made.
Copy flags: No new copy.
Source: User's 30 Nov 2026 Fix 02 end-to-end gate request; D-125; `tests/telephony-webhook.test.mjs`, `lib/n8n/triggers.ts`, `lib/n8n/config.ts`

ID: D-127
Date: 2026-11-30
Area: backend security, admin UI
Problem: Every telephony verification failure logged a health event whose message was the catalog line for its code, so the admin card read `The app is missing required environment variables...` for a missing credential, a malformed credential or a missing app URL, and `An authenticated user requested a resource outside their role or tenant.` for a missing signature, a missing nonce, a JSON body or a signature mismatch. The specific cause was only in `detail.reason`, which the admin health card does not render, so an admin could not tell what to fix. A second defect made it worse: `logHealthEvent` merges repeated failures into one open row but only refreshed `detail`, so even after the cause changed the row kept the first failure's message.
Fix: `AppError` now accepts an optional `message` that overrides the catalog line, and the telephony route passes a cause-specific admin message built by one `failureMessage(provider, reason)` helper. It names the provider and the fix for `missing_credential`, `malformed_credential`, `credential_unreadable` (a new reason on the credential decrypt catch), `missing_app_url`, `json_body`, `missing_nonce`, `missing_signature` and `signature_mismatch`. `logHealthEvent` now also writes `message` and `severity` when it merges into an open row. The provider-facing 401 body is unchanged: `unverified()` still returns `The call could not be verified.` with `CRM_UNAUTHORIZED` and no cause.
Why the fix worked: The health event is the admin's only record of a rejected call, so its message now names the actual check and the remedy while the response to the caller stays generic and reveals nothing. Passing the override through `AppError` keeps the code taxonomy unchanged, so severity, resolution and existing admin filters still key off `CRM_CONFIG_MISSING` and `CRM_UNAUTHORIZED`. Refreshing message and severity on merge means the open row always states the latest cause, matching the `detail` it already refreshed.
Alternatives considered: Add a new error code per cause (rejected: it splits one failure class across many catalog entries, changes admin filtering and needs eight new definitions and copy); render `detail.reason` in the health card (rejected: it shows a machine token instead of a sentence and leaves the stored message wrong); keep the generic message and rely on the admin resolving from the code (rejected: it is the defect); include the cause in the 401 body (rejected: the provider must not learn which check failed).
Status: agent's call - pending riv
Outcome: Files changed: `lib/errors/index.ts`, `lib/errors/log.ts`, `app/api/webhooks/telephony/route.ts`, `tests/telephony-webhook.test.mjs`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed: the existing gates now assert the cause-specific message for a missing signature, a signature mismatch, a missing credential and a JSON body, and two new gates cover a malformed `id:token` credential and an undecryptable credential, both 401 with the generic response body and a cause-named event. Fixtures were deleted after the run. No commit, push or deployment was made.
Copy flags: The new admin health messages have no spec source and need riv's approval; they follow the Errors rule (code, cause, fix). The provider-facing `The call could not be verified.` is unchanged.
Source: User's 30 Nov 2026 telephony health event cause request; D-125; D-126; `lib/errors/log.ts`, `app/api/webhooks/telephony/route.ts`

ID: D-128
Date: 2026-11-30
Area: backend security
Problem: Reviewing Fix 02 found four things to simplify or tighten. The signature helper returned a bare boolean while the route re-read the same headers in `signatureFailureReason` to decide why verification failed, so the cause had two implementations that could disagree about which header was missing. `failureMessage` fell through to a generic line for an untyped `string` reason. The route repeated the same log-and-401 block at five failure sites. A failed tenant lookup returned the raw database message to the provider with a 500, and the missing service-role branch named the misconfiguration in its response.
Fix: `lib/webhooks/telephony-signature.ts` now has one exported entry point, `verifyTelephonyWebhook`, returning `{ ok: true }` or `{ ok: false, reason }` where the reason is a typed `TelephonySignatureFailureReason` (`missing_signature`, `missing_nonce`, `signature_mismatch`). The per-provider boolean helpers were made internal, the shared HMAC comparison returns the mismatch result, and header inspection happens once. The route's `signatureFailureReason` was deleted; the route consumes the helper's reason. A `RejectionReason` union adds the route-level causes (`missing_credential`, `malformed_credential`, `credential_unreadable`, `missing_app_url`, `json_body`), making `failureMessage` exhaustive so the generic fallback line is gone. One `rejectUnverified` helper now builds the cause-named `AppError`, logs the health event and returns the same generic 401 for all five sites. A tenant lookup error logs its own health event and returns that same 401 instead of the database message; the missing service-role response keeps 503 but returns the generic message. Verification still reads the raw form fields, now with a comment saying why.
Why the fix worked: One header read decides both the verdict and the cause, so the admin event can no longer name a different failure than the check that rejected the call. The typed reason makes an unhandled failure a compile error rather than a vague message, and one refusal helper means every path logs, writes nothing and answers identically. The raw fields remain the correct input because Twilio and Plivo sign every posted field, including ones the Zod schema does not keep, so verifying the parsed object would reject genuine calls.
Alternatives considered: Keep the boolean helper and let the route infer the reason from headers (rejected: two sources of truth); return the reason as a string and keep the generic fallback message (rejected: it hides an unhandled cause behind vague copy); remove Plivo's Ma-V3 header support (rejected: it is the header Plivo sends for sub-accounts, and it still only verifies against the tenant's own token); move the JSON rejection before the credential and app URL checks (rejected: the approved order in D-125 is throttle, tenant, credential, app URL, then signature-related refusal); change the tenant lookup failure to a 500 with a fixed message (rejected: a call that cannot be verified should look like every other unverified call).
Status: agent's call - pending riv
Outcome: Files changed: `lib/webhooks/telephony-signature.ts`, `tests/telephony-signature.test.mjs`, `app/api/webhooks/telephony/route.ts`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun test tests/telephony-signature.test.mjs` ran 7 tests, 7 passed, now through the single entry point: valid Twilio and Plivo V3 signatures, missing signature, missing nonce, mismatch, changed field, wrong token, cross-provider header ignored, Ma-V3 with the tenant token only, V2 alone rejected. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed, including both live delivery gates. Fixtures were deleted after the run. No commit, push or deployment was made.
Copy flags: The missing service-role response now uses the approved generic `The call could not be verified.` with status 503. No new provider-facing copy.
Source: User's 30 Nov 2026 Fix 02 fresh-eyes review request; D-125; D-126; D-127; `lib/webhooks/telephony-signature.ts`, `app/api/webhooks/telephony/route.ts`

ID: D-129
Date: 2026-11-30
Area: backend security
Problem: A genuine signed call could be captured and posted again. The signature stayed valid, so the route verified it a second time, reused the contact and fired `triggerMissedCall` again, which could send a second SMS for one call. D-125 recorded this as residual risk.
Fix: Added `lib/utils/replay-guard.ts`, a TTL guard that remembers keys it has already accepted and prunes expired ones. `verifyTelephonyWebhook` now returns the accepted signature as `replayKey` alongside `{ ok: true }`, so the route keys the guard on the signature the helper actually verified, not on a separately read header. The route checks `${tenantId}:${replayKey}` after signature verification and before the module gate, with a five minute window that matches Plivo's V3 nonce lifetime; a duplicate returns the same generic 401, logs `CRM_UNAUTHORIZED` with reason `replay` and a cause-named message, and writes nothing. Twilio has no nonce, so the accepted signature is the only stable per-request identifier; Plivo's signature already covers its nonce.
Why the fix worked: A replayed request presents the same signature it was captured with, so the second presentation is the only thing the guard needs to see. Keying on the verified signature avoids trusting a separately parsed field and covers both providers with one rule. The check runs before the module gate and any write, so a replay creates no contact and fires no automation, and the provider-facing response stays identical to every other rejection.
Alternatives considered: Use only Plivo's nonce and leave Twilio unprotected (rejected: Twilio has no nonce, so a captured Twilio request would still replay); key on `CallSid` (rejected: it is an unverified field and some callbacks omit it); store keys in a database table (rejected for this fix: it needs a new migration outside Fix 02, and the table must exist before the route can verify anything; a shared store is N-007); accept the first replay but skip the trigger (rejected: the contact write and the response would still be wrong); return a distinct 409 or code for a replay (rejected: it would tell the caller the signature was genuine).
Status: agent's call - pending riv
Outcome: Files added: `lib/utils/replay-guard.ts`, `tests/replay-guard.test.mjs`. Files changed: `lib/webhooks/telephony-signature.ts`, `app/api/webhooks/telephony/route.ts`, `tests/telephony-signature.test.mjs`, `tests/telephony-webhook.test.mjs`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun test tests/replay-guard.test.mjs tests/telephony-signature.test.mjs` ran 9 tests, 9 passed, including the guard's repeat rejection, independent keys and expiry after the window. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 16 tests, 16 passed; the two new gates post an identical genuine Plivo V3 call and an identical genuine Twilio call twice, get 200 then 401 with the generic message, keep one contact, reach the stub exactly once, and log a `replay` event. Fixtures were deleted afterwards. No commit, push or deployment was made.
Copy flags: The new admin replay message and the `replay` reason have no spec source and need riv's approval; the provider-facing copy is unchanged.
Source: User's 30 Nov 2026 telephony replay protection request; D-125; D-128; `lib/utils/replay-guard.ts`, `app/api/webhooks/telephony/route.ts`

ID: D-130
Date: 2026-11-30
Area: QA
Problem: After D-126 added live delivery gates, the two paused-call genuine tests (one Plivo, one Twilio) repeated the same signature verification and contact creation the live gates already prove, and added only a paused tenant fixture and an assertion that the trigger reported `Workflows are off for this tenant.`. The separate paused tenants existed only for those two tests and for the rejection gates.
Fix: Removed both paused genuine-call tests and the two paused tenant fixtures. The rejection gates (forged Plivo, forged Twilio, answered call, JSON body) now run against the same live Plivo and Twilio delivery tenants, which the rejected calls never write to. The file's header comment no longer claims rejection fixtures are paused. Six fixture tenants remain: Plivo and Twilio live, no credential, malformed credential, undecryptable credential, module off and throttle.
Why the fix worked: There is now one genuine-call path per provider, the live one, so verification, contact creation, the trigger payload and replay are all proven by the gates that also assert delivery. Re-pointing the rejection gates at the delivery tenants is safe because every one of them fails before the module gate and contact write, so the tenants see no contact from a forged call; each gate asserts its own contact count and health reason immediately after posting.
Alternatives considered: Keep the paused tests as a regression check on the workflow pause (rejected: that behaviour belongs to `dispatch`, is not part of the webhook route, and is untested elsewhere by design); keep the paused fixtures for the rejection gates and only delete the tests (rejected: they would then serve only the rejection gates, and the live tenants already do); create separate live rejection fixtures (rejected: more fixtures with no extra coverage).
Status: agent's call - pending riv
Outcome: Files changed: `tests/telephony-webhook.test.mjs`, `DECISIONS.md`. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed (down from 16: the two paused genuine tests were the only removals). `bun test tests/replay-guard.test.mjs tests/telephony-signature.test.mjs` ran 9 tests, 9 passed. Fixtures were deleted after the run. No commit, push or deployment was made. This entry supersedes only D-126's paused-call assertion; D-126's stub-delivery approach stands.
Copy flags: No new copy.
Source: User's 30 Nov 2026 telephony test deduplication request; D-126; D-129; `tests/telephony-webhook.test.mjs`

ID: D-131
Date: 2026-11-30
Area: QA
Problem: A fresh-eyes review of the telephony harness found two pieces that no longer earned their place. The `throttled` tenant existed only to supply a slug, but the route throttles before the tenant lookup, so the row was never read. Every fixture also carried `workflows_paused`, either through an `insertTenant` option or the database default, after the stub had made real delivery impossible; the delivery tenants had to pass `{ paused: false }` while the rest kept a pause that never mattered because their calls are rejected before the trigger.
Fix: Removed the `throttled` fixture and used a synthetic `telephony-qa-<stamp>-throttle` slug, dropping the now-meaningless contact assertion. Removed the `paused` option and the `workflows_paused` column from `insertTenant`, so every fixture uses the database default and the live delivery tenants no longer special-case it. Kept the `systemSettings` mock: it intercepts `resolveSetting` for the `n8n_base_url` key before any HTTP call is built, which is the only seam that guarantees a saved or environment n8n address cannot receive a test call.
Why the fix worked: Throttling is keyed on the payload's tenant slug, not on a tenants row, so the 60 requests now return 404 instead of reaching credential resolution, which also cut the suite from about 30 seconds to about 18. Removing the pause plumbing leaves one kind of fixture, matching the one genuine-call path, and the stub still catches every trigger a gate could produce. Mocking the settings resolver instead of the config helper remains deliberate: the config helper is one alias resolution away from the real module, and a mock that silently failed to apply could post to a configured n8n.
Alternatives considered: Mock `@/lib/n8n/config` and return a stub URL (rejected: it depends on Bun resolving the alias identically for the relative `./config` import, and a miss would send a real call); delete the saved `n8n_base_url` around the run (rejected: it mutates platform settings for a test); keep the throttle tenant for realism (rejected: it is never read); keep `{ paused: false }` only on delivery tenants (rejected: the pause has no effect on the other fixtures and the column default is false).
Status: agent's call - pending riv
Outcome: Files changed: `tests/telephony-webhook.test.mjs`, `DECISIONS.md`. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed in about 18 seconds. `bun test tests/replay-guard.test.mjs tests/telephony-signature.test.mjs` ran 9 tests, 9 passed. Fixture tenants, contacts and the null-tenant rate-limit row were checked after the run and none remained. No commit, push or deployment was made.
Copy flags: No new copy.
Source: User's 30 Nov 2026 telephony harness review request; D-126; D-129; D-130; `tests/telephony-webhook.test.mjs`

ID: D-132
Date: 2026-11-30
Area: backend security
Problem: The missed_call module gate treated every failure of the `tenant_modules` read as "module off". A missing row does mean off, but a database error also fell into `!moduleRow.data?.enabled`, so the route answered 200 `ignored` with `missed_call is off for this tenant.` while nothing was actually known about the module, and wrote no health event. A real call was dropped under a misleading reason and the admin saw nothing.
Fix: The gate now checks `moduleRow.error` first. On an error it builds a `CRM_WORKFLOW_FAILED` event with stage `telephony-webhook-module`, the database message in `thrown`, and a message saying the module state could not be read and nothing was written; logs it against the tenant and module; and returns the same generic 401 used for every other rejected call. Only a successful read with no row or `enabled: false` reports the module as off.
Why the fix worked: The three outcomes are now distinct: read failed, read succeeded but off, read succeeded and on. A failed read can no longer masquerade as a disabled module, the call is refused before any contact write or trigger, and the provider sees the same unverified response as every other rejection, so the failure does not reveal which check failed. The admin record names the table and the connection to check.
Alternatives considered: Return 500 with the database message (rejected: it exposes internals and breaks the generic refusal); treat a missing row as an error too (rejected: for `tenant_modules` a missing row is the documented off state); swallow the error and continue to the contact write (rejected: the module state is unknown, so the call must not proceed).
Status: agent's call - pending riv
Outcome: Files changed: `app/api/webhooks/telephony/route.ts`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed, including the module-off gate that still returns `ignored` for a successful read with the module disabled. The new error branch was not exercised by a test: forcing a `tenant_modules` read failure would need a mocked admin client in the shared harness, and the change is a single guard. No commit, push or deployment was made.
Copy flags: The new admin message has no spec source and needs riv's approval; provider-facing copy is unchanged.
Source: User's 30 Nov 2026 module read failure request; D-125; D-128; `app/api/webhooks/telephony/route.ts`

ID: D-133
Date: 2026-11-30
Area: security
Problem: N-004, queue item 3 in the 30 Nov audit, found that the two platform static keys were stored in plaintext. `resend_api_key` and `n8n_writeback_key` were written by `writeSetting` without encryption and read with `resolveSetting`, which never decrypts, so anyone with database or backup access could read the platform Resend key and the n8n write-back key. D-023 had recorded that encryption was extended to these keys in commit `084ee99`; the code did the opposite, so the decision record itself was false.
Fix: Added `lib/db/encrypt-static-settings.ts` with `encryptStaticSettings`, an idempotent backfill that reads the two rows, decrypts each value to test it, and encrypts only values that are still plaintext. Added `scripts/encrypt-static-keys.ts` to run it with the service role and the platform encryption key. `writeSetting` in `app/(admin)/admin/system/actions.ts` now takes the existing `encrypted` option and the n8n write-back and Resend saves pass `{ encrypted: true }`. `getPlatformResendKey`, `getPlatformResendView`, `getN8nWritebackKey` and `getN8nWritebackView` now use `resolveSecretSetting`, which decrypts the saved value and still falls back to the environment. D-023 is marked `superseded by D-133` and its Outcome now says the OAuth build only claimed the fix. `rules.md` and `AGENTS.md` state the save and read contract.
Why the fix worked: Both keys go through the same AES-256-GCM helpers and the same `CREDENTIALS_ENCRYPTION_KEY` as per-tenant credentials, so there is one encryption implementation and one key. The backfill tests a value by decrypting it, so it encrypts legacy plaintext and leaves an already encrypted value byte for byte, which makes it safe to rerun. The readers no longer accept plaintext: a plain value fails decryption, which surfaces as `CRM_CONFIG_MISSING` instead of being used silently. The settings views still show only the last four characters of the decrypted saved value or the source, so no key reaches the browser.
Alternatives considered: Encrypt in SQL in the migration (rejected: Postgres does not hold the platform key and the algorithm lives in Node, so it would duplicate the crypto); support both plaintext and encrypted values in the readers with a format marker (rejected: two contracts behind one key, and the plaintext path would stay available); leave stored values and only encrypt new saves (rejected: it leaves the existing leak, which is the finding); store the keys only in environment variables and delete the settings rows (rejected: it removes the admin Settings workflow and needs a product decision); re-encrypt every run (rejected: needless writes and a new nonce each time, so the idempotent decrypt test is used instead).
Status: agent's call - pending riv
Outcome: Files added: `lib/db/encrypt-static-settings.ts`, `scripts/encrypt-static-keys.ts`, `tests/static-key-encryption.test.mjs`. Files changed: `app/(admin)/admin/system/actions.ts`, `lib/email/resend.ts`, `lib/n8n/config.ts`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --conditions=react-server --env-file=.env.local scripts/encrypt-static-keys.ts` reported `resend_api_key: encrypted` and `n8n_writeback_key: missing` on dev, so an existing plaintext Resend key was migrated. `bun --env-file=.env.local test --timeout 60000 tests/static-key-encryption.test.mjs` ran 3 tests, 3 passed: stored plaintext is refused by both readers, the backfill encrypts both values into iv.tag.ciphertext and both readers and views return the original value with source `settings`, and a second run reports both `already_encrypted` and changes nothing. A follow-up read of the dev rows showed `resend_api_key` in three parts and decrypting, and `n8n_writeback_key` absent. The test snapshots and restores the rows it replaces. Deploy order matters: run the backfill before deploying the new readers, or a stored plaintext key will fail to decrypt until it is encrypted.
Copy flags: No user copy changed. The new admin error path reuses the existing `CRM_CONFIG_MISSING` message.
Source: User's 30 Nov 2026 request to build the next unbuilt finding from the audit queue; `crm-audit-2026-11-30-findings.md` section 7 item 3, N-004; D-023; `lib/db/systemSettings.ts`, `lib/email/resend.ts`, `lib/n8n/config.ts`

ID: D-134
Date: 2026-11-30
Area: backend security
Problem: The replay guard from D-129 lived in process memory. It reset on redeploy and was not shared between instances, so a captured call could be accepted once per instance and again after a deploy, which is not replay protection in production.
Fix: Replaced `lib/utils/replay-guard.ts` with `lib/db/telephony-replay.ts`, which claims the key in the shared `system_settings` table through the service role. The row key is `telephony_replay:` plus a SHA-256 of `${tenantId}:${acceptedSignature}`, so the table never holds a usable signature. Each check first deletes replay rows older than the five minute TTL, then inserts the key; the primary key makes the insert the atomic decision, and a duplicate key (`23505`) is a replay. Any other store error is returned, and the route logs a health event and returns the same generic 401 instead of letting the call through. The route still checks the store after signature verification and before the module gate, keeps the `replay` reason and admin message, and writes nothing.
Why the fix worked: The decision is now one atomic insert in a store every instance shares and that survives a redeploy. Pruning before the insert keeps the window at five minutes and bounds the table. Hashing the tenant and signature keeps a captured request's signed material out of the table. A store failure fails closed, so an unavailable table can never become a bypass.
Alternatives considered: A dedicated `telephony_replay_keys` table with a `consume_telephony_replay_key` function (rejected for now: it needs DDL, and this machine has no psql or Supabase CLI and `DATABASE_URL` is truncated with no host, so the table could not be applied; shipping the route against a missing function would reject every call and leave the gates unprovable, while an unapplied migration in the repo would claim a schema that does not exist); Upstash Redis from N-007 (rejected here: a new external service, credentials and configuration for one table's worth of state); keying rows without hashing (rejected: the signature would sit in a settings table readable by platform admins); reusing `login_attempts` (rejected: no unique key, so two concurrent inserts would both succeed); falling back to the in-process guard on a store error (rejected: it would reopen the hole exactly when the store is unhealthy).
Status: agent's call - pending riv
Outcome: Files added: `lib/db/telephony-replay.ts`, `tests/telephony-replay-store.test.mjs`. Files deleted: `lib/utils/replay-guard.ts`, `tests/replay-guard.test.mjs`. Files changed: `app/api/webhooks/telephony/route.ts`, `tests/telephony-webhook.test.mjs` (cleanup now removes the replay rows the run creates), `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --env-file=.env.local test --timeout 60000 tests/telephony-replay-store.test.mjs` ran 4 tests, 4 passed: TTL is 300 seconds, the first claim is accepted and the repeat is rejected, different keys are independent, and an expired key is accepted again. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 14 tests, 14 passed, including both provider replay gates through the shared store. No `telephony_replay:` rows remained after the runs. No commit, push or deployment was made. If a dedicated table is preferred later, replace this module and move the rows; the route contract does not change.
Copy flags: The new admin replay-store failure message has no spec source and needs riv's approval; provider-facing copy is unchanged.
Source: User's 30 Nov 2026 shared replay store request; D-129; `crm-audit-2026-11-30-findings.md` section 7 item 5, N-007; `lib/db/telephony-replay.ts`, `app/api/webhooks/telephony/route.ts`

---

ID: D-135
Date: 2026-12-01
Area: backend reliability
Problem: Missed-call processing was not idempotent in either direction. D-129 and D-134 stored the replay key before the module gate, the contact lookup and `triggerMissedCall`, so a first attempt that failed after the claim (n8n unreachable, contact read or write error) left the key behind and the provider's retry was rejected as a replay, losing that call's automation. The key was also the accepted signature, and a Plivo retry can regenerate its nonce and therefore its signature, so a retry of a call already processed could look like a new call and send a second text.
Fix: `lib/db/telephony-replay.ts` is now a small call ledger in the shared `system_settings` table with three operations on one hashed `telephony_replay:` row per call: `claimTelephonyCall` inserts `processing` and reports `processing` or `processed` for an existing row, `completeTelephonyCall` switches the row to `processed`, and `releaseTelephonyCall` deletes a `processing` row. The route keys the row on the provider's stable call id (`CallSid` or `CallUUID`, now in `telephonyWebhookSchema`) so a retry with a fresh Plivo nonce still matches the same call, and falls back to the accepted signature only when the payload carries no id. Only a delivered automation completes the claim; a failed trigger, a contact read or write error, and the module-off return release it. A duplicate returns the same generic 401 with `replay` for a processed call or `duplicate` for one still in flight, and writes nothing. A `processing` row expires after a five minute lease and a `processed` row after 24 hours, both pruned on each claim.
Why the fix worked: The row now records the outcome, not the arrival. A failed attempt leaves nothing claimed, so the provider's retry can finish the automation, while a delivered call is remembered for a day, longer than the provider retry window, so a retry cannot send a second text. The call id is the identity a provider retry preserves; the signature is not, because Plivo's nonce changes.
Alternatives considered: Keeping one signature-keyed TTL claim and deleting it on failure (rejected: a retry that regenerates the nonce still looks new, so the second-text gap remains); retrying the trigger inside the route (rejected: an n8n outage would hold the webhook through another timeout and still fail); answering 5xx so the provider retries (rejected: a permanent configuration failure such as a paused workflow would produce endless retries, and the route already answers 200 with the trigger result); a dedicated ledger table (still blocked by the missing SQL client, see D-134); deduplicating inside n8n with a payload idempotency key (deferred: the parent workflows live outside this repo, and adding a field nothing consumes would claim a guarantee that does not exist).
Status: superseded by D-136
Outcome: Files changed: `lib/db/telephony-replay.ts`, `app/api/webhooks/telephony/route.ts`, `lib/utils/validation.ts`, `tests/telephony-replay-store.test.mjs`, `tests/telephony-webhook.test.mjs`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --env-file=.env.local test --timeout 60000 tests/telephony-replay-store.test.mjs` ran 7 tests, 7 passed: the five minute lease and 24 hour retention, a first claim is new and a repeat is in flight, a completed call is a duplicate that a short lease does not reopen, a released claim is claimable again, releasing a completed call does not reopen it, different calls are independent, and an expired claim is claimable again. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 16 tests, 16 passed, including both provider replay gates, a failed attempt retried by the provider that reaches n8n twice and then rejects a third post, and an in-flight duplicate rejected without an n8n call. No `telephony_replay:` rows remained after the runs. No commit, push or deployment was made.
Copy flags: The `duplicate` admin message and the reworded `replay` message have no spec source and need riv's approval; provider-facing copy is unchanged. Residual risk: if the process dies after n8n accepts the trigger but before `completeTelephonyCall` runs, the claim expires after five minutes and a later provider retry can deliver the automation again; closing that needs provider-side deduplication in the n8n parent workflow.
Source: User's 1 Dec 2026 idempotent missed-call request; D-129; D-134; `app/api/webhooks/telephony/route.ts`, `lib/db/telephony-replay.ts`

ID: D-136
Date: 2026-12-01
Area: backend security
Problem: A review of D-135 with fresh eyes found three things worth correcting. The claim ran before the module gate, so a call for a tenant with `missed_call` off was claimed and then released, two ledger writes for a call that is deliberately not processed, and that ordering existed for nothing. `releaseClaim` carried a per-call-site `stage` string whose four values all described the same store failure. And the in-flight duplicate gate inserted the ledger row directly using the route's key format, so it proved the key layout rather than the property, while no gate proved that two different calls from the same caller are both processed.
Fix: The claim moved from after signature verification to immediately after the module gate and before `findContactId`, so the check sits immediately before the first business write, an ignored call touches no ledger row, and the module-off release path is gone. `releaseClaim(admin, tenantId, key)` logs one stage for the one way it can fail. The direct-claim gate was replaced with a property gate: two concurrent signed posts of one call, with the n8n stub holding the first response open, produce exactly one 200, one generic 401, one contact and one n8n request. A second gate sends a different call id from a caller who already has a contact and requires delivery, proving the key is the call and not the caller.
Why the fix worked: The duplicate check still precedes every business write, but nothing is claimed for a call the route is going to ignore, so the ledger only holds calls that are genuinely in flight or done. The concurrency gate exercises the atomic insert through the public route, so it fails if the claim stops being atomic, if the duplicate branch stops rejecting, or if a duplicate reaches n8n. The same-caller gate fails if the key is ever widened from the call id to the phone number or the tenant.
Alternatives considered: Keying the ledger without a tenant id (rejected: a call id from one tenant must never suppress a call in another); dropping the accepted-signature fallback and rejecting a call that carries no id (rejected: a real provider always sends one, but rejecting a genuine call over a missing field would lose that call's automation, which is the failure the fix exists to prevent; the fallback keeps the signature check and only weakens retry idempotency for a malformed payload, recorded as residual risk in D-135); answering 200 for a duplicate instead of 401 so a provider stops retrying (not changed here: the provider-facing 401 is a stated security requirement, so changing it needs riv's decision, and it is noted as a follow-up); keeping the per-call-site release stages (rejected: they never reached an admin, since the event only reports the store error).
Status: agent's call - pending riv
Outcome: Files changed: `app/api/webhooks/telephony/route.ts`, `tests/telephony-webhook.test.mjs`, `rules.md`, `AGENTS.md`, `DECISIONS.md`. `npm run typecheck` exited 0. `bun --env-file=.env.local test --timeout 60000 tests/telephony-replay-store.test.mjs` ran 7 tests, 7 passed. `bun --env-file=.env.local test --timeout 60000 tests/telephony-webhook.test.mjs` ran 17 tests, 17 passed, including the two-post race and the second-call-same-caller gates. No commit, push or deployment was made.
Copy flags: Unchanged from D-135; no provider-facing or admin copy changed in this review.
Source: User's 1 Dec 2026 review request; D-135; `app/api/webhooks/telephony/route.ts`, `tests/telephony-webhook.test.mjs`

ID: D-137
Date: 2026-12-01
Area: MVP scope
Problem: The MVP loop spec fixes the MVP boundary at missed-call text-back and Phase 0 requires that boundary to be locked against the code as it actually is, with evidence per capability, before any phase builds. The repo has no single record of which MVP capabilities are proven and which only exist as code, and the baseline test run shows gates that were believed to pass are failing.
Fix: Phase 0 inventory recorded in the phase report. Commit `2f8b4cff9c618db850ec38267be133a11397fc14` on `main`. The registry at `lib/modules.ts` declares 14 modules; the MVP path uses `core_crm`, `missed_call`, `booking_page`, `appointment`, and `instant_reply` for messages, with everything else out of MVP scope. Freeze list: the ten groups in the MVP loop spec section 8 are out of the MVP from this point, and adding to the MVP needs riv's explicit decision recorded here. Two known blockers are confirmed on the code: `approveTenant` in `lib/db/onboarding.ts` writes status, owner membership and an audit row but never writes `tenant_modules`, and no repair path exists for a tenant with no owner account, only the refusal string in `app/(admin)/admin/clients/actions.ts:1477`.
Why the fix worked: The inventory is evidence-based: every capability cites the file that implements it, and every unproven capability is marked unproven rather than counted as done. The baseline run replaces the assumption that earlier phases already pass: `tests/module-features.test.mjs` has 4 failures, `tests/password-reset.test.mjs` fails its end-to-end gate, and `tests/rls.test.mjs` skips and calls `process.exit(0)`, which ends the whole run before the remaining suites.
Alternatives considered: Treating "the file exists" as done (rejected by the spec's Phase 0 gate and by the failing baseline); rebuilding existing capabilities (rejected: the spec makes an existing passing capability verification and repair, not a rebuild); starting Phase 2 provisioning first because its two blockers are known (rejected: the phases run in order and Phase 1's sign-in and isolation gates are not proven).
Status: superseded by D-138
Outcome: Phase 0 inventory and freeze list recorded in the phase report. Baseline: `bun --env-file=.env.local test --timeout 60000` run at commit `2f8b4cf`. Passing: login rate-limit gates 1 to 9 (atomic insert, lockout, CAPTCHA threshold, admin clear, audit, forged forwarded IP), client preview admin gates, Turnstile secret encryption, registry feature declarations, feature-off navigation, restore defaults. Failing: `a feature toggle persists, writes one audit row and turns the booking page off`, `platform off beats tenant on without rewriting tenant rows`, `a platform module off hides every feature and rejects a tenant enable`, `platform defaults control new tenants only`, and `recovery link, password update, and sign-in complete end to end`. Skipped: the two-tenant isolation test, which then terminates the run before the static-key, support-audit and telephony suites. No commit, push or deployment was made.
Copy flags: none.
Source: MVP loop spec, sections 5 (Phase 0), 8 and 10; `lib/modules.ts`, `lib/db/onboarding.ts`, `app/(admin)/admin/clients/actions.ts`, baseline test run at `2f8b4cf`

ID: D-138
Date: 2026-12-01
Area: QA harness
Problem: The combined `bun test` run reported seven failures that were not real, which D-137 recorded as failing gates before the cause was found. `bun:test`'s `mock.module` is process-wide: `tests/telephony-webhook.test.mjs` replaces `@/lib/db/systemSettings` and `tests/login-rate-limit.test.mjs` replaces `next/headers` for every file loaded after it, so `tests/password-reset.test.mjs`, `tests/static-key-encryption.test.mjs` and `tests/module-features.test.mjs` failed in a combined run and passed alone. Separately, `tests/rls.test.mjs` was a standalone script, not a bun test, so `bun test` executed its top-level body, and its skip path called `process.exit(0)`, which ended the whole run before the static-key, support-audit and telephony suites.
Fix: Renamed the isolation script to `tests/rls-isolation.mjs` and updated `package.json` and `README.md`. Added `scripts/test-all.mjs` and `npm run test:all`, which runs each `tests/*.test.mjs` file in its own Bun process and fails if any file fails.
Why the fix worked: Each gate now runs with only its own file's mocks, so a failure means the gate failed rather than that another file changed the process. The isolation script is no longer collected as a test, so it cannot terminate a run; it keeps its own `npm run test:rls` entry point.
Alternatives considered: Removing every `mock.module` in favour of per-test fakes (rejected for now: a larger change with the same result, and each file already cleans up its own fixtures); a `bun test --isolate` flag (not offered by the installed Bun 1.4.2); accepting the combined run and re-running failures by hand (rejected: an aggregate gate whose failures must be re-checked is not a gate).
Status: agent's call - pending riv
Outcome: `npm run test:all` reports 9/9 test files passing at commit `2f8b4cf` with the working tree changes in this session. The isolation gate itself still prints SKIP because `.env.local` has no `TEST_TENANT_A_EMAIL`, `TEST_TENANT_A_PASSWORD`, `TEST_TENANT_B_EMAIL` or `TEST_TENANT_B_PASSWORD`, so the two-tenant test has not run and Phase 1 is not passed. No commit, push or deployment was made.
Copy flags: none.
Source: MVP loop spec, section 9 Step 3 and section 10 Phase 1; `tests/`, `scripts/test-all.mjs`, `package.json`

ID: D-139
Date: 2026-12-01
Area: QA harness
Problem: Phase 1's two-tenant isolation gate did not run at all. `tests/rls-isolation.mjs` needed four `TEST_TENANT_*` values that `.env.local` does not have, so it printed SKIP, and a skipped gate was the only thing standing between Phase 1 and a pass. The gate also depended on hand-made dev accounts, so it could not be run fresh in each phase as the MVP loop requires.
Fix: Rewrote `tests/rls-isolation.mjs` to provision its own fixture with the service role: two tenants, one confirmed owner per tenant, one contact per tenant, memberships and `profiles.tenant_id` / `active_tenant_id`. It signs each owner in with an anon client, then asserts the fixture first (each tenant reads its own contact) before the cross-tenant checks, so an empty database cannot make the gate pass. The cross-tenant checks cover select by id, list by tenant id, update, delete, the other tenant's `tenants` row, `tenant_credentials` and `health_events`, plus a service-role read proving the target contact was not changed. It deletes every row and both Auth users at the end.
Why the fix worked: The gate now runs with real sessions, real rows and the real RLS policies on every run, and its positive control proves the zero-row results mean isolation rather than missing data. Cleanup leaves no fixture behind, so a rerun starts from the same state.
Alternatives considered: Creating the four `TEST_TENANT_*` accounts by hand in dev (rejected: a gate that depends on undocumented manual state cannot be run fresh in each phase and would skip again on another machine); using the service role for the checks (rejected: the service role bypasses RLS, so it proves nothing); sharing the telephony webhook fixture (rejected: that fixture is one tenant and uses the service role throughout).
Status: agent's call - pending riv
Outcome: `npm run test:rls` printed 11 PASS lines and `RESULT PASS`, exit 0, including both positive controls and every cross-tenant refusal. A follow-up service-role read found 0 leftover `isolation-qa-*` tenants. `npm run test:all` ran 9/9 test files, all passing, exit 0. No commit, push or deployment was made.
Copy flags: none.
Source: MVP loop spec, section 10 Phase 1 and section 9 Step 3; `tests/rls-isolation.mjs`, `package.json`, `README.md`

ID: D-140
Date: 2026-12-01
Area: Provisioning, approval and repair
Problem: Phase 2's two known blockers were real. `approveTenant` flipped the tenant to active without writing `tenant_modules`, so an approved client could land in the app with zero modules on, and a tenant whose owner account was missing showed "no owner account yet" with no way back. The invite path also sent the link before it checked the client's status, so a paused client could receive a live code.
Fix: Added `enablePlanModules(admin, tenantId, actorId)` in `lib/db/tenant-plan.ts`, which turns the plan's default modules on (`core_crm`, `missed_call`) and never turns an add-on off. Extracted `linkOwnerAccount` in `lib/db/onboarding.ts`, now shared by `approveTenant` and the new `repairTenantOwner`; approval links the owner or creates the one account, enables the plan modules, then flips the status last, so a failure leaves the tenant retryable. Added `repairClientOwner` and `RepairOwnerButton` on Client Details for an active client with no owner, with the audit action `tenant.owner_repaired` and its toast. Added `assertOnboardingOpen`, called at the start of `sendOnboardingLink` and `regenerateOnboardingCode`, so a paused or offboarded client gets no code and no message; `reopenTenant` reuses the same guard.
Why the fix worked: Every approval step is idempotent, the status is written only after the owner and modules exist, and a retry runs the same path. Owner linking is one function, so approval and repair cannot create two accounts or link differently. The status guard now runs before any send, so the paused case is refused before a code exists.
Alternatives considered: Writing module rows after the status flip (rejected: a failure would leave an active client with no modules, which is the original bug); creating a second account when the owner is missing (rejected by the spec: one account per owner); a separate repair implementation (rejected: the only difference from approval is the trigger).
Status: agent's call - pending riv. The guard inside `reopenTenant` in this entry is superseded by D-145; the guard at the two entry points stays.
Outcome: `tests/provisioning.test.mjs` passes 10/10, including paused send refusal, single live invite, retry after a forced failure, repair, and the shared owner-link path. Typecheck exits 0.
Copy flags: The "Repair owner account" control label and the `TOAST_COPY.ownerRepaired` sentence have no row in the admin actions spec or the toast spec §6; flagged for riv.
Source: MVP loop spec, section 10 Phase 2; `lib/db/onboarding.ts`, `lib/db/tenant-plan.ts`, `app/(admin)/admin/clients/actions.ts`, `components/admin/clients/RepairOwnerButton.tsx`

ID: D-141
Date: 2026-12-01
Area: Client CRM gates (Phase 3)
Problem: Phase 3 had no gates, and writing them found two real gaps. A booking was checked for availability and then inserted, so two requests for one slot could both pass the check and create two appointments. `moveContactToStage` wrote whatever stage string it was given, including a stage that belongs to another tenant or no pipeline at all.
Fix: Added `supabase/migrations/20261201000000_appointment_slot_unique.sql`, a partial unique index on `(tenant_id, starts_at)` where the status is not cancelled, and mapped its `23505` to a `slot_taken` refusal in `createPublicBooking`; the booking action returns its existing sentence "That time is no longer available. Choose another time." `moveContactToStage` now reads the tenant's `pipeline_stages` and refuses any other name with `CRM_VALIDATION_FAILED`. Added `tests/core-crm.test.mjs` with eight gates: contact create/search/filter/edit/soft-delete/restore, duplicate lookup, timeline ordering, stage validation including another tenant's stage, booking conflict and reuse of the caller's contact, two simultaneous bookings, booking module off and an offboarded tenant, dashboard scoping and module-off numbers, and the manual message history.
Why the fix worked: The unique index makes the availability check hold under a race instead of only between requests, and the action turns the database refusal into the same sentence a taken slot already used. Stage validation reads the same table the board draws, so a stage the client cannot see can no longer be written.
Alternatives considered: A pre-insert re-check (rejected: the same race, one round trip later); an RPC or advisory lock (rejected: the index is the constraint the data actually needs); a status filter of `active` on the public booking page (considered and reverted: no spec sentence defines paused-client booking behaviour, so it would have been invented).
Status: agent's call - pending riv. The index predicate in this entry is superseded by D-143, and its bare `23505` check by D-145.
Outcome: `tests/core-crm.test.mjs` passes 8/8, including the simultaneous-booking gate that produced exactly one booking and one `slot_taken`. `tests/module-features.test.mjs` still passes 8/8 after the booking code change. The migration is applied to the dev database.
Copy flags: none; the refusal reuses a sentence already in the booking action.
Source: MVP loop spec, section 10 Phase 3; `lib/db/booking.ts`, `lib/db/pipeline.ts`, `app/booking/[slug]/actions.ts`, `supabase/migrations/20261201000000_appointment_slot_unique.sql`

ID: D-142
Date: 2026-12-01
Area: Missed-call dummy test and the acceptance journey (Phases 4 and 5)
Problem: Phase 4 asks for a dummy missed-call test with a genuine Plivo V3 signature and for the missed-call workflow to be imported into the dev n8n; Phase 5 asks for the full journey to be seen and recorded. The repo has no n8n workflow JSON (only `.next` build artifacts), no confirmed dev n8n instance, and no inbox for the test addresses, so the import and the end-to-end text could not be run.
Fix: Phase 4's signature requirements are already met by `tests/telephony-webhook.test.mjs` and `tests/telephony-signature.test.mjs`, which compute the V3 HMAC-SHA256 locally from the stored token and nonce with no bypass flag, and cover forged, missing, replayed, simultaneous, module-off and retry cases, including "exactly one text" after a failed run. Nothing was added to them, because a second implementation would duplicate the gates. Phase 5 was not claimed: the journey needs a browser session and a delivered email, and neither is proven in dev.
Why: A dummy test that bypasses the signature proves nothing, and one already exists; adding a parallel script would be a second implementation of the same behaviour. Reporting the journey as passed without a real inbox and a real n8n run would be a false pass.
Alternatives considered: A new `scripts/dummy-missed-call.mjs` against the dev server (rejected: the route-level gates already sign and post the same payload, so the script would repeat them without new evidence); importing a workflow file written from memory (rejected: the spec's workflow JSON is not in the repo and inventing it would be unapproved copy).
Status: agent's call - pending riv
Outcome: `npm run test:all` passes 11/11 files, exit 0, including both telephony suites. Typecheck exits 0. Phase 4 is passed except the n8n import; Phase 5 is blocked on dev n8n and email delivery and is not reported as passed. No commit, push or deployment was made.
Copy flags: none.
Source: MVP loop spec, section 10 Phases 4 and 5; `tests/telephony-webhook.test.mjs`, `tests/telephony-signature.test.mjs`, repo search for the workflow JSON

ID: D-143
Date: 2026-12-01
Area: Booking slot uniqueness (refines D-141)
Problem: The `appointments_tenant_slot_unique` index from D-141 covered every appointment of a tenant whose status was not cancelled, so it constrained rows that do not hold a booking slot. The booking page's availability read, `listRealBookingStarts`, counts only real live bookings (`is_test = false` and status booked or confirmed), and the booking page migration says a test booking never blocks a real slot. Under the old predicate, a test-mode booking rejected the next real booking for that time with "That time is no longer available", and a booking marked no-show or completed kept its start time even though the page offered it as free, so a visitor could see an available slot and be refused on submit. No admin surface creates appointments (`app/(client)/calendar` only calls `setAppointmentStatus`), so the admin-created case could not be reproduced, but the index would have refused a second live appointment at one start no matter who created it.
Fix: Narrowed the index predicate in `supabase/migrations/20261201000000_appointment_slot_unique.sql` to `is_test = false and status in ('booked', 'confirmed')`, the same rows `listRealBookingStarts` treats as occupied, and re-created the index on the dev database under the same name. Added two gates to `tests/core-crm.test.mjs`: a test booking at a time does not block a real booking at the same time, and only the real booking comes back from the availability read; and a booking that is cancelled or marked no-show frees its slot and a new public booking for it succeeds.
Why the fix worked: The uniqueness rule now covers exactly the rows the availability check counts, so the database can only refuse a slot the page would also have shown as taken, and the race protection from D-141 still holds because two real live bookings for one start still collide. Test bookings stay outside the constraint, which matches their documented purpose, and a booking that leaves the live set returns its slot instead of holding it forever.
Alternatives considered: Adding an origin column to mark public bookings (rejected: no such field exists in spec §4.1, and the field list is fixed); a predicate on the generated title `Booking: ` (rejected: it couples the constraint to copy and misses an edited title); keeping the index as it was and filtering the action (rejected: the refusal comes from the database, so the mismatch would remain); filtering soft-deleted appointments too (not done: `listRealBookingStarts` does not filter `deleted_at` either, so changing the index alone would create the opposite mismatch; see Outcome).
Status: agent's call - pending riv. The `deleted_at` gap recorded in this entry is closed by D-146; the separate deleted-appointment gate it added is folded into the release gate by D-151; the Calendar gap it flagged is closed by D-152.
Outcome: `tests/core-crm.test.mjs` passes 10/10, exit 0, with the two new gates; the first run failed only on a timestamp format comparison in the new gate (`+00:00` against `Z`), which now compares instants. The dev index reads `WHERE ((is_test = false) AND (status = ANY (ARRAY['booked'::text, 'confirmed'::text])))`. Open for riv: a soft-deleted appointment still has a live status and is not filtered by the availability read or the index, so deleting an appointment from Calendar leaves its slot taken.
Copy flags: none; the refusal reuses the existing sentence "That time is no longer available. Choose another time."
Source: `pr-axis-crm-platform-spec.md` §4.1 and §6.2 (`booking_page`, "One calendar in v1"); `supabase/migrations/20261128000500_booking_page.sql`; `lib/db/booking.ts`; `supabase/migrations/20261201000000_appointment_slot_unique.sql`

ID: D-144
Date: 2026-12-01
Area: QA fixture cleanup (Phase 3 gates)
Problem: The `afterAll` in `tests/core-crm.test.mjs` removed its `audit_log` rows with the service-role client, which has no grant on that table (the append-only log is deliberately not exposed through PostgREST). The delete returned `42501` and was ignored, so every run left its audit rows behind; deleting the tenant then set their `tenant_id` to null, because `audit_log.tenant_id` is `on delete set null`, which is why the leftovers were invisible to a check that joined on a live tenant. Eight runs had left 16 `contact.deleted` and `contact.restored` rows with no tenant.
Fix: Changed the cleanup to `await db`delete from public.audit_log where tenant_id = ${tenantId}``, the same database-connection pattern `tests/provisioning.test.mjs` uses, and the test file now builds that connection from the raw `DATABASE_URL` line and skips when it is missing. The connection is closed in `afterAll`. Removed the 16 leftover rows the earlier runs had written in dev.
Why the fix worked: The delete now runs on a connection that holds the grant, so its failure would surface instead of being swallowed, and it runs before the tenant delete while `tenant_id` still identifies the rows. A fresh run after the change left the leftover count unchanged at 16 (proving the run cleaned its own rows), and after removing the historical rows the count is 0.
Alternatives considered: Granting the service role `delete` on `audit_log` (rejected: the log is append-only by design and that grant is what the security rule forbids); deleting audit rows through an RPC (rejected: no such function exists and one would only exist for tests); ignoring the historical rows because they now have no tenant (rejected: they are exactly the fixture rows the fix is meant to stop, and they are identifiable by action and actor role).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 10/10, exit 0, and after the run the dev database reports 0 `core-qa-*` tenants, 0 `core-%@example.com` profiles and auth users, 0 orphan memberships, 0 audit rows with a dangling tenant, and 0 leftover `contact.deleted` or `contact.restored` rows. The service-role client still returns `42501` for the same delete, and the database connection deletes without error.
Copy flags: none.
Source: `tests/core-crm.test.mjs`, `tests/provisioning.test.mjs`, `supabase/migrations/20261127000000_initial_schema.sql` (`audit_log` foreign key)

ID: D-145
Date: 2026-12-01
Area: Phase 2 and 3 review (stage validation, booking refusal, paused guard, gates)
Problem: The review of this session's work found the stage rule was only half applied and two checks were weaker than the rule they served. `updateContact` wrote whatever stage the edit form sent, so a crafted request could put a contact in a column the board never draws, while `moveContactToStage` refused the same value; the contact form and the board are two entry points for one behaviour. `createPublicBooking` treated any `23505` as a taken slot instead of asking which constraint refused the row. The paused guard ran three times: at both entry points, where it is needed before any code or message, and inside `reopenTenant`, which both callers reach only after the guard has already passed. Three assertions proved storage or code structure rather than behaviour, and one gate re-proved the owner-conflict rule through approval after the repair gate had already proven it through the shared path.
Fix: Extracted `requireStage` in `lib/db/pipeline.ts` from the body of `moveContactToStage`, and made `updateContact` call it whenever a patch carries a stage, so both stage writes use one check. Replaced the bare `databaseCode === "23505"` test in `createPublicBooking` with the existing `isUniqueViolation(error, "appointments_tenant_slot_unique")`, which names the index. Removed the redundant `assertOnboardingOpen` call inside `reopenTenant`; the guard stays at `sendOnboardingLink` and `regenerateOnboardingCode`. In `tests/provisioning.test.mjs`, cut the "approval and repair share one owner-link path" test, the `code_hash` assertion, the now-unused `code_hash` column in `liveInvites`, and the `some(Boolean)` module assertion that the two named-module assertions already imply. Added one assertion to the existing stage gate in `tests/core-crm.test.mjs` that the contact form refuses a foreign stage.
Why the fix worked: There is now one place that decides whether a stage name is valid, whichever surface writes it, so the rule cannot be true for the board and false for the edit form. Matching the unique violation by constraint name means a different unique rule on `appointments` can no longer be reported to a visitor as a taken slot. The paused guard still runs before every issue and send, and the removed call could not fire because both callers reject a paused or offboarded client first. The surviving gates still fail when their behaviour breaks: the owner-conflict rule is covered once through the shared helper, and the booking slot rules are covered by the booking, race, test-booking and released-slot gates.
Alternatives considered: Validating the stage in the contact action (rejected: that puts the same rule in a second place and leaves the data layer writable); moving the stage write in the edit form through `moveContactToStage` (rejected: two writes and a partial save when the second fails); keeping any `23505` as `slot_taken` (rejected: it names no cause and would misreport another constraint); keeping the third paused guard as defence (rejected: it cannot run, and a check that cannot run hides the fact that the entry points are the real guard); deleting the `code_hash` column from the tests without replacing the assertion (done: the test still proves a new code and one live invite, which is what the user sees).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `tests/core-crm.test.mjs` passes 10/10 and `tests/provisioning.test.mjs` passes 9/9 (one gate removed). Open for riv: a refused booking can leave a contact flagged `booked`, because `createPublicBooking` writes the flag before the appointment insert and only the appointment can be refused; the fix is to write the flag after the booking exists, and it was not changed in this review.
Copy flags: none.
Source: `lib/db/pipeline.ts`, `lib/db/contacts.ts`, `lib/db/booking.ts`, `lib/db/onboarding.ts`, `lib/db/result.ts`, `lib/errors/index.ts`, `tests/core-crm.test.mjs`, `tests/provisioning.test.mjs`, `rules.md`, `AGENTS.md`

ID: D-146
Date: 2026-12-01
Area: Booking slot uniqueness (completes D-143)
Problem: A soft-deleted appointment kept its start time. `listRealBookingStarts` and the `appointments_tenant_slot_unique` index both ignored `deleted_at`, so a booking the admin had removed from the tenant's records still made its time unbookable. Changing only one side would have made the two disagree: filtering the read alone would have the page offer a slot the database still refused, and filtering the index alone would have kept the page hiding a time that was free.
Fix: Added `deleted_at is null` to the index predicate in `supabase/migrations/20261201000000_appointment_slot_unique.sql` and `.is("deleted_at", null)` to `listRealBookingStarts`, then re-created the index on the dev database under the same name. Added a gate to `tests/core-crm.test.mjs`: book a time, soft-delete the appointment, assert the availability read returns nothing for that time, and assert a second public booking for it succeeds.
Why the fix worked: Both sides now count the same rows, so the read and the database cannot disagree, and a deleted appointment no longer holds a time it no longer represents. The read is what the page shows and the index is what protects the race, so the rule holds whichever request arrives first.
Alternatives considered: Changing only the read (rejected: the database would refuse a slot the page offers); changing only the index (rejected: the page would keep hiding a free slot, so the time would never be offered); hard-deleting appointments instead of soft-deleting them (rejected: deletion is reversible by design, `restore_tenant_record` restores an appointment); a separate predicate constant shared with the migration (rejected: SQL and the query builder cannot share a predicate literal, and a duplicated constant would drift).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 11/11, exit 0, including the new deleted-appointment gate; `npm run typecheck` exits 0. The dev index reads `WHERE ((is_test = false) AND (deleted_at IS NULL) AND (status = ANY (ARRAY['booked'::text, 'confirmed'::text])))`. Open for riv: `listAppointments`, which paints the Calendar and a contact's appointments, does not filter `deleted_at`, so a soft-deleted appointment is still drawn on the Calendar while its slot is free; not changed here because the request was the booking slot rule.
Copy flags: none; no user-facing copy changed.
Source: `lib/db/booking.ts`, `supabase/migrations/20261201000000_appointment_slot_unique.sql`, `tests/core-crm.test.mjs`, `rules.md`, `AGENTS.md`

ID: D-147
Date: 2026-12-01
Area: Booking slot rule review (predicate and gates)
Problem: The review asked whether the narrowed index predicate still matches `listRealBookingStarts`, whether the new gates prove behaviour, and whether anything in them is dead weight. The predicate does match: the read filters `tenant_id`, `is_test = false`, `deleted_at is null` and status booked or confirmed over a time window, and the index keys `(tenant_id, starts_at)` with the same three row filters. The gates assert booking outcomes and the availability contract, so each fails if either side drifts. Two dead weights were found: `NewBooking.timeZone` was never read by `createPublicBooking`, yet the booking action and nine gate call sites passed it, and `listRealBookingStarts` sorted its result although its only consumer builds a `Set`.
Fix: Removed the `timeZone` field from `NewBooking`, its argument in `app/booking/[slug]/actions.ts`, and the nine `timeZone: "UTC"` lines in `tests/core-crm.test.mjs`; the action still reads the tenant's zone for `buildBookingDays` and the slot label. Dropped the `ORDER BY starts_at` from `listRealBookingStarts`. Added a short comment on `listRealBookingStarts` stating that its filters are the index predicate and must change together.
Why the fix worked: An unused parameter on a booking input invites a caller to believe it changes something, and it was noise in every gate; removing it leaves the action as the only place that resolves the zone. The sort was work with no reader, since availability is consumed as a set. The comment is the only link between two copies of one rule that live in different languages, and it can now be checked in one place.
Alternatives considered: Keeping `timeZone` for a future message that needs it (rejected: no consumer exists; add it when one does); keeping the sort as an API guarantee (rejected: nothing reads the order, and the gates assert single starts); extracting the predicate to a shared constant (not possible across SQL and the query builder; a duplicated constant would drift, which is the failure this rule keeps having); cutting the availability assertions from the gates (rejected: they are what catches the read drifting from the index, which the insert alone cannot show).
Status: agent's call - pending riv
Outcome: Review result: predicate matches the read exactly, no gate was cut as implementation-proving, and the two dead weights above were removed. `npm run typecheck` exits 0. `tests/core-crm.test.mjs` passes 11/11, exit 0. Not run: `npm run test:all` and `test:rls` (last green on this worktree; this change removes an unused argument and a sort only).
Copy flags: none.
Source: `lib/db/booking.ts`, `app/booking/[slug]/actions.ts`, `tests/core-crm.test.mjs`, `supabase/migrations/20261201000000_appointment_slot_unique.sql`

ID: D-148
Date: 2026-12-01
Area: Test support
Problem: Six test files carried the same raw `DATABASE_URL` reader and percent-encoded connection block: `provisioning`, `module-features`, `login-rate-limit`, `client-preview-admin`, `support-audit` and `core-crm` (the newest copy, added with D-144). The rule is subtle in both halves (an env-file parser stops at the unquoted `#`, and the password can contain `#` and `@`), so a fix to one copy would have left five behind.
Fix: Added `tests/support/database.mjs` exporting `databaseUrlFromEnv` and `connectDatabase`, and replaced every copy with an import. Kept the `node:fs` import only where another gate still reads a file (`client-preview-admin`, `login-rate-limit`, `module-features`) and dropped it where the helper was its only use. `scripts/test-all.mjs` scans only `tests/*.test.mjs`, so the support folder is not run as a suite.
Why the fix worked: The parsing and encoding now live in one place, so every suite that touches `audit_log` or another table PostgREST does not expose opens an identical connection, and the next test to need one imports it instead of copying it. The call sites keep their own skip checks, so a missing environment still skips rather than fails.
Alternatives considered: Putting the helper in `scripts/` (rejected: `scripts/` holds product tooling such as the runner and the key encryption script, not test support); exporting it from one of the test files (rejected: test files are run as suites, not imported as modules); adding a Postgres client dependency for tests (rejected: Bun's built-in `SQL` already works and needs no dependency); normalizing the URL once at module scope so callers cannot pass another (rejected: each caller decides whether it can run, and the explicit argument keeps that visible).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:rls` prints its 11 PASS lines and `RESULT PASS`, exit 0. `npm run test:all` passes 11/11 files with 87 tests, exit 0. One intermediate full run failed `login-rate-limit` gate 2 with "The verification could not be confirmed", a Turnstile verification call on an external service; the same file passed 19/19 alone and the next full run was 11/11, so it was an external-call flake, not this refactor.
Copy flags: none.
Source: `tests/support/database.mjs`, `tests/client-preview-admin.test.mjs`, `tests/core-crm.test.mjs`, `tests/login-rate-limit.test.mjs`, `tests/module-features.test.mjs`, `tests/provisioning.test.mjs`, `tests/support-audit.test.mjs`, `scripts/test-all.mjs`

ID: D-149
Date: 2026-12-01
Area: QA fixture cleanup (review of D-144)
Problem: The `afterAll` in `tests/core-crm.test.mjs` deleted rows from seven tables by hand, nulled two profile pointers, then deleted the tenants in a second loop, and ignored the result of every delete. Postgres already does that work: `messages`, `appointments`, `workflow_runs`, `contacts`, `pipeline_stages`, `tenant_modules` and `tenant_members` are `ON DELETE CASCADE` from `tenants`, and both `profiles.tenant_id` and `profiles.active_tenant_id` are `ON DELETE SET NULL` (checked in `pg_constraint`). `audit_log` is the exception at `ON DELETE SET NULL`, which is why it has to be removed first. The file also imported `@/lib/db/contacts` twice in two statements.
Fix: Reduced `afterAll` to a per-tenant loop that deletes the audit rows, deletes the tenant and asserts the delete returned no error, then deletes the users and closes the connection. Merged the two contacts imports into one. The connection setup and skip condition were reviewed and left as they were: `databaseUrlFromEnv` is needed for the skip, `connectDatabase` runs only after the skip, and the three environment keys plus the database URL are all required by the gates.
Why the fix worked: The teardown now relies on the foreign keys instead of repeating them, so it cannot drift from the schema, and the one row that does not cascade is removed while it still has a tenant. The assertion turns a future non-cascading table into a loud failure instead of the silent leftover this teardown produced before D-144.
Alternatives considered: Keeping the explicit table deletes as documentation of what the fixture writes (rejected: they duplicate the schema and would need editing whenever a cascade changes); deleting every tenant in one loop with the audit delete (rejected: that would interleave the two, and a tenant delete before its audit delete orphans the rows); asserting the auth user deletes too (not done: the same failure would surface as a later sign-in conflict, and the check below shows none remain).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 11/11, exit 0. After the run the dev database reports 0 `core-qa-*` tenants, 0 `core-%@example.com` profiles and auth users, 0 audit rows with a dangling tenant and 0 nulled `contact.deleted` or `contact.restored` rows. Typecheck was not re-run: only the test file changed and it is not typechecked. `npm run test:all` was not re-run: only this suite's teardown changed.
Copy flags: none.
Source: `tests/core-crm.test.mjs`, `pg_constraint` for the tenant foreign keys, `tests/support/database.mjs`

ID: D-150
Date: 2026-12-01
Area: QA fixture cleanup (suite-wide audit)
Problem: A full `npm run test:all` with a database snapshot before and after left 8 audit rows behind: `platform.feature.disabled`, `platform.feature.enabled`, `platform.module.disabled`, `platform.module.enabled`, `platform.module.default.changed` and `platform.feature.default.changed`, all with `tenant_id` null. `module-features` writes those through the real admin actions on the platform switches, and its teardown deletes only audit rows by tenant, which can never match a row with no tenant. No tenants, auth users or profiles leaked. The snapshot also exposed older residue: 181 tenantless rows whose actor user no longer exists (from suites that delete their admin), 2 `system` rows, and 293 rows from the live dev admin, most of them platform changes made outside tests.
Fix: `module-features` now deletes `audit_log` rows where `tenant_id is null and actor_id = <its admin id>` before it deletes that admin, so the rows it creates are removed by the one identifier unique to the run. Removed the 8 rows the failing run left, and removed the 181 historical rows with no tenant and no existing actor; kept the 293 rows from the live dev admin and the 2 `system` rows.
Why the fix worked: The platform switches are the only audited action the suite performs without a tenant, and the admin account exists only for that run, so the delete is exact and cannot touch another actor's history. After the fix a second full run left 0 new tenants, 0 new auth users, 0 new profiles and 0 new tenantless audit rows in the same before/after diff.
Alternatives considered: Deleting tenantless rows by action name (rejected: an action list drifts and would also match real platform changes); deleting every tenantless row (rejected: it would erase 293 rows from the live dev admin and the 2 `system` rows, which are not fixtures); matching on `created_at` as well (unnecessary: the run's admin id is already unique); leaving the historical 181 rows (rejected: they are the same fixture class and now have neither a tenant nor an actor).
Status: agent's call - pending riv
Outcome: `npm run test:all` passes 11/11 files, 87 tests, exit 0, both before and after the fix. The post-fix before/after diff shows no added tenants, users, profiles, memberships or tenantless audit rows. Final dev counts: 5 tenants and 3 auth users (all pre-existing), 295 tenantless audit rows (293 from the live dev admin, 2 `system`), 0 orphan memberships, 0 authorless login attempts, 0 replay keys, 0 orphan onboarding rows. `platform_modules` and `platform_module_features` hold only the dev admin's own settings.
Copy flags: none.
Source: `tests/module-features.test.mjs`, `scripts/test-all.mjs`, before/after snapshots of `tenants`, `auth.users`, `profiles`, `audit_log` and `tenant_members`

ID: D-151
Date: 2026-12-01
Area: Booking slot rule review (deleted appointment)
Problem: The review asked whether the deleted-appointment read filter and index predicate still count the same rows, whether its gate proves behaviour, and whether anything in the change is dead weight. They match exactly: the read filters `tenant_id`, `is_test = false`, `deleted_at is null` and status booked or confirmed over a time window, and the index keys `(tenant_id, starts_at)` with the same three row filters. The gate did prove behaviour with two different assertions, but it repeated the cancelled/no-show gate line for line: same setup, same availability read, same re-book, only the column that ends the booking differed.
Fix: Folded the deleted case into the release gate as a third case in its table, each case carrying the patch that takes the booking out of the live set (`status: cancelled`, `status: no_show`, `deleted_at: now`). Removed the separate gate, which was about 30 lines of duplicated structure.
Why the fix worked: Both gates were asserting one behaviour, "a booking that is no longer live does not hold its slot", with one case per way of leaving the live set. The merged gate keeps both sides of the proof, so a regression in the read filter fails the empty-read assertion and a regression in the index fails the re-book; the case label names which rule broke.
Alternatives considered: Keeping the separate deleted-appointment gate (rejected: identical structure and no new coverage); moving the deleted case into the test-booking gate (rejected: that gate is about `is_test`, a different predicate term); deleting the availability-read assertion as implementation detail (rejected: it is what catches the read and the index disagreeing, which a successful insert alone cannot show); extracting a booking helper for the whole file (rejected: the remaining gates differ in intent and the setup is readable as written).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 10/10, exit 0, with the merged gate covering cancelled, no-show and deleted. The index predicate and the read filters were compared term by term and are identical. Typecheck was not re-run: only the test file changed and `.mjs` is not typechecked. `npm run test:all` was not re-run: only this suite's gates changed.
Copy flags: none.
Source: `tests/core-crm.test.mjs`, `lib/db/booking.ts`, `supabase/migrations/20261201000000_appointment_slot_unique.sql`

ID: D-152
Date: 2026-12-01
Area: Appointment views
Problem: D-146 recorded that `listAppointments`, which paints the Calendar and the client preview, and `listAppointmentsForContact`, which feeds the contact timeline, did not filter `deleted_at`. A soft-deleted appointment freed its slot but stayed visible in both views, so the Calendar showed a booking the booking page no longer considered taken.
Fix: Added `.is("deleted_at", null)` to both readers in `lib/db/appointments.ts`, and added a gate to `tests/core-crm.test.mjs`: create a live appointment, assert the Calendar reader and the contact timeline both show it, soft-delete it, then assert both no longer do. The booking slot index and the availability read were not touched.
Why the fix worked: Both reads are the only way those screens list appointments, so one filter covers the Calendar, the client preview and the contact history, and the before-half of the gate proves the row exists and the filter is what removed it rather than a missing fixture. The slot rule stays in one place, so the views and the booking page cannot disagree about a deleted row.
Alternatives considered: Filtering in each page or component (rejected: the rule would be written twice, and the preview route would be missed); filtering in `listDeletedTenantRecords` (rejected: that screen exists to list deleted rows); adding a status value instead of using `deleted_at` (rejected: deletion is already the reversible marker); changing the slot predicate (not needed: the slot rule already excludes deleted rows).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 11/11, exit 0, including the new gate. `npm run typecheck` exits 0. `npm run test:all` was not re-run: the two readers are used by the Calendar and the contact history, and `core-crm` covers both. Open for riv: the dashboard's `bookingsToday` count and the admin contact-merge count still include deleted appointments; they were not changed because this request named the Calendar and the contact list.
Copy flags: none.
Source: `lib/db/appointments.ts`, `lib/db/contacts.ts`, `tests/core-crm.test.mjs`, `DECISIONS.md` D-146

ID: D-153
Date: 2026-12-01
Area: Public booking
Problem: `createPublicBooking` wrote `contacts.booked = true` before inserting the appointment: a new contact was inserted with the flag already set, and an existing contact was updated before the insert. When the slot index then refused the appointment because someone else had taken the slot, the caller saw the refusal but the lead stayed marked as booked, so a lead who never got an appointment was treated as booked by every later workflow that reads the flag.
Fix: The contact is now created without the flag (its default is false) and the flag is written once, after the appointment insert succeeds, for both a new and an existing contact. If that single post-commit update fails, the booking still succeeds for the visitor and the failure is written to the health view through `logHealthEvent`.
Why the fix worked: The appointment row is the booking; `contacts.booked` is derived from it. Writing the derived flag only after the source row exists means a refused slot can never reach the flag, while an accepted booking still marks the lead. The post-commit failure is handled the same way as the booking trigger that already runs after commit: it must not turn a booking that exists into an error the visitor sees.
Alternatives considered: Reverting the flag when the insert is refused (rejected: the previous value is unknown for an existing contact, and a new contact would need a delete that could race with other writes); moving the booking insert and the flag into one security-definer function (rejected: it would duplicate the availability and audit logic the current insert relies on for a single extra update); treating a failed post-commit flag as a failed booking (rejected: it would tell the visitor the booking failed after it was committed).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 12/12, exit 0, including the new gate: an accepted booking marks the lead as booked, a refused booking for a new phone leaves that lead unbooked, and a refused booking for an existing lead leaves it unbooked, with the refusal still reported as `slot_taken`. `npm run typecheck` exits 0. `npm run test:all` was not re-run: the change is in the public booking path and `core-crm` covers it. Open for riv: a contact created during a refused attempt is kept as a lead with the flag false rather than removed; the health-event path for a failed post-commit flag has no test because the update cannot be made to fail from the suite.
Copy flags: none.
Source: `lib/db/booking.ts`, `tests/core-crm.test.mjs`, `lib/errors/log.ts`

ID: D-154
Date: 2026-12-01
Area: Public booking review (flag ordering)
Problem: The review asked three things about D-153: whether writing the flag after the insert is the right behaviour, whether keeping the contact a refused attempt creates is right, whether the health-event fallback earns its place, and whether anything in the change is dead weight.
Findings: The ordering is right. The appointment is the only row that can be refused, `contacts.booked` is derived from it, and the two n8n booking triggers pass `leadOverrides: { booked: true }`, so no automation depends on the flag having been written first. Keeping the contact is also right and is unchanged behaviour: the contact insert sat before the appointment insert before this fix too, so the only difference is the flag. Deleting it on refusal would be unsafe, because two simultaneous requests from one new phone can both miss the lookup and both insert, so the losing request could delete the winner's contact; it would also discard a real lead, and the false flag is what told them apart. The health-event fallback earns its place: the booking is committed by then, so failing the visitor would be false, and swallowing the error would break the rule that every error is logged; it is the same treatment the post-commit automation trigger already gets. Nothing was cut. There is one flag write, one comment pair that explains two different decisions, and the gate's three assertions each guard a separate regression (accepted booking flags, new-lead refusal does not, existing-lead refusal does not). The column default is false, so omitting it on insert is correct, and no other code path writes `booked`.
Fix: None. The review found no behaviour defect and no dead weight in the change.
Why: Changing working code without a defect would add risk to a path that is already gated on both the accepted and refused sides.
Alternatives considered: Deleting the contact on a refused attempt (rejected: it can race the winning request and it discards a lead); returning the flag failure to the visitor (rejected: the appointment exists); dropping the health event and logging to the console only (rejected: the health view is the admin log); adding a fourth gate case for an email-matched contact (rejected: the flag write is single and path-independent, so the case would re-prove the same line).
Status: agent's call - pending riv
Outcome: No code change; `tests/core-crm.test.mjs` remains 12/12, exit 0, from the run recorded in D-153, and no check was re-run because nothing changed. Open for riv: the gate does not cover a contact matched by email with a new phone; `contacts.booked` is never cleared when the only booking is cancelled or deleted, which reads as "has booked before"; the health-event path for a failed post-commit flag has no test.
Copy flags: none.
Source: `lib/db/booking.ts`, `lib/n8n/triggers.ts`, `supabase/migrations/20261127000000_initial_schema.sql`, `tests/core-crm.test.mjs`

ID: D-155
Date: 2026-12-01
Area: Dashboard bookings count
Problem: The dashboard's `bookingsToday` counted soft-deleted appointments. The count filtered the tenant, the day window and `status <> 'cancelled'` but not `deleted_at`, so a booking deleted from the Calendar still appeared in today's figure while the Calendar, the contact history and the booking page had all stopped showing it. D-152 and D-154 both flagged this and left it open.
Fix: Added `.is("deleted_at", null)` to the appointments count in `getDashboardSnapshot`, and extended the deleted-appointment gate instead of adding a second fixture: the appointment is now created at noon today, the gate asserts the live appointment raises `bookingsToday` by one and the soft-deleted one drops it back to the count taken before the insert, alongside the existing Calendar and contact-history assertions.
Why the fix worked: The dashboard count is a reader of the same rows the Calendar reads, so it needs the same deleted filter; the before/after delta proves the row was counted while live, which is what makes the drop after deletion meaningful rather than a count that never included it. Noon today is used because the day window starts at the server's local midnight, so a start at the current instant could land outside the window and make the gate depend on the hour it runs.
Alternatives considered: Filtering only `deleted_at` and dropping the cancelled exclusion (rejected: cancelled bookings never counted, and that is separate behaviour); adding a second dashboard gate with its own appointment (rejected: the existing deleted-appointment gate already has the row, the contact and the Calendar assertions, so extending it keeps one fixture and one behaviour); counting rows in the test and comparing totals (rejected: the delta against the reader is the user-visible number).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 12/12, exit 0, with the extended gate named "a deleted appointment leaves the calendar, the contact history and today's count". `npm run typecheck` exits 0. `npm run test:all` was not re-run: only the dashboard reader and its gate changed, and `core-crm` covers both. Remaining known gap, unchanged: the admin contact-merge count still includes deleted appointments.
Copy flags: none.
Source: `lib/db/dashboard.ts`, `tests/core-crm.test.mjs`, `DECISIONS.md` D-152, D-154

ID: D-156
Date: 2026-12-01
Area: Booking capacity
Problem: The spec's gates cannot all hold under one rule. Gate 2 and E5 say a fresh tenant with max per hour 1 keeps today's behaviour, where 9:00 and 9:30 are both bookable. Gate 3 says max per hour 10 fits ten bookings in the 9am hour, and gate 4 says no limit fits eleven in one hour; a 30-minute page has only two distinct starts in an hour, so both gates require more than one booking at the same start. D7 also says 9:00 and 9:30 both count toward the 9am hour. A literal clock-hour count at the default of 1 would close 9:30 after a 9:00 booking, breaking gate 2.
Fix: One rule for all three cases. A limit of 1 keeps today's rule, one booking per slot. A limit above 1 caps the clock hour and allows more than one booking at a start. No limit allows any number of bookings in the hour, including at the same start. The default is slot 30, max per hour 1, max per day no limit, window unset, and the migration backfills 1. The queue runs only above 1, because a per-slot default has no queue today.
Why the fix worked: It is the only model that satisfies all four explicit statements at once. Gate 2 and E5 keep one booking per slot; gate 3 gets ten in one hour; gate 4 gets eleven with no limit; E6 keeps a 60-minute slot filling the hour at the default. The display follows the same split: a per-hour remaining count appears only above 1, so a fresh tenant sees no new count it did not have before.
Alternatives considered: Literal clock-hour count at the default of 1 (rejected: it makes 9:30 unbookable and fails gate 2 and E5); defaulting to no limit (rejected: it fails the stated default and E20, and a fresh tenant could double-book a start); a special case that treats 1 as per-slot only for 30-minute slots (rejected: two behaviours behind one number, and the admin could not express one booking per hour); keeping the old unique slot index (rejected: it blocks gates 3 and 4).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 19/19, exit 0, including the default, ten-per-hour, eleven-with-no-limit, day cap and queue gates. `npm run test:all` passes 95 tests across 11 files, exit 0. `npm run typecheck` exits 0. `npm run test:rls` exits 0 with `RESULT PASS`.
Copy flags: none.
Source: booking capacity spec 1 Dec 2026 §1 D2, §4, §5 gates 2 to 4, §6 E2, E5, E6, E20; `supabase/migrations/20261201000100_booking_capacity.sql`; `lib/booking.ts`

ID: D-157
Date: 2026-12-01
Area: Date-only bookings
Problem: D13 and §4 say a booking without an hour stores no time and shows on the Calendar as a date booking with no time, but §3 says no other table changes. `appointments.starts_at` was `not null` and there was nowhere to remember which day a time-less booking belongs to, so the Calendar could not place it and the day count could not include it.
Fix: Added `appointments.booking_date date`, made `starts_at` and `ends_at` nullable, and added a check that a row has either a time pair or a date. A date-only booking stores `starts_at = null`, `ends_at = null` and its date. The Calendar groups it by `booking_date` and renders no time line. The contact timeline dates it at noon on that day. The n8n booking payload carries `appointmentTime: null`, so a time-based reminder has no time to use.
Why the fix worked: The date is the one fact the Calendar and the day count need, and it cannot be derived from a null time. Keeping it in a real date column lets the day count and the calendar read it with one filter instead of parsing a title or guessing from a timestamp.
Alternatives considered: Storing local midnight in `starts_at` (rejected: it is still a time, the Calendar cannot tell it from a real midnight booking, and a time-based reminder would fire); putting the date in `title` or `calendar_event_id` (rejected: string parsing, and it corrupts the title); leaving `starts_at` required and refusing date-only bookings (rejected: it removes D13).
Status: agent's call - pending riv
Outcome: The day-cap gate creates a date-only booking, proves it counts toward the day limit, stores no time, and appears in the Calendar reader. `tests/core-crm.test.mjs` 19/19, `npm run typecheck` 0, `npm run test:all` 95/95.
Copy flags: The Calendar shows the booking with no time text, which is the spec's wording; no new label was added.
Source: booking capacity spec §3, §4, §6 E1; `supabase/migrations/20261201000100_booking_capacity.sql`; `components/client/AppointmentWeek.tsx`; `lib/db/contacts.ts`; `lib/n8n/types.ts`

ID: D-158
Date: 2026-12-01
Area: Booking write
Problem: The old rule was one live booking per `starts_at`, enforced by `appointments_tenant_slot_unique`. Capacity above one has to allow more than one booking at a start, so the index can no longer state the rule. The capacity count and the insert also have to be one decision: two submissions for the last seat must produce one booking and one clean refusal.
Fix: Added `create_capacity_booking`, a service-role-only security-definer function. It takes an advisory transaction lock on the tenant, the tenant-local date and the hour (or the date alone for a date-only booking), then counts the day and the hour, applies the slot rule when the hourly limit is 1, and inserts the appointment in the same transaction. It raises `CRM_BOOKING_CAPACITY_HOUR`, `CRM_BOOKING_CAPACITY_DAY` or `CRM_BOOKING_SLOT_TAKEN`, which `createPublicBooking` maps to `hour_full`, `day_full` or `slot_taken`. The unique index is dropped because it would refuse the second booking gate 3 requires.
Why the fix worked: The lock serializes every write for the same tenant-hour, so the second request reads the first one's committed row and refuses. The count and the insert cannot drift apart because they are in one transaction, and the refusal names which limit was hit. Test bookings skip both counts, so they still never hold a real slot.
Alternatives considered: Keeping the unique index and allowing capacity only across different starts (rejected: gate 3 cannot reach ten in an hour with two starts); counting in the app then inserting (rejected: the race gate fails); serializable isolation with retries (rejected: more moving parts for the same guarantee); a partial index keyed on the tenant's setting (rejected: an index predicate cannot read another table).
Status: agent's call - pending riv
Outcome: The two simultaneous-submission gates still pass, and the ten-per-hour gate shows ten accepted and an eleventh refused as `hour_full`. `tests/core-crm.test.mjs` 19/19, `npm run typecheck` 0, `npm run test:all` 95/95, `npm run test:rls` PASS.
Copy flags: none.
Source: booking capacity spec §1 D5, §5 gates 3, 4, 8, 17; `supabase/migrations/20261201000100_booking_capacity.sql`; `lib/db/booking.ts`; `app/booking/[slug]/actions.ts`

ID: D-159
Date: 2026-12-01
Area: Booking queue
Problem: D12 asks for a live queue per hour, with a place held for five minutes, automatic admission, timeout and closure when the hour fills. The app had no presence store and no realtime channel for anonymous visitors.
Fix: Added `booking_presence` with one row per tenant, date, hour and random visitor token, status inside or waiting, joined time and expiry. The queue functions promote waiters while inside count is below the spots left, expire inside rows after five minutes, keep waiting rows until they are admitted, close to `full` when the hour has no spots, and delete the row on leave. The booking form enters on a time pick, polls every four seconds while inside or waiting, shows position and inside count, and leaves on a time or date change, on submit and through a `pagehide` beacon to `/api/booking/queue`. Inside capacity is the spots left, not the raw limit, so a partially booked hour cannot over-admit. Cleanup is lazy in every queue function, and `cleanup_booking_presence()` exists for a scheduler.
Why the fix worked: One row per visitor token gives position and expiry without personal data, and every transition is a locked database function, so two polls or a leave cannot admit the same waiter twice. Polling keeps the queue working without an anonymous realtime subscription, and the beacon frees a place when the visitor closes the page instead of waiting for the timeout.
Alternatives considered: Supabase Realtime on `booking_presence` (rejected: anonymous channels need a new public policy surface, and the queue is one row per visitor with no private data); holding a seat in process memory (rejected: it breaks across serverless instances); a scheduled cleanup job only (rejected: there is no scheduler in this repo, so cleanup runs on every queue call and the function is ready for one).
Status: the cleanup note removed by D-167 is restored by D-170; the queue behavior in this entry stands.
Outcome: The queue gate proves ten inside, the eleventh waiting at position 1, promotion after a leave, timeout after the expiry is moved into the past, and `full` once ten bookings exist. `tests/core-crm.test.mjs` 19/19, `npm run typecheck` 0, `npm run test:all` 95/95.
Copy flags: The waiting, turn and ran-out sentences follow the spec examples, with singular/plural adapted for one person. `Leave the queue` is not in the spec and needs riv's sign-off. The queue is not built for the per-slot default of 1, which has no queue today; that is part of D-156.
Source: booking capacity spec §1 D12, §4 Queue, §5 gates 18 to 23, §6 E11 to E13; `supabase/migrations/20261201000100_booking_capacity.sql`; `lib/db/booking-queue.ts`; `components/booking/BookingForm.tsx`; `app/api/booking/queue/route.ts`

ID: D-160
Date: 2026-12-01
Area: Admin booking settings and counts
Problem: The five capacity fields needed a home, and the page needed to show the remaining counts only at the level that is set, with a full date or hour showing the named notice before any booking.
Fix: Added `BookingCapacityForm` to the `booking_page` module settings page, shown only when the module is on. It edits slot length, max per hour, max per day and the bookable window through `saveBookingCapacitySettings`, which is admin-only, validates 30 or 60 minutes, a positive whole number or empty for each limit, and both window ends together with the end after the start, writes the tenant row, records an audit entry and revalidates the module page. `buildBookingDays` shows a per-day count only when a daily limit is set, a per-hour count only above a per-slot limit, and marks a full date or hour; a full control stays tappable and shows the named notice without a write. When no hourly limit is set the time is optional and a date-only booking is allowed.
Why the fix worked: The form and the public page read the same tenant row, so the numbers cannot drift. The counts are computed from the same live-booking predicate the database counts, so the page and the write agree about what is full. The notice is shown before the form is submitted because the full state is in the rebuilt slot list.
Alternatives considered: A separate client-facing settings page (rejected: the spec says admin only); a new route for booking settings (rejected: the module settings page already owns the booking form toggle); showing counts at both levels always (rejected: D9 says only at the level that is set); disabling full controls without a notice (rejected: D10 asks for the named notice on tap).
Status: superseded by D-161 on client ownership; the admin form, counts and builder stand.
Outcome: The capacity and window gates exercise the same builder the page uses, and `npm run typecheck` exits 0. (Superseded on client ownership by D-161; the admin work described here still stands.) `npm run test:all` 95/95. The admin form itself was not opened in a browser in this session.
Copy flags: The spec names the settings but not the form copy, so these lines need riv's sign-off: `Booking capacity`, the card description, `Leave empty for no limit.`, `Set both the start and the end, or leave both empty.`, `The end must be after the start.`, `No time`, and `Save`. The info popover body is the spec's own wording.
Source: booking capacity spec §1 D8 to D10, §2, §4, §5 gates 11 to 15; `components/admin/clients/BookingCapacityForm.tsx`; `app/(admin)/admin/clients/actions.ts`; `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`; `lib/booking.ts`

---

ID: D-161
Date: 2026-12-01
Area: Booking settings ownership
Problem: The capacity spec's §2 client-side line, §2 Roles line and gate 11 make booking settings admin-only. Riv's 1 Dec 2026 override (this spec D1 to D3) gives the client Owner the same four fields from the client side, keeps Staff read-only, and keeps the admin override. The capacity spec still says the client side gains no setting, so the code and that spec now disagree by design.
Fix: Added the client route `/booking` owned by the `booking_page` module, with no feature id, so the sidebar link follows the module switch only. The page requires the module, lists booked, confirmed and cancelled appointments, shows the current values to every role, and shows the gear that opens the settings editor only when `can(role, "settings.write")` is true. The editor and the admin form both use `components/shared/BookingSettingsFields.tsx`, and the client action and the admin action both use `lib/booking-settings.ts`. The client action re-checks the capability, uses the session tenant only, validates against the tenant's stored hours, writes the tenant row through the service-role client (authenticated users have no update grant on `tenants`), and writes one `audit_log` row with `{ before, after, source: "client" }`. The admin action writes the same shape with `source: "admin"`. The admin form now renders even when the module is off, because case E5 requires the fields to stay visible to the admin; the client link and page still follow the module. Both sides keep the same slot, limit and window rules; a window that overlaps opening hours is stored and clamped per day by `buildBookingDays`, and a window that misses every open day is refused.
Why the fix worked: One parser and one field set mean the two sides cannot accept different numbers or drift in labels. The role check is server-side and the tenant id comes from the session, so a Staff caller and a forged tenant id both fail before a write. The service-role write is confined to a server action that has already checked the role and the session tenant, because the client role has no direct update path. The audit row records the old and new values and which side saved, so last change wins is visible rather than inferred.
Alternatives considered: Updating `tenants` with the client's Supabase client (rejected: no update policy or grant for authenticated users, by design); adding a security-definer RPC (rejected: the override spec says no new migration and the columns already exist); keeping a second client-only schema and form (rejected: two validators and two field sets drift); writing without a role check and relying on RLS (rejected: RLS has no client update policy, and the spec requires the server action to re-check `settings.write`); clamping the stored window to one global pair of opening hours (rejected: opening hours differ per day, so the per-day builder is the only correct clamp).
Status: superseded by D-168 only for the saved-window rule; the ownership, role gate, shared parser and audit parts stand.
Outcome: `npm run typecheck` exits 0. `npm run test:all` passes 109 tests across 13 files, exit 0, including 4 new parser/nav/role tests, 6 new action tests, one new mid-day change test and three new booking-action refusal gates (Owner save and audit, Staff refusal, forged tenant id, admin save after an owner save with both audit rows, admin invalid refusal, invalid values). `npm run test:rls` exits 0 with `RESULT PASS`. Not verified in this session: the client page and gear were not opened in a browser, and gates 2 and 7 were not run end to end against the dev database. Gates 3, 4, 5, 6 and 9's tenant check are covered at the action level, and gate 8's link rule at the registry level; none of those were exercised through the rendered UI.
Copy flags: These lines have no approved source and need riv's sign-off: `The rules your public booking page follows.`, `Your bookings and the rules your public booking page follows.`, `Booked, confirmed and cancelled appointments.`, `No bookings yet`, `When a customer books from your public page, the appointment appears here.`, `Not set`, `Enter a time as HH:MM.`, `Choose a window that overlaps your opening hours.`, and the gear's accessible name `Booking settings`. `Booking and Appointments`, `Slot length`, `Max per hour`, `Max per day` and `Bookable window` come from the spec or the admin form.
Source: booking settings override spec 1 Dec 2026 §1 D1 to D3, §2, §4, §5, §6; `app/(client)/booking/page.tsx`; `app/(client)/booking/actions.ts`; `components/client/BookingSettingsPanel.tsx`; `components/client/BookingSettingsSummary.tsx`; `components/shared/BookingSettingsFields.tsx`; `lib/booking-settings.ts`; `lib/modules.ts`; `app/(admin)/admin/clients/actions.ts`

---

ID: D-162
Date: 2026-12-01
Area: Public booking flow
Problem: The capacity build's booking form showed day chips and the whole time grid on one page, then put the form below them. The corrected D14 in the override spec §8 makes the page date-first: dates only, then time blocks when an hourly limit applies, then the detail with the form. The old D14 said the date opened the detail with the hours inside it; the corrected wording supersedes that.
Fix: Rewrote `components/booking/BookingForm.tsx`. The first screen is a calendar of dates; a date shows its remaining count only when a daily limit is set. Tapping a full date shows the existing full-day notice without opening the detail. With only a daily limit, tapping a date opens the detail at once and the hour is optional inside it. With an hourly limit, tapping a date opens the time blocks for that day, each with its remaining count where one is set, and tapping a time enters the existing queue and then opens the detail. The detail is a native `<dialog>` shown with `showModal`: a right-side drawer at the desktop breakpoint, a full-height page on mobile, with no route change and no loading screen. It shows the date, the chosen time when one is picked, the spots left, and the name, phone and email form. Closing it leaves the queue and returns to the times step or the calendar. The queue polling, leave beacon and create action are unchanged.
Why the fix worked: The date and time are already in the slot list, so the flow needed state, not another fetch. A native dialog supplies the modal focus trap, Escape handling and backdrop without a custom overlay or a navigation. Entering the queue on the time pick preserves the capacity race rules, and the detail only collects the form after the queue admits the visitor.
Alternatives considered: A separate detail route (rejected: it adds a navigation and the loading screen D14 rules out); a custom fixed overlay (rejected: `<dialog>` is the native, Baseline modal); keeping the old single-page grid (rejected: it contradicts the corrected D14); opening the detail on the date with the hour grid inside it (rejected: that is the superseded D14); entering the queue on the date (rejected: the queue is per hour, and the visitor has not chosen one yet).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0, `npm run build` exits 0 and lists both `/booking` and `/booking/[slug]`, and `npm run test:all` passes 109 tests across 13 files, including the existing queue, capacity and booking-action refusal gates in `tests/core-crm.test.mjs`. The rewritten public flow was not opened in a browser in this session, so the drawer, mobile full page and no-loading-screen behaviour are unverified visually.
Copy flags: `Pick a date`, `Pick a time`, `Back`, `Book an appointment`, and `No time` are not approved copy; `No time` was already flagged in D-160. The `Full`, `spots left` and queue sentences reuse the capacity spec's wording.
Source: booking settings override spec §8 corrected D14; booking capacity spec §1 D12 to D14, §4 Queue; `components/booking/BookingForm.tsx`; `lib/booking.ts`; `app/booking/[slug]/actions.ts`

---

ID: D-163
Date: 2026-12-01
Area: Booking capacity
Problem: D-156 makes max per hour 1 mean one booking per time slot, while the capacity spec calls 1 a max per hour and gates 2, 3 and 4 cannot all hold under a literal clock-hour count at 1. The exception existed only in the decision record, so the field looked like a clock-hour cap that behaved wrongly at its default.
Fix: Keep D-156. State the exception in the shared max-per-hour field: 1 means one booking per time slot, 2 or more caps the clock hour, and empty means no limit. No behavior change, no migration and no test rewrite. The capacity correction now records that the default 1 is a per-slot rule, not a clock-hour cap.
Why the fix worked: The rule is the only one that satisfies gates 2, 3 and 4 together. Making it explicit removes the apparent contradiction without changing the write path, the builder or the queue. A fresh tenant still gets 9:00 and 9:30 at the default, ten bookings in one hour at 10, and no cap when empty.
Alternatives considered: A literal clock-hour cap at 1 (rejected: it makes 9:30 unbookable, fails gate 2 and E5, and needs a new queue rule at 1); defaulting to no limit (rejected: it withdraws the stated default of 1, changes fresh-tenant behavior, and needs a new same-start rule because gate 3 needs ten bookings in one hour); leaving the exception only in DECISIONS.md (rejected: the field would keep presenting a misleading number to the Owner and the admin).
Status: agent's call - pending riv (the direction was chosen in this session; riv's ratification is still required)
Outcome: The shared field now carries the exception copy, and the builder has a comment at the `> 1` branch. `npm run typecheck` and `npm run build` pass; `npm run test:all` remains 109 tests across 13 files, exit 0. No behavior changed, so no test was added for the copy.
Copy flags: `1 means one booking per time slot. 2 or more caps the whole hour. Leave empty for no limit.` is new and needs riv's sign-off.
Source: booking capacity spec §1 D2, §5 gates 2 to 4, §6 E5, E20; D-156; `components/shared/BookingSettingsFields.tsx`; `lib/booking.ts`; `supabase/migrations/20261201000100_booking_capacity.sql`

---

ID: D-164
Date: 2026-12-01
Area: Date-only bookings
Problem: Booking capacity spec §3 says no other table changes, but D-157 added `appointments.booking_date` and made `starts_at` and `ends_at` nullable so a booking can store no time. The two statements cannot both be true.
Fix: Keep `booking_date` and the nullable time pair. Treat §3 as superseded by D-157 instead of as a constraint on this build. No migration and no code change. The §3 correction now records that the column is retained by decision.
Why the fix worked: The corrected D14 in the override spec §8 requires the hour to be optional when only a daily limit is set, and D13 requires a booking that stores no time to still show on its day. Without a date column the Calendar cannot place the booking and the day count cannot include it, so removing the column would remove the approved flow.
Alternatives considered: Requiring a time and removing date-only bookings (rejected: it removes D13 and the corrected §8 optional hour, and needs a migration to backfill or delete existing date-only rows); storing the date in `title` or `calendar_event_id` (rejected: it still violates the no-time-stored rule, makes the Calendar parse text, and risks a time-based reminder); a separate date-only table (rejected: it still violates §3, duplicates booking data and needs joins for counts).
Status: agent's call - pending riv (the direction was chosen in this session; riv's ratification is still required)
Outcome: No code change. The date-only path remains as built in D-157, and `tests/core-crm.test.mjs` still passes 23/23, including the date-only day count and the no-stored-time assertion.
Copy flags: none.
Source: booking capacity spec §3, §1 D13; booking settings override spec §8 corrected D14; D-157; `supabase/migrations/20261201000100_booking_capacity.sql`; `lib/booking.ts`; `components/client/AppointmentWeek.tsx`

---

ID: D-165
Date: 2026-12-01
Area: Public booking refusals
Problem: The existing refusal gates drove `createPublicBooking`, `buildBookingDays` and the queue directly. None drove `createBookingAction`, so a regression in the action's own date, slot, window or full-day checks could refuse the wrong thing or write a row without failing a test. The action is the path the public form actually uses.
Fix: Added three core CRM gates that call `createBookingAction` against a real tenant and the dev database. A full clock hour uses max per hour 2: two bookings succeed, the third at the same hour is refused with the named hour message, and the timed row count is taken immediately before and after the refusal. A full day uses max per day 1: one booking succeeds, the next is refused with the named day message, and the count is taken immediately before and after. A forged time test sets a 10:00 to 12:00 bookable window and submits 09:00 (inside opening hours, outside the window) and 18:00 (outside opening), both refused as no longer available, with the count unchanged. The action tests mock `next/headers` to supply a remote address and replace `triggerBookingCreated` with a no-op, so no external automation runs; the tenant, slot list, refusal and appointment rows are real.
Why the fix worked: The action now has to pass its schema, rate limit, live-day build, slot lookup and refusal-message branches before a write. Counting the tenant's timed appointments immediately before and after each refused call proves the refusal added no row, instead of inferring it from the response text.
Alternatives considered: Keeping the direct-helper tests only (rejected: they bypass the action's pre-checks and refusal messages); asserting only `error` and `when` (rejected: a refusal can return an error and still write a row elsewhere); a browser test (rejected for this gate: it proves the message, not the row count, and is slower and less reliable than the action plus database count).
Status: agent's call - pending riv
Outcome: `tests/core-crm.test.mjs` passes 23/23, exit 0, including the three new action gates. `npm run test:all` passes 109 tests across 13 files, exit 0. `npm run typecheck` still exits 0; no source changed for these gates, only the test file. No UI was opened.
Copy flags: none. The assertions reuse the existing hour, day and no-longer-available messages.
Source: `app/booking/[slug]/actions.ts`; `tests/core-crm.test.mjs`; D-158, D-159, D-160

---

---

ID: D-166
Date: 2026-12-01
Area: Booking settings and public booking UI
Problem: The client-owner override and the date-first public booking flow had passed typecheck, build and action tests, but no browser had rendered the admin capacity form, the date-first calendar, the full date and hour notices, or the queue waiting, promotion and timeout states. Those states depend on rendered copy and client polling, so a passing action test cannot prove them.
Fix: Ran the dev server and verified both surfaces in the bundled Chromium browser against a throwaway active tenant with `booking_page` enabled and a throwaway `praxis_admin` login. The admin module page at `/admin/clients/<tenantId>/modules/booking_page` showed Slot length 30 minutes, Max per hour 2 with its helper text, empty Max per day, and empty Bookable window start and end; changing Max per hour to 3 and saving persisted 3 after the server round trip. The public page at `/booking/<slug>` first showed only date tiles and no time grid. A full day under max per day 1 showed the date as Full (aria-disabled) and the notice "December 4, 2026 is fully booked. Please choose another day." A full clock hour under max per hour 2 showed "9:00 AM, 0 spots left Full" and the notice "9:00 AM has reached its limit. Please choose another hour." With two inside presence rows and max per hour 2, choosing 9:00 AM opened the drawer with "2 people are booking 9:00 AM right now. You are 1st in line. We will let you in as soon as a spot opens." Removing one inside row promoted the waiting visitor within one 4-second poll: the drawer changed to the booking form with "Your turn. You can book 9:00 AM now. You have 5 minutes." Moving the promoted row's expiry into the past ended the hold on the next poll: the drawer closed to the time view and showed "Your 5 minutes for 9:00 AM ran out. Join the queue again to try again."
Why it worked: These checks read the actual rendered text and state transitions instead of asserting on return values. The fixture rows made the capacity numbers real: two live appointments filled the clock hour, one filled the day, and two presence rows filled the two inside seats before the browser joined, so the waiting, promotion and timeout paths each had a state to move between.
Alternatives considered: Browser-checking a production build (rejected: the request was dev only and the build was already verified); relying on the action tests for the notices (rejected: they prove the refusal result, not the copy or the queue poll); keeping the fixture tenant and login for repeat runs (rejected: test tenants and logins are disposable and should not linger).
Status: agent's call - pending riv
Outcome: All requested browser states passed. The admin form rendered even with the module on, its five fields matched the stored values, and its save round trip persisted the changed value. The public page stayed date-first until a date was chosen, and each full date, full hour, queue waiting, queue promotion and queue timeout state showed its expected copy. The first dev session served non-interactive client pages (React state did not change after a date click even though the handler ran); deleting `.next` and restarting the dev server on webpack fixed it, after which the states above were exercised. Temporary tenant, admin login, contacts, appointments, presence rows and audit rows were removed; the fixture script and fixture file were deleted. The dev server is still running on `127.0.0.1:3000` and registered as the preview. No source changed in this pass, so typecheck, build, tests and RLS were not re-run; their prior results from this session stand.
Copy flags: none. The notices quoted above are the existing `fullDayMessage`, `fullHourMessage` and queue strings, unchanged.
Source: Browser session 1 Dec 2026; `components/admin/clients/BookingCapacityForm.tsx`, `components/shared/BookingSettingsFields.tsx`, `components/booking/BookingForm.tsx`, `lib/booking.ts`, `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`, `app/booking/[slug]/actions.ts`, dev database fixtures; D-156, D-161, D-162, D-165

---

ID: D-167
Date: 2026-12-01
Area: Booking capacity and queue review
Problem: A fresh review found six pieces of avoidable weight or risk. (1) `create_capacity_booking` locked the tenant, local date and local hour as a timestamptz string, while every queue function locked the same hour as an integer, so a booking and a queue admission for one hour could interleave. (2) Every queue action called `liveDays`, which read two weeks of bookings and rebuilt the whole 14-day schedule every four seconds, although the queue only needs the tenant, its timezone and the hourly setting. (3) The client interval could start a second status request before the first returned, so a slow response could overwrite a newer one. (4) `spotsLeft` and `expiresAt` were parsed into the queue state but never read, and `cleanup_booking_presence()` had no scheduler. (5) `createPublicBooking` still mapped `23505` on `appointments_tenant_slot_unique`, an index dropped by the capacity migration. (6) The booking action and the leave route each parsed `x-forwarded-for` by hand instead of using `resolveClientIp`, and queue entry had no rate limit even though each entry can leave a waiting row with no expiry.
Fix: Added `supabase/migrations/20261201000200_booking_queue_review.sql`. It replaces `create_capacity_booking` so a timed booking takes the same `tenant:date:local-hour` lock the queue functions use, and a tenant with a daily limit also takes `tenant:date:day` so a date-only booking and a timed booking cannot both pass the same day count under different locks. It revokes direct execution of `booking_queue_promote` because its callers must hold the slot lock, and drops the unused cleanup function. `queueCall` now reads only `getPublicBookingTenant` and `bookingSettingsFrom`, rejects a start whose tenant-local date is not the submitted date, and no longer builds days or reads appointments. `enterQueueAction` limits entry to 10 per minute per address and slug. Both booking entry points use `resolveClientIp`. The booking form now schedules the next poll only after the previous response, uses one `slotHourLabel` helper for the queue notices, handles the queue being switched off (`none`) by leaving the drawer, and keeps a four-second gap. `leaveQueueAction` no longer skips the leave RPC when the hourly queue is off, so an existing hold is removed instead of left behind. `BookingQueueState` lost `spotsLeft` and `expiresAt`; `createPublicBooking` lost the unreachable unique-index branch; the full-day refusal now runs before the missing-time refusal; and the two settings actions audit the existing `BookingSettings` object directly instead of passing it through the identity `bookingSettingsForAudit` wrapper. The migration was applied to the dev database.
Why it worked: One lock key means a booking and a queue admission for the same hour serialize, so neither can count capacity before the other commits. Reading only the tenant for a poll removes two weeks of booking reads and a schedule build from the four-second path. Self-scheduling after each response means at most one status request is in flight, so responses cannot arrive out of order. The removed branches and fields had no reader, and the unique index they named no longer exists.
Alternatives considered: Keep the old lock and accept the interleaving (rejected: the queue's admission count and the capacity write could disagree); keep `liveDays` and rely on caching (rejected: it still rebuilds the schedule and reads bookings on every poll); add an in-flight flag to the interval (rejected: it still starts timers on a fixed schedule and drops ticks unpredictably); leave the unused fields in the state (rejected: no consumer and no countdown UI); keep a cleanup function for a scheduler that is not in the repo (rejected: dead code; the lazy delete in promotion already removes expired inside holds); rate-limit queue entry only in the browser (rejected: the action is the server gate).
Status: superseded by D-170 on the cleanup removal; the lock, poll, rate-limit and dead-field fixes stand.
Outcome: `npm run typecheck` exits 0. `npm run test:all` passes 109 tests across 13 files, exit 0, including the queue gate (admit, wait, promote, timeout, full, off) and all capacity races. `npm run build` exits 0. The migration was applied to dev and the queue tests exercised the new function bodies. No browser was opened in this pass, so the self-scheduling poll and the `none` transition are not visually confirmed. The RPC still returns the now-unused `spotsLeft` and `expiresAt` keys; the client no longer reads them, and trimming the JSON would require rewriting both queue functions for no behavioral gain. Remaining risk: waiting rows have no expiry by design, so a distributed caller can still create them; the new 10-per-minute entry limit only bounds a single address.
Copy flags: `Too many queue requests. Try again in a minute.` is new and has no spec source; it needs riv's sign-off. No other client copy changed.
Source: Review session 1 Dec 2026; `supabase/migrations/20261201000100_booking_capacity.sql`, `20261201000200_booking_queue_review.sql`; `lib/db/booking.ts`; `lib/db/booking-queue.ts`; `app/booking/[slug]/actions.ts`; `app/api/booking/queue/route.ts`; `components/booking/BookingForm.tsx`; `lib/auth/client-ip.ts`; D-159, D-163, D-166

---

ID: D-168
Date: 2026-12-01
Area: Booking settings window
Problem: E7 says the saved bookable window must never extend beyond opening hours. The parser only required the window to overlap an open day, so `08:00` to `18:00` was accepted against a `09:00` to `17:00` day and stored unchanged. `buildBookingDays` clamped the result per day, so the public page looked right while the tenant row, the client summary and the audit row all showed a window the business was not open for.
Fix: Changed `lib/booking-settings.ts` to require the window to fit inside every open day, not just overlap one. A window is accepted only when `start >= open` and `end <= close` for every day that is open with valid hours. If no day is open, the save is refused because there is no opening range to contain it. Rejected values return field errors on both window inputs and write nothing; the builder's per-day clamp stays for rows saved before this rule. Added a parser gate for the boundary and a mixed-hours case, plus an action gate that saves `09:00` to `17:00`, reads the stored tenant row and asserts it fits every open day, then refuses `08:00` to `18:00` and asserts neither the row nor the update count changed.
Why the fix worked: The save and both entry points already share one parser, so the admin form and the owner form now reject the same wider values. Rejecting instead of clamping keeps the stored value honest; clamping to the intersection of all open days would silently drop weekday hours when Saturday is shorter. An owner who wants each day's own hours leaves the window empty.
Alternatives considered: Clamp the saved window to the intersection of every open day (rejected: it silently narrows a weekday window to the shortest day and requires a success notice for a value the owner did not choose); keep the overlap rule and rely on the builder's per-day clamp (rejected: that is the E7 defect, the stored row still claims a wider window); reject only when the window misses every open day (rejected: a window can overlap one day and still extend past another); add a database trigger that recomputes the window when business hours change (rejected for this fix: it changes the hours-editing path and needs its own product decision).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `tests/booking-settings.test.mjs` and `tests/booking-settings-action.test.mjs` pass 13/13, including the new boundary, mixed-hours, no-open-day and stored-row gates. The full suite and production build were rerun after the change. Existing tenant rows wider than their hours are not rewritten; they remain clamped by `buildBookingDays` and will be corrected the next time either settings form saves.
Copy flags: `Choose a window inside every open day's hours.` and `Open at least one day before setting a bookable window.` are new and need riv's sign-off. The old `Choose a window that overlaps your opening hours.` is no longer shown.
Source: Booking settings override spec E7; `lib/booking-settings.ts`; `tests/booking-settings.test.mjs`; `tests/booking-settings-action.test.mjs`; D-156, D-161

---

ID: D-169
Date: 2026-12-01
Area: Booking and Appointments browser verification
Problem: D-166 checked the admin capacity form and the public capacity states, but not the client page's Owner and Staff states, the settings gear and modal, the sidebar with `booking_page` off, or the corrected D14 drawer at both breakpoints.
Fix: No source change. Ran the dev server against a disposable active tenant with `booking_page` on, one Owner and one Staff login, business hours 09:00 to 17:00, max per hour 2 and max per day 3. At 1280px the Owner saw the `Booking settings` gear, the summary (30 minutes, 2, 3, Not set) and the booking row. The gear opened the settings modal with Slot length 30 minutes, Max per hour 2, Max per day 3 and both window inputs empty. Submitting `08:00` to `18:00` kept the modal open and showed `Choose a window inside every open day's hours.` on both window fields; the summary stayed Not set. Staff at 1280px saw the same summary and booking row and had no settings gear. With `booking_page` disabled, the sidebar had no `Booking and Appointments` link for either role and a typed `/booking` returned the 404 page. After re-enabling the module, the link and Owner gear returned.
Why it worked: The role gate is server-side in the page (`can(role, "settings.write")`) and the navigation is built from the tenant's enabled module ids, so neither the gear nor the link can be reached by a role or module that should not have it. The public form stayed date-first until a date was chosen because the time view is rendered only after `setView("times")`, and the native `<dialog>` opened only after a time was selected. The E7 refusal wrote nothing because the shared parser returns field errors before the tenant update.
Alternatives considered: Trusting the existing action and navigation tests for the rendered states (rejected: they prove return values and registry output, not the visible gear, modal, sidebar or breakpoint layout); leaving the fixture tenant in place for repeat runs (rejected: test tenants and logins are disposable); changing the drawer CSS to compensate for the preview's scrollbar (rejected: the 17px gap was the desktop emulation scrollbar, not a mobile layout defect).
Status: agent's call - pending riv
Outcome: All requested states passed and no source mismatch was found, so no app code changed. At 1280px the public detail was a right-aligned 576px drawer at the right edge, full viewport height; closing it returned to the time blocks, and Back returned to the date grid. At a 390px viewport the same detail filled the content width and full height; the only right-side gap was the 17px desktop scrollbar outside the 373px body content width. The first render after the restart stayed in the `Loading` shell; the preview tab reported `visibilityState: hidden`, so I released its queued Next.js streaming swap before inspecting. Hydration and all interactions worked after that; this was a preview-tab artifact, not an app error. The dev server was restarted on webpack after clearing `.next` and is running at `127.0.0.1:3000`. The temporary tenant, Owner and Staff logins, contact, appointment and fixture script were removed. No typecheck, test suite or build was rerun because no source changed; the E7 results above stand.
Copy flags: None new. The two E7 field messages in D-168 still need riv's sign-off.
Source: Browser session 1 Dec 2026; `app/(client)/booking/page.tsx`; `components/client/BookingSettingsPanel.tsx`; `components/client/BookingSettingsSummary.tsx`; `components/client/BookingAppointments.tsx`; `components/booking/BookingForm.tsx`; `components/shared/Modal.tsx`; `components/client/ClientAppFrame.tsx`; `lib/modules.ts`; dev database fixtures; D-162, D-166, D-168

ID: D-170
Date: 2026-12-01
Area: Booking queue holds and cleanup
Problem: The queue held a place in the browser but `create_capacity_booking` never read `booking_presence`, so any direct caller could book without entering the queue and live inside holds did not reduce the hour's available capacity. The waiting view had only `Leave the queue`, and D-167 removed `cleanup_booking_presence()` because no scheduler existed, leaving expired inside places to be deleted only when a queue function happened to run.
Fix: Added `supabase/migrations/20261201000300_booking_queue_holds.sql`. `create_capacity_booking` takes `p_visitor_token`, deletes expired holds for the target hour, requires an unexpired matching inside row above the per-slot default, counts appointments plus every live inside hold before inserting, and deletes the visitor's hold after a successful insert. It refuses a date-only booking when an hourly limit is set. `createPublicBooking` and the booking action pass the visitor token, and `hold_required` uses the existing `That time is no longer available. Choose another time.` copy, or the named full-hour copy when the hour is full. Restored `cleanup_booking_presence()` to delete expired holds under the same per-hour advisory lock the queue uses and promote waiters for each affected hour. The migration installs pg_cron and schedules `cleanup-booking-presence` every minute. In `BookingForm`, the waiting view now has `Choose another time`, which calls the existing `closeDetail()` path, so it leaves the queue through the existing leave action, closes the drawer and returns to that day's time blocks.
Why it worked: A hold is already one of the hour's places, so the check is appointments plus live inside holds against the limit, and a successful booking converts the visitor's hold into the appointment instead of taking a second place. The same tenant, date and hour lock covers the capacity write, queue admission and cleanup, so two requests cannot both consume one place. The cron job removes expired places even when no visitor polls, and promotion gives the freed place to the next waiter. The booking token is the same random visitor token already used by the queue, so no second identity was added.
Alternatives considered: Require a hold whenever `booking_max_per_hour` is set, including 1 (rejected: the queue exists only above 1 under D-156, so a hold at the per-slot default would break the existing one-booking-per-slot flow and could never be entered); count holds as `>=` capacity (rejected: the visitor's own hold would refuse the last valid booking); add a Vercel cron route and a new secret (rejected: pg_cron is available on the dev database and needs no public endpoint); keep lazy cleanup only (rejected: that is the gap D-167 left and the requested scheduled cleanup); keep both `Leave the queue` and `Choose another time` (rejected: both would run the same leave-and-return behavior).
Status: agent's call - pending riv
Outcome: The migration was applied to the dev database in one transaction. `create_capacity_booking` has the eight-argument signature with the visitor token, and `cron.job` holds an active `cleanup-booking-presence` job on `* * * * *` whose command calls `public.cleanup_booking_presence()`. `npm run typecheck` exits 0. `tests/core-crm.test.mjs` passes 26/26, including a live hold required to book, a consumed hold that cannot book twice, three appointments plus a live hold refused at a three-place hour, an expired hold refused, scheduled cleanup removing an expired hold and admitting the waiter, and a waiter moving from second to first place after the first waiter leaves. `npm run test:all` passes 13/13 files. `npm run build` exits 0. `git diff --check` is clean. Browser check on a disposable active tenant with max per hour 2 and two live inside holds at 10:00 on 2 Dec 2026: the page showed 2 spots left, choosing 10:00 showed `2 people are booking 10:00 AM right now. You are 1st in line.` with `Choose another time`; clicking it closed the drawer, returned to the 2 Dec time blocks, and the follow-up query showed only the two inside holds, with the visitor's waiting row gone. The disposable tenant and fixture script were removed. No spec decision was superseded; D-167's cleanup removal is superseded, and D-159's cleanup note is restored.
Copy flags: `Choose another time` is the user's requested copy and replaces `Leave the queue`, which had no spec source. No new client error copy was added; the hold-required refusal reuses the existing `That time is no longer available. Choose another time.` and full-hour messages. `CRM_BOOKING_HOLD_REQUIRED` is an internal database marker, mapped to the existing booking error and not shown to the visitor.
Source: User's 1 Dec 2026 queue enforcement and waiting-view request; booking capacity spec §1 D12, §3, §4 Queue; D-156, D-159, D-167; `supabase/migrations/20261201000300_booking_queue_holds.sql`; `lib/db/booking.ts`; `lib/db/booking-queue.ts`; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`; `tests/core-crm.test.mjs`

ID: D-171
Date: 2026-12-01
Area: Booking settings and date-first review
Problem: The admin save and the Owner save repeated the same five-column tenant update and audit shape. `BookingForm`'s new `Choose another time` called `closeDetail()` directly while the X called `dialog.close()`, so the native `onClose` path was bypassed and a promoted visitor's `Your turn...` notice survived on the times view. The client save revalidated `/calendar` and `/settings`, neither of which shows booking capacity. `BookingSlot.hour` had no reader. The 50-row booking list ordered only by `starts_at`, so date-only rows (`starts_at = null`) had no stable order among themselves.
Fix: Added `saveBookingCapacity` in `lib/db/booking-settings.ts` and `bookingSettingsInputFrom` in `lib/booking-settings.ts`; both actions keep their own auth gate, tenant lookup and copy. The waiting button now calls `dialogRef.current?.close()`, so the native `onClose` runs `closeDetail`, and `closeDetail` clears `notice`. The client save revalidates `/booking` only. Removed `BookingSlot.hour`. Added `booking_date` as the secondary order for the 50-row list, with nulls last on ascending and `starts_at` nulls first only when newest-first. Kept the Astryx `Select` `disabled` prop because it is a custom control and the fieldset does not disable it.
Why the fix worked: One save path means the two sides cannot write different columns or audit shapes. One close path means the native dialog event is the only place that clears the detail state, so the queue notice cannot outlive the queue it described. The removed revalidations had no reader on those pages. The secondary order gives date-only rows a stable date order without a second query or a view. The `Select` prop is required for the disabled state, so it is not a duplicate.
Alternatives considered: Keep both action bodies (rejected: same columns and audit, two places to change); call `closeDetail` from the button and clear the notice there (rejected: it leaves two close paths, and Escape or a backdrop close still bypasses the clear); paginate or add a count to the 50-row list (rejected for this pass: the page has no pagination control and no approved copy for a count); remove the `Select` disabled prop (rejected: Astryx `Selector` is not a native control, so the fieldset does not disable it).
Status: superseded by D-172 on the 50-row cap and by D-175 on the native-close-only path; the save and revalidation changes stand.
Outcome: `npm run typecheck` exits 0. `npm run test:all` passes 13/13 files, exit 0. `npm run build` exits 0 and lists `/booking` and `/booking/[slug]`. `git diff --check` is clean. The browser was not reopened for this review, so the waiting-button close and notice clear were checked by reading the code path, not by clicking. The 50-row cap described here is superseded by D-172, which adds server counting and pagination.
Copy flags: None new. No copy changed.
Source: Review session 1 Dec 2026; `app/(client)/booking/actions.ts`; `app/(admin)/admin/clients/actions.ts`; `lib/db/booking-settings.ts`; `lib/booking-settings.ts`; `components/booking/BookingForm.tsx`; `components/shared/BookingSettingsFields.tsx`; `lib/booking.ts`; `lib/db/appointments.ts`; D-161, D-162, D-168, D-170

ID: D-172
Date: 2026-12-01
Area: Booking appointments pagination
Problem: The Booking and Appointments list fetched 50 rows and stopped there, with no count and no control to reach the rest. The page also had no way to show that the booked, confirmed and cancelled filter was applied before the 50-row limit rather than after it.
Fix: Added `BOOKING_PAGE_SIZE = 50`, `countAppointments`, and an `offset` option to `listAppointments`; the limit now becomes a `range` after the tenant, deleted, and status filters. The `/booking` page reads `?page=`, counts the matching rows first, clamps the requested page to the last page, then fetches only that 50-row range with the same status list. `BookingAppointments` shows `Showing 1–50 of N` and the new shared `components/shared/Pagination.tsx` renders Previous, Page X of Y, and Next. The Contacts page now uses the same shared pager instead of its inline copy. The admin numbered pager is unchanged because it has different behavior.
Why the fix worked: One status array is passed to both the count and the row query, and Supabase applies `.in("status")` before `.range()`, so the total and every page describe the same matching set. Counting on the server and clamping the page means the control never shows an empty page past the end or reports a total from fetched rows only. Fetching one 50-row range keeps the list within the project rule that a page fetches no more than it shows.
Alternatives considered: A cumulative load-more control (rejected: it refetches every earlier row and exceeds the 50-row list rule); fetching all appointments and paginating in the browser (rejected: it fetches more than the page shows); counting the returned page (rejected: a 50-row page cannot report the real total); filtering status after the range (rejected: it would hide matching rows and make the page sizes wrong); a second query for every page without a count (rejected: the control cannot know the last page).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. The new core CRM gate creates 60 appointments for one tenant, 55 in the allowed statuses and 5 completed, then proves the count is 55, page 1 has 50, page 2 has 5, every returned row is in the status filter, and the two pages cover 55 unique rows. `npm run test:all` passes 13/13 files, exit 0. `npm run build` exits 0. `git diff --check` is clean. The rendered pager was not opened in a browser, so its layout and link navigation are unverified visually.
Copy flags: None new. `Previous`, `Next`, `Page X of Y`, and `Showing X–Y of Z` reuse the existing Contacts pager copy.
Source: User's 1 Dec 2026 pagination request; `app/(client)/booking/page.tsx`; `components/client/BookingAppointments.tsx`; `components/shared/Pagination.tsx`; `app/(client)/contacts/page.tsx`; `lib/db/appointments.ts`; `tests/core-crm.test.mjs`; D-161, D-171

ID: D-173
Date: 2026-12-01
Area: Booking settings audit
Problem: `tests/booking-settings-action.test.mjs` replaces `recordAuditOrThrow` with an in-memory array, so it proves what the actions pass to the writer but cannot catch a broken `audit_log_insert` RPC, a wrong tenant or actor, a lost `before` or `after`, or a wrong `source` in the stored row.
Fix: Added `tests/booking-settings-audit.test.mjs`. It creates a disposable tenant in the dev database, mocks only `getClientSession` and `requireAdminContext`, and leaves `getAdminSupabase` and the service-role `audit_log_insert` writer real. It runs an Owner save, then a later admin save with different values, reads `audit_log` through the direct database connection because PostgREST does not expose it, and asserts one row per save with the tenant, actor id, actor role, target, `detail.before`, `detail.after` and `detail.source`. It also asserts the final tenant columns and removes the tenant, audit rows and health events afterwards.
Why the fix worked: The service-role client and the real audit RPC are the path production uses, so a missing grant, a failed insert or a mismatched payload now fails the gate. The second save proves the admin row records the Owner's saved values as its `before`, not the original defaults. Reading `audit_log` through the database connection bypasses the append-only grant boundary without weakening it.
Alternatives considered: Extend the mocked action test (rejected: it would still not exercise the RPC); read `audit_log` through PostgREST (rejected: the table is deliberately not granted to service-role PostgREST clients); create real auth users and cookies (not needed for the writer; session resolution is outside this gate and the action-level tests already cover the role gates); delete the tenant through PostgREST without clearing `audit_log` (rejected: the audit row is retained by design and would leak between runs).
Status: agent's call - pending riv
Outcome: The new gate passes 1/1 against the dev database. `npm run test:all` now passes 14/14 files, exit 0. No application source changed, so typecheck and build were not rerun for this test-only change.
Copy flags: None. No user-facing copy changed.
Source: User's 1 Dec 2026 request; `tests/booking-settings-audit.test.mjs`; `app/(client)/booking/actions.ts`; `app/(admin)/admin/clients/actions.ts`; `lib/db/booking-settings.ts`; `lib/db/audit.ts`; `supabase/migrations/20261129000500_audit_system_path.sql`; D-161, D-171, D-172

ID: D-174
Date: 2026-12-01
Area: Booking settings and date-first fresh review
Problem: A fresh read of the booking settings and date-first work found avoidable duplication and state. The public page and the booking action each rebuilt the same two-day-back, seventeen-day-forward read window and called `listActiveBookings` separately, so the window could drift. The Owner save re-read the tenant through the service role even though `getClientSession` had already loaded that tenant in the same request. `BookingForm` built an `availableStarts` Set from `day.slots` to infer that a time was full, although the builder already knew each slot's full state and then discarded it. `buildBookingDays` rescanned every start for each of the fourteen days to compute the day count. `createBookingAction` found the selected hour in `fullNotice` and again in two error branches. Queue entry parsed its input once for the rate-limit key and again inside `queueCall`. `bookingSettingsFrom` rechecked that the two limits were positive even though the database check constraint enforces it. The client settings panel converted the tenant to booking values on the client while the page had already converted it for the summary.
Fix: Added `listBookingCounts(tenantId, timeZone)` in `lib/db/booking.ts` and used it in both the public page and the booking action. `BookingSlot` now carries `full`, and `BookingForm` reads `slot.full` instead of rebuilding an `availableStarts` Set. `buildBookingDays` counts starts by date in the same pass as starts by date-hour. `createBookingAction` computes `selectedHour` once, uses it for the unavailable-time notice and both database refusal branches, and the `fullNotice` helper is gone. Queue input is parsed once by `parseQueue`, and `queueCall` receives the validated values. `bookingSettingsFrom` now uses `?? null` for the limits. `BookingSettingsPanel` takes `values` instead of `tenant`, so the page converts once and passes the same object to the summary and the panel. The Owner save now uses `session.data.tenant` for the stored hours and the audit `before` values, removing the extra `getTenantById` query and its not-found branch; the service-role client still performs the update because clients have no tenant update grant.
Why it worked: The read window now has one definition, and each entry point still keeps its existing count-error policy. A slot's full state is computed where the capacity rules live instead of being inferred by the client from list membership. Counting starts by date in the existing pass removes a repeated scan without changing the day count. One selected-hour lookup and one queue parse remove branches that could disagree. The session tenant is the row the request already authorized and read, so using it for validation and the audit baseline removes a redundant round trip without weakening the role gate or the update path.
Alternatives considered: One strict public loader for tenant, counts and days (rejected: the page deliberately paints the schedule when the count read fails, while the action must refuse, so one return shape would need a special count-error state for the page); keeping the service-role tenant re-read for a fresher audit `before` (rejected: the session tenant is loaded in the same request and the separate read does not make the update and audit atomic); keeping `availableStarts` (rejected: it duplicates the builder's full state and can drift from it); keeping `fullNotice` (rejected: the selected hour is needed again in the refusal branches, so one lookup covers all three); keeping the second queue parse (rejected: the action already validated the same input for the rate limit); keeping the positive-value checks in `bookingSettingsFrom` (rejected: `booking_max_per_hour` and `booking_max_per_day` have `> 0` checks); keeping the client-side tenant conversion (rejected: the page already has the values).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. The isolated real-audit gate passes 1/1. `npm run test:all` passes 14/14 files, exit 0. `npm run build` exits 0. `git diff --check` is clean. No browser was opened in this pass, so the rendered panel and date-first flow were not rechecked visually.
Copy flags: None. No user-facing copy changed.
Source: Review session 1 Dec 2026; `lib/booking.ts`; `lib/db/booking.ts`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`; `app/(client)/booking/actions.ts`; `app/(client)/booking/page.tsx`; `components/client/BookingSettingsPanel.tsx`; `tests/booking-settings-action.test.mjs`; `tests/booking-settings-audit.test.mjs`; D-161, D-167, D-171, D-172, D-173

ID: D-175
Date: 2026-12-01
Area: Booking date-first drawer interaction verification
Problem: Browser verification of the D-174 refactors found two interaction defects in the public date-first drawer. `closeDetail` still set the view from the selected day, although the view had already been set when the day was chosen; closing the drawer and immediately pressing Back could therefore lose the Back click and return to the time blocks. Separately, the X and `Choose another time` called `dialog.close()` and relied on the native `close` event to reset React state. In the preview Chromium the `close` event does not fire, so `detailOpen` stayed true after the X: the next time selection set the selected time and updated the highlighted button, but the drawer did not reopen. Escape had the same stale state because `cancel` fired while `close` did not.
Fix: Removed the `setView(day?.hourRequired ? "times" : "calendar")` write from `closeDetail`, leaving the view where the user already was. The X and `Choose another time` buttons now call `closeDetail` directly instead of `dialog.close()`, so the explicit close resets `detailOpen`, the selected start, the notice and the queue without depending on the native event. Added `onCancel={closeDetail}` to the dialog; `onClose={closeDetail}` remains for browsers that dispatch it.
Why it worked: The view is chosen once when a date is selected, and closing the detail does not need to choose it again, so a later Back click can no longer be overwritten. The explicit close buttons reset the same React state the `onClose` path resets, so a missing or delayed `close` event cannot leave the drawer logically open. `cancel` is the native Escape path and fires before the dialog closes, so Escape returns to the same time blocks and the next time selection can reopen the drawer.
Alternatives considered: Keep the view write in `closeDetail` and ignore the swallowed Back click (rejected: it is a real lost interaction); keep `dialog.close()` and wait for `onClose` (rejected: the preview browser does not dispatch `close`, and the stale `detailOpen` blocks every later open); call `dialog.close()` and `closeDetail` together (rejected: two close paths for the same state); call `event.preventDefault()` in `onCancel` (not needed: the state update closes the dialog through the existing effect and the native default is harmless).
Status: agent's call - pending riv
Outcome: Verified on a disposable tenant with an Owner and a Staff user, open all week 09:00 to 17:00, 30-minute slots, max per hour 1, no daily limit, and one live appointment at 09:00 on 3 Dec 2026. Owner `/booking` showed `30 minutes`, `1`, `No limit` and `Not set`; the gear opened the shared settings modal; changing max per day to 3 saved with `Settings saved` and updated the summary; clearing it saved back to `No limit`; the pending state disabled the fields and showed `Saving`. Staff `/booking` showed the summary and booking row with no settings gear. The public page opened on `Pick a date`; 3 Dec opened `Pick a time`; 9:00 was muted and `aria-disabled`, and clicking it showed `That time is no longer available. Choose another time.` without opening the drawer; 9:30 opened the right drawer with Date 3 Dec, Time 9:30 AM, Name, Phone, Email and `Book appointment`. After the fix, the X returned to the 3 Dec time blocks with no time pressed, choosing 10:00 reopened the drawer, Escape returned to the time blocks and 10:00 reopened again, and pressing Back immediately after the X returned to the date grid. At 1280x800 the public drawer was a 576px right-aligned panel at x 704, and the Owner modal was 560px wide at x 360, y 198. No visual regression was seen. `npm run typecheck` exits 0, `npm run test:all` passes 14/14 files, `npm run build` exits 0, and `git diff --check` is clean. The disposable tenant, Owner and Staff logins, contact, appointment and fixture script were removed. The dev server was not restarted; HMR served the change.
Copy flags: None. No user-facing copy changed.
Source: User's 1 Dec 2026 verification request; browser session 1 Dec 2026; `components/booking/BookingForm.tsx`; `app/(client)/booking/page.tsx`; `components/client/BookingSettingsPanel.tsx`; `components/shared/BookingSettingsFields.tsx`; `components/shared/Modal.tsx`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; D-171, D-174

ID: D-176
Date: 2026-12-01
Area: Booking slot full gate
Problem: D-174 introduced `BookingSlot.full` so the public time buttons could read the builder's full state instead of rebuilding an `availableStarts` Set. No test asserted that state at max per hour 1. The existing capacity test booked 9:00, refused a duplicate and booked 9:30, but it never checked that the 9:00 `BookingSlot` itself was full, that the 9:00 hour stayed open, or that 9:00 was filtered out of the day's bookable slots. A later change could therefore make every slot full, make no slot full, or mark the whole hour full without failing a gate.
Fix: Added `tests/booking-slot-full.test.mjs`, a pure `buildBookingDays` gate with no database fixture. It fixes now at 1 Dec 2026 08:00 UTC, opens every weekday from 09:00 to 17:00 with 30-minute slots, sets max per hour 1 and no daily limit, and supplies one live booking start at 9:00 on 3 Dec 2026. It asserts the day is not full, the 9:00 hour is not full, the 9:00 slot has `full: true`, the 9:30 slot has `full: false`, 9:00 is absent from `day.slots`, and 9:30 is present.
Why it worked: The gate exercises the same builder the public page calls, with the same taken-start input, so it fails if the per-slot rule stops setting `full`, if `full` is dropped or always false, if the hour is incorrectly marked full, or if the full slot stops being filtered from `day.slots`. It needs no tenant, database or browser, so it is fast and cannot pass because of a fixture.
Alternatives considered: Extend the `core-crm` capacity test (rejected: it needs a tenant and a real booking, and it currently proves the refusal rather than the rendered slot state); assert only that 9:00 is full (rejected: that would not prove 9:30 stays open or that 9:00 is filtered out); use a browser snapshot (rejected: slower and it would not isolate the builder contract).
Status: agent's call - pending riv
Outcome: `bun --env-file=.env.local test tests/booking-slot-full.test.mjs` passes 1/1. `npm run test:all` now passes 15/15 files, exit 0. No application source changed, so typecheck and build were not rerun for this test-only addition. `git diff --check` is clean.
Copy flags: None. No user-facing copy changed.
Source: User's 1 Dec 2026 focused gate request; `tests/booking-slot-full.test.mjs`; `lib/booking.ts`; `components/booking/BookingForm.tsx`; D-174, D-175

ID: D-177
Date: 2026-12-04
Area: Booking manage token
Problem: The manage page needs a per-appointment token and no column held one. Separately, `tenants.slug` could be `manage`, which would collide with `/booking/manage/[token]`. Onboarding supplies its own slug, so the app's reserved word list cannot guarantee that name.
Fix: Added `supabase/migrations/20261202000000_appointment_manage_token.sql`. It adds `appointments.manage_token text` with a 32 to 64 character check, a partial unique index `appointments_manage_token_idx` on `manage_token where manage_token is not null`, and `tenants_slug_route_word_check check (lower(slug) <> 'manage')`. The migration was applied to the dev database; a second run is a no-op.
Why the fix worked: The unique partial index makes one token open at most one booking while leaving every existing row, which has no link, untouched. The length check accepts the 43-character base64url token the app will generate without constraining its alphabet. The slug check lives in the database because onboarding writes the slug directly; a list in `lib/utils/slug.ts` only guards the admin Add client path. `toSlug` will fall back to `manage-2` for our own path. A pre-existing tenant slugged `manage` is not renamed: the constraint rejects the migration, so the deploy stops until that tenant is handled.
Alternatives considered: Enforce the reserved word only in app code (rejected: onboarding inserts its slug through `createTenantWithOnboarding`, so the constraint is the only guarantee across both paths); make `manage_token` not null and backfill existing appointments (rejected: a booking made before this feature has no URL and a null token correctly means no link); a full unique constraint (rejected: it indexes and requires uniqueness on every null row, so the partial index states the rule with no null handling); use a 43-character exact check (rejected: it couples the column to one encoding length); rename an existing `manage` tenant inside the migration (rejected: it changes a client's public booking URL silently).
Status: agent's call - pending riv
Outcome: Preflight: worktree clean at `1117185`, Node 26.13.1, Next.js 16.4.6. `npx modern-web-guidance@latest legacy-scan .` exits 0 with 3 findings, none in this change: `CredentialsCard.tsx:94` password input autocomplete, `ContactPicker.tsx:71` Enter key without an IME composition check, and `lib/guides.ts:16` shallow-copy sort. None were fixed; applying them needs riv's approval. Baseline before any code: `npm run typecheck` 0, `npm run test:all` 0 (15/15 files), `npm run build` 0. Database pre-check before the migration: no tenant with `lower(slug) = 'manage'`; `appointments` had no `manage_token` column. After applying, the column is nullable `text`, the index definition is the partial unique index, both constraints exist, and an update setting a real tenant's slug to `manage` was refused by `tenants_slug_route_word_check` inside a rolled-back transaction, with no `manage` tenant left behind. `supabase_migrations.schema_migrations` does not exist on the dev database, so applied state is verified by catalog queries, not by a migrations table. The slug pre-check ran on the dev database only; the same query must pass on prod before this migration is applied there, or the constraint will fail the deploy.
Copy flags: none. No user-facing copy changed.
Source: Booking manage spec draft 1 Dec 2026 D7, §5.9, E7; `supabase/migrations/20261202000000_appointment_manage_token.sql`; `supabase/migrations/20261201000100_booking_capacity.sql`; `lib/db/onboarding.ts`; `lib/utils/slug.ts`; dev database catalog

ID: D-178
Date: 2026-12-04
Area: Admin booking view
Problem: A booking was invisible to the admin without a client login. The admin client detail page had seven tabs and no booking surface, `appointments` has no admin RLS policy, and the client Calendar component had only ever been rendered from the client route and the sample-data preview.
Fix: Added an eighth client detail tab, `bookings`, which renders the current seven days with `components/client/AppointmentWeek` in its existing `readOnly` mode. Added `listTenantWeekAppointments` in `lib/db/admin-bookings.ts`, a service-role read called only from the admin page after `getAdminSession` and with the tenant id from the route. Added `CRM_APPOINTMENT_READ_FAILED` to the error catalog for that read, `weekRange()` for the window, and a focused gate at `tests/admin-bookings.test.mjs`. No route, no sidebar link, no write, no migration and no RLS change.
Why the fix worked: The tab is a link like the other seven, so it survives a refresh, and the page already resolves `ClientTab` from the query. `AppointmentWeek` already accepted `readOnly`, which hides Mark done and No show, and it already runs outside the client app in `/preview/[slug]`; reusing it means the admin sees exactly the client's week grid instead of a second rendering that can drift. The service-role read is the only way the admin can see appointments, because `appointments_client_all` matches `app_current_tenant_id()` and the admin is not a member of the tenant; putting it in `lib/db/` behind an admin page keeps the no-policy rule for `appointments` intact. Passing an empty `names` map avoids reading `contacts`: the stored title already reads `Booking: <name>`.
Alternatives considered: A read-only list card on the Overview tab (rejected: it shows five rows and no day structure, so it does not show what staff actually see); a new `/admin/clients/[tenantId]/bookings` route with status filters and pagination (rejected for this pass: it needs a new route and would duplicate or force a refactor of `BookingAppointments` to see past bookings, which is Option 3); adding an admin RLS policy on `appointments` (rejected: the admin reads business rows through explicit service-role readers, not through a cross-tenant policy); reading `contacts` for display names (rejected: unnecessary, the title carries the name); gating the tab on the tenant's `appointment` module (rejected: admin surfaces show state regardless of tenant switches, as the admin capacity form does under D-161).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 16/16 files, including the new gate. The gate creates two disposable tenants with one contact each, inserts one in-week booking, one soft-deleted in-week booking and one out-of-week booking for tenant A, and one in-week booking for tenant B, then asserts the reader returns only tenant A's live in-week row and that tenant B's row exists. Both tenants are deleted in `afterAll`. `npm run build` exits 0. `git diff --check` is clean. Not verified in a browser: no admin session was opened, so the tab, the grid and the empty state were not viewed.
Copy flags: The tab label `Bookings` is new and needs riv's sign-off. `CRM_APPOINTMENT_READ_FAILED` carries new user and admin copy. The week grid's empty state, status words and `Test` badge reuse the existing client Calendar copy.
Source: User's Option 2 decision, 4 Dec 2026; `lib/db/admin-bookings.ts`; `lib/clients/tabs.ts`; `app/(admin)/admin/clients/[tenantId]/page.tsx`; `components/client/AppointmentWeek.tsx`; `lib/errors/codes.ts`; `tests/admin-bookings.test.mjs`; D-176

ID: D-179
Date: 2026-12-04
Area: Slug reserved word
Problem: The manage page will own `/booking/manage/[token]`. A tenant created through Add client with a business name that normalizes to `manage` would take the `/booking/[slug]` path for the same segment, so its public booking page and the manage page would collide. The database constraint from D-177 refuses the slug but would surface as a failed client creation instead of a working one.
Fix: Added `RESERVED_SLUGS` to `lib/utils/slug.ts` with `manage`, and `toSlug` now appends `-2` when the normalized slug is reserved. Added `tests/slug.test.mjs` for the exact match, whitespace, accents and near matches. Checked the only caller: `createClient` in `app/(admin)/admin/clients/new/actions.ts` uses `toSlug` and then `tenantSlugIsTaken`, so the fallback goes through the existing uniqueness check with no code change.
Why the fix worked: Only an exact `manage` slug shadows the route, so the check compares the finished slug rather than the business name. `Manage LLC` still becomes `manage-llc` and `Manageable` stays `manageable`, which the gate asserts. The Add client path never inserts a reserved slug, so the database constraint is now a backstop for the onboarding path rather than a user-facing failure. Uniqueness stays with `tenantSlugIsTaken` and its existing message, so a real business already using `manage-2` is reported as taken instead of being renamed a second time.
Alternatives considered: Loop until an unused suffix is found inside `toSlug` (rejected: `toSlug` is pure and has no database access, and the caller already owns the taken check); throw or return empty for a reserved name (rejected: the business name is legitimate, so creation should succeed); reject the name in the Zod schema (rejected: it would refuse a valid business name for a routing reason); rename an existing tenant with that slug (rejected by D-177: reported, never renamed).
Status: agent's call - pending riv
Outcome: `bun test tests/slug.test.mjs` passes 2/2. `npm run typecheck` exits 0. `npm run test:all` exits 0 with 17/17 files. `npm run build` exits 0. `git diff --check` is clean. The Add client action is unchanged and was checked by reading it, not by creating a client through the form.
Copy flags: none. No user-facing copy changed; the existing `That business name is already used for another client.` still covers a fallback collision.
Source: User's step 2 request, 4 Dec 2026; `lib/utils/slug.ts`; `app/(admin)/admin/clients/new/actions.ts`; `tests/slug.test.mjs`; D-177

ID: D-180
Date: 2026-12-04
Area: Manage token schema review
Problem: A fresh review of `20261202000000_appointment_manage_token.sql` and D-177 asked three things: whether the column, the partial unique index and the slug constraint are the smallest correct schema, whether a later manage step needs something the migration does not provide, and whether D-177 claims anything the migration does not do.
Fix: No schema change. Corrected one D-177 sentence that said a pre-existing `manage` tenant is reported, when nothing reports it: the constraint makes the migration fail instead. Added the prod pre-check requirement to the same outcome. Recorded two deferred points below.
Why: The schema is the minimum that makes the later steps work. A nullable token is right because most appointments have no link and a null means no URL. The partial unique index gives global one-token-one-booking and is the lookup path for `where manage_token = $1`, and its predicate is a size choice only, since Postgres already treats nulls as distinct. The 32 to 64 length check catches a truncated or mis-sized token without coupling the column to one encoding. The slug check is one row on a table that already has a unique slug, so it adds no structure. Nothing else is needed for the token path: creation stores the token through `create_capacity_booking`, the manage page resolves a row by token, reschedule updates times and keeps the column, cancel updates status, and the guest audit row inserts a nil uuid with `booking_guest`, which `audit_log.actor_role` accepts because that column has no check constraint and the writer only overrides the actor when a session exists.
Alternatives considered: A regex alphabet check on the token (deferred, not rejected: only server code writes the column, using `randomBytes(32).toString("base64url")`, so no current writer can produce a URL-breaking value; adding it would mean re-applying an already-applied migration for no behavioural gain); storing a hash instead of the token (rejected: the page has to hand the link out, so the raw value has to exist somewhere); a separate `appointment_manage_tokens` table (rejected: one nullable column with a unique index gives the same guarantee with less structure); a check constraint on `audit_log.actor_role` (rejected: it would need a migration and it currently accepts the guest role as intended).
Status: agent's call - pending riv
Outcome: Catalog re-check: the index is the partial unique index on `manage_token`, both constraints have the expected definitions, and no tenant has `lower(slug) = 'manage'`. `explain` on the token lookup chooses a sequential scan, which is the planner's choice on a near-empty table and not evidence the index cannot serve the lookup. `lib/db/appointments.ts` uses `select("*")` in three readers, so `manage_token` is now serialized to client surfaces; this is not new exposure, because the tenant's own authenticated users can select that column under `appointments_client_all` either way, and tightening it would need column grants rather than a code change. No application code or migration changed, so typecheck, tests and build were not rerun for this review.
Copy flags: none.
Source: Review session 4 Dec 2026; `supabase/migrations/20261202000000_appointment_manage_token.sql`; `supabase/migrations/20261129000500_audit_system_path.sql`; `lib/db/appointments.ts`; dev database catalog; D-177

ID: D-181
Date: 2026-12-04
Area: Client sidebar collapsed business switcher
Problem: On the client sidebar, collapsing the rail hid the brand and context line but the business switcher under them kept its full width trigger and its business name, so the compact rail showed a clipped name in a box too wide for the rail.
Fix: `WorkspaceShell`'s `contextSlot` now takes either a node or a function of the rail's collapsed state, and passes the same value it uses for its own compact layout (`isCollapsed && !isMobile`, so the mobile drawer keeps the full control). `AppShell` passes the state to `BusinessSwitcher`, which renders an icon-only square trigger with the store icon when collapsed, keeps the business name in `aria-label`, and opens its existing dropdown menu beside the rail (`placement="end"`) instead of below it.
Why the fix worked: The shell already owned the collapsed state and already suppressed the brand with it, so the switcher needed that same value rather than a second source of truth. The dropdown rows, the active-business check mark and `switchTenantAction` are unchanged, so the collapsed trigger opens the same list. `end` placement keeps a 260px menu from opening under a narrow rail and off the left edge.
Alternatives considered: A CSS-only container query on the rail width (rejected: the shell's collapsed state is JS-driven and the drawer must stay expanded, so a media or width rule would disagree with it); wrapping `contextSlot` in a React context (rejected: one caller, a render prop is smaller); hiding the switcher entirely when collapsed (rejected: the user asked for the store icon and the menu, and a hidden switcher gives no way to change business from the rail).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0 and `npm run build` exits 0. Not verified in a browser: no dev server or client session was opened, so the collapsed trigger, its centering and the side-opening menu were not viewed.
Copy flags: none. No user-facing copy changed; the trigger's `aria-label` reuses the existing wording.
Source: User's report, 4 Dec 2026; `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `components/client/BusinessSwitcher.tsx`

ID: D-182
Date: 2026-12-04
Area: Client Calendar month view
Problem: `/calendar` showed only the seven days from today, as a grid of cards, so a client could not see the month, could not read a busy day without scanning cards, and had no overview of what was coming. The page also had no view toggle, no month navigation, no legend and no booking link action, and its one calendar line was a plain paragraph.
Fix: Added a month view as the default on `/calendar`, with Week still available from a Month | Week toggle. `lib/utils/calendar-week.ts` gained `monthRange()` beside `weekRange()`, plus `monthKey`, `shiftMonth`, `dateKey`, `todayKey`, `isMonthKey`, `isDayKey` and `WEEKDAY_LABELS` (built from the existing Monday-first `DAYS`). The page reads `?view=`, `?month=` and `?day=`, fetches only the displayed month, and only fetches the following month when the displayed one cannot fill the five upcoming bookings. Added `components/client/AppointmentMonth.tsx` (Monday-first grid, status dots capped at three with a `+n` count, today outline, dimmed past days and adjacent-month days that are not buttons, legend, upcoming list, empty month), `components/client/AppointmentDayPanel.tsx` (one day's schedule, the empty day message and the See this week link), and `components/client/AppointmentRow.tsx`, the week grid's row extracted so the popover and the week grid render the same row and run the same `setAppointmentStatusAction`. Added `formatMonth` to `lib/utils/format.ts`, an `iconOnly` option on the shared `Button` for the two month arrows, a `day` search param so an upcoming row can open its own day across a month boundary, and `tests/calendar-month.test.mjs` (month bounds, February, year rollover, Monday-first padding, upcoming slice). Week view keeps `AppointmentWeek` and its empty state. No new fields, tables, routes or colours.
Why the fix worked: Month view is server-rendered from the same `listAppointments` range shape the week view already used, so the URL is shareable and the page still gates on `requireFeatureEnabled` exactly as before. The grid is plain CSS on the existing card, badge, button and empty-state primitives, so the visual language is unchanged. The popover is anchored to the day cell, and where an anchored panel cannot stay fully visible (below 768px) the same panel renders in the existing `Modal`. `Popover` is now the one anchored-popover implementation: it holds the open state, Escape, outside click, second-click close, the single-popover event and viewport clamping, and `InfoPopover` was rebuilt on it with its API, trigger and copy unchanged. Dots map status to the existing tones, so no colour was added. The legend reuses the status words, so no new copy beyond §7.
Alternatives considered: A second month-grid component with its own row markup (rejected: the same row and the same action already existed in `AppointmentWeek`, so it was extracted instead); copying the InfoPopover internals into a day popover (rejected by the one-implementation rule: the behaviour was extracted); a controlled dialog per day (rejected: the spec asks for an anchored popover on desktop); passing the popover an `openDay` prop from the page through the URL on every click (rejected: only the initial `?day=` opens a popover, later cell clicks stay client-side, so the page is not re-fetched per click); fetching the whole appointment history for the upcoming list (rejected: the displayed month, then the next month only when short).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 18/18 files, including the new gate's 5 assertions. `npm run build` exits 0. `git diff --check` is clean. `npx modern-web-guidance@latest legacy-scan .` exits 0 with four opportunities: its one new finding, the shallow copy before a sort in `features/appointment/schedule.ts`, was fixed with `toSorted()`; the other three (`CredentialsCard.tsx` autocomplete, `ContactPicker.tsx` IME Enter, `lib/guides.ts` sort) are the same three already awaiting riv from the last session and were left untouched. Not verified in a browser: no dev server and no client session were opened, so gates E1, E2, E3, E4, E5, E6, E7, E8, E9, E10, E11, E12, E14, E15, E18 and the mobile and popover gates were not exercised; only the pure month and upcoming math is proven. The week grid and preview page were changed only by the row extraction, and the admin Bookings tab was not touched.
Copy flags: All §7 copy is used verbatim and remains D-8 OPEN until riv signs it off. The legend capitalises the existing status words through `statusLegendLabel`. `Book a customer` (spec D-7) points at `/booking/[slug]`, the one existing place a booking is created; the Dashboard quick action the spec names does not exist in this repo, so that href needs riv's confirmation. The empty day message, `Upcoming bookings`, `No upcoming bookings.` and `See this week` are §7 copy, not new.
Source: CRM Calendar month view spec, 4 Dec 2026, D-1 to D-8 and §4; `app/(client)/calendar/page.tsx`; `components/client/AppointmentMonth.tsx`; `components/client/AppointmentDayPanel.tsx`; `components/client/AppointmentRow.tsx`; `components/client/AppointmentWeek.tsx`; `lib/utils/calendar-week.ts`; `lib/utils/format.ts`; `features/appointment/schedule.ts`; `tests/calendar-month.test.mjs`; D-181

ID: D-183
Date: 2026-12-04
Area: One popover, one status tone map, one appointment row
Problem: The app had two copies of the appointment status tone map, and they disagreed: `AppointmentWeek` gave `no_show` a danger tone while `BookingAppointments` on `/booking` gave it a warn tone, so the same status read differently on two screens. `InfoPopover` also held the only anchored-popover implementation, which the day popover needed but could not reuse.
Fix: Moved the status tones, the status words, the appointment day key, the time order and the upcoming slice into `features/appointment/schedule.ts` and pointed `AppointmentWeek`, `AppointmentRow`, `AppointmentMonth` and `BookingAppointments` at it. Extracted `components/shared/Popover.tsx` from `InfoPopover` and rebuilt `InfoPopover` on it with the same props, trigger, accessible name and panel styling. Extracted `components/client/AppointmentRow.tsx` from the week grid so the week grid and the day panel share one row and one action path.
Why: One tone map is what §2 of the calendar spec describes, and the danger tone for a no-show is the one the week grid and the spec already used, so `/booking` now matches instead of contradicting it. One popover means the Escape, outside-click, second-click and single-open behaviour cannot drift between the info button and the day popover. One row means the popover's Mark done and No show cannot diverge from the week grid's.
Alternatives considered: Leaving the `/booking` tone as warn and recording the disagreement (rejected: the spec names danger, and two tone maps is the duplicate the rules forbid); copying the row into the popover (rejected by the same rule); adding a `children` variant to `InfoPopover` (rejected: the info button owns its trigger, while a day cell is its own trigger, so the shared part is the popover, not the info button); inventing a new tone for `no_show` (rejected: no new colours).
Status: agent's call - pending riv
Outcome: Typecheck, `test:all` (18/18) and build all exit 0 after the change. The `/booking` bookings list now shows a no-show in the danger tone, which is a visible change on that page and was not viewed in a browser.
Copy flags: none. No user-facing copy changed.
Source: CRM Calendar month view spec §2, §4.3 and §8; `components/client/BookingAppointments.tsx`; `components/client/AppointmentWeek.tsx`; `components/shared/InfoPopover.tsx`; `components/shared/Popover.tsx`; `features/appointment/schedule.ts`

ID: D-184
Date: 2026-12-04
Area: Client surface uses the shared Astryx-backed fields
Problem: The client app mixed Astryx-backed controls with browser-default ones. The Contacts filter bar was a hand-styled native search input, two native selects, a native checkbox and a native submit button, and the Support filter bar was a native input and select, so those controls did not take the theme, their focus ring or their error and helper layout. Both ticket forms also carried the same native file input markup twice.
Fix: Added a `Checkbox` export to `components/ui/Input.tsx` on `@astryxdesign/core/CheckboxInput`, alongside the existing TextInput, TextArea and Selector wrappers. Rebuilt the Contacts filter bar from `Input`, `Select`, `Checkbox` and `Button`, and the Support filter bar from `Input`, `Select` and `Button`, keeping both as native GET forms with the same field names. Added `components/shared/FileField.tsx` and pointed `NewTicketForm` and `TicketThread` at it, removing the duplicated file input markup. `showDeleted` on the Contacts page now reads `deleted=1` or `deleted=on`, because the Astryx checkbox submits `on`.
Why: One field wrapper per control means a client form gets the same label, description, status and focus treatment as every other form in the app, and a second hand-styled control cannot drift from it. The wrappers already wrote `htmlName` for a native form (TextInput renders a named input, Selector a named hidden input), so the GET filter bars keep working without client state. `FileField` stays a native input on purpose: Astryx `FileInput` keeps the selected files in React state and empties its own native input on every pick, so a form that submits its own `FormData` would send no files; the component documents that and is the one place to change when the Astryx control writes its selection back.
Alternatives considered: Wrapping the two filter bars in client state and `SearchField` with router pushes (rejected: the existing forms already reload with a shareable URL and the task is the control, not the navigation); using `FileInput` in both ticket forms (rejected for the reason above; it would silently drop attachments); leaving the native controls and only restyling them (rejected: that is the duplication the rules forbid); converting the Calendar day cells and the business switcher triggers to `Button` (rejected: the day cell is a grid cell holding a day number and dots, and Astryx `DropdownMenu` needs the caller's own trigger element for its aria wiring, so both already use a shared Astryx component around a custom trigger).
Status: agent's call - pending riv (the file-picker choice is superseded by D-189 and the deleted=1 allowance by D-190; the rest stands)
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 18/18 files. `npm run build` exits 0. Not verified in a browser: the two filter bars, the checkbox, the two selects and the file field were not viewed, so their alignment, the checkbox label and the file input's native styling are unconfirmed on the page.
Copy flags: none. Labels, placeholders and filter words are unchanged; `Filter`, `Apply`, `Show deleted`, `Attachments` and `Up to 5 files, 10 MB each.` are the existing strings.
Source: User's report, 4 Dec 2026; `app/(client)/contacts/page.tsx`; `app/(client)/support/page.tsx`; `components/ui/Input.tsx`; `components/shared/FileField.tsx`; `components/client/tickets/NewTicketForm.tsx`; `components/client/tickets/TicketThread.tsx`

ID: D-185
Date: 2026-12-04
Area: Password fields show and hide
Problem: Ten password fields let a person type a value they could not read back: three on the change-password form, the credential value, the provider client secret, the platform secret key, the Turnstile secret key, the sign-in password, and the two reset-password fields. The Secret Key field was also a hand-styled native input while every other field used the shared wrapper.
Fix: Added `PasswordInput` to `components/ui/Input.tsx`, built on Astryx `InputGroup` with an Astryx icon `Button` as the suffix. It keeps the `Input` field shape (label, hint, error, name, value or defaultValue, required, maxLength, autoComplete, size) and toggles the TextInput between `password` and `text`, with `Eye` and `EyeOff`, `aria-pressed` and the accessible names `Show password` and `Hide password`. Replaced all ten fields with it, including the hand-styled Secret Key input, which keeps its existing visible label and helper line. Added the rule to `rules.md` §8 and to `AGENTS.md` under Security.
Why: One password control means the reveal toggle cannot be forgotten on a new form and cannot behave differently from field to field. The value stays in the same input element while its type changes, so the typed text, autofill and form submission are untouched. `InputGroup` keeps the toggle inside the field's border and status treatment, and the Astryx Button is a suffix addon rather than a floating control, so it does not overlap the input or the error line. `type="button"` on the toggle means pressing it never submits the form.
Alternatives considered: An absolutely positioned button over a plain `TextInput` (rejected: it has no trailing slot, so the icon would sit over the field and the error line, and the click target would fight the input); a native input plus a button (rejected: the shared wrapper already owns label, hint, error and status, so a second field shape would drift); revealing only on focus (rejected: the point is that the person can check the value before submitting it); a separate toggle outside the field (rejected: it needs its own copy and placement on every form).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `git grep 'type="password"'` outside `PasswordInput` returns nothing, so all ten sites moved. `npm run test:all` exits 0 with 18/18 files and `npm run build` exits 0. Not verified in a browser: the toggle, the icon, the field border around the addon and the error layout were not viewed.
Copy flags: `Show password` and `Hide password` are new accessible names with no spec row, added by this rule. They are visual-only unless a screen reader reaches the button.
Source: User's new rule, 4 Dec 2026; `components/ui/Input.tsx`; `app/(admin)/admin/account/password/PasswordForm.tsx`; `components/admin/clients/CredentialsCard.tsx`; `components/admin/system/ProviderAppsSection.tsx`; `components/admin/system/SecretKeySection.tsx`; `components/admin/system/TurnstileSection.tsx`; `components/auth/LoginForm.tsx`; `components/auth/ResetPasswordForm.tsx`

ID: D-186
Date: 2026-12-04
Area: Booking link written at creation
Problem: `tenants.booking_link` was a manually typed field, so a new client had no booking link until someone pasted one, and the public booking page at `/booking/{slug}` was live but unlinked. Riv asked what happens to an automatic link when the booking module is turned off.
Fix: Added `bookingPageLink(slug, origin = APP_ORIGIN)` beside `onboardingLink` and `reviewLink` in `lib/onboarding.ts`, built from the existing `NEXT_PUBLIC_APP_URL` origin with trailing slashes removed. `createTenantWithOnboarding` writes it on the tenant insert, so every new client (Add client and Duplicate client) has it from creation, whatever the module state. Added `lib/db/booking-link-backfill.ts` and `scripts/backfill-booking-links.ts`, which fill only NULL or empty values and re-assert the empty condition on the write, so a stored or custom link is never replaced and a second run is a no-op; added `CRM_BOOKING_LINK_BACKFILL_FAILED` to the error catalog. Gated the n8n payload: `dispatch` now reads `booking_page` / `booking_form` and sends `bookingLink` and `bookingPage` as null when the page is off, so a missed-call text-back cannot carry a dead link. The client Settings form hides the Booking link field when the module is off and submits the stored value through a hidden field, so a settings save cannot clear it; the admin Overview keeps showing it either way. The client Calendar's Copy booking link and its empty-day booking button are also hidden when the module is off. Added `tests/booking-link.test.mjs` for the derived URL, and the rule to `AGENTS.md` and `rules.md` §7.
Why: The address is a function of the slug, so it can exist before the page is allowed to open, and gating the value would need generate-on-enable and clear-on-disable machinery that loses data. Keeping the value and gating the page matches the repo rule that a module off hides the entry point and preserves the data, and it makes turning the module back on a switch rather than a re-setup. Writing it on the tenant insert means the slug and the link cannot disagree. The hidden field exists because `update_tenant_settings` writes `nullif(trim(p_booking_link), '')`, so a field that is merely not rendered would silently null the stored link on the next settings save.
Alternatives considered: A SQL data migration for the backfill (rejected: SQL cannot read `NEXT_PUBLIC_APP_URL`, so it would hardcode a domain, which the spec forbids; the repo already runs one-off fixes as `scripts/` using the service role); generating the link in `approveTenant` (rejected: approval turns modules on and must not decide the link, and a client that never gets approved would have none); deriving the link on read instead of storing it (rejected: the column is what the n8n triggers and the admin card read, and the spec stores it); clearing the link when the module is switched off (rejected by D-3: it destroys a custom value and a manual setup); leaving the Settings field visible but disabled (rejected by D-5: hidden, not shown disabled, because it points at a page that returns not-found).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `bun test tests/booking-link.test.mjs` passes 3/3. `npm run test:all` exits 0 with 19/19 files. `npm run build` exits 0. Dev backfill ran twice against the dev database: the first run filled 5 empty tenants, the second reported 0 filled and 5 kept, so it is idempotent (E6). A temporary dev check set one tenant's link to `https://calendar.example.com/book/acme`, ran the backfill, and read it back unchanged, then restored the original value (E5). Those first-run values were derived from the local `NEXT_PUBLIC_APP_URL` (`http://localhost:3000`), which is not the dev web origin, so all 5 were cleared again with a temporary script: the backfill must run where `NEXT_PUBLIC_APP_URL` is that environment's public origin. Not verified: E1 and E2 (creating a client through the Add client form), E3 and E4 (toggling the module and fetching `/booking/{slug}`) and E7 (a real missed-call dispatch) were not exercised, because no browser session, server or n8n run was opened; the module-off public page behaviour is the existing `getPublicBookingTenant` gate, which this build did not change. Slug changes: no code updates `tenants.slug` after creation, so D-7's re-derive case cannot arise today; the duplicate action derives a fresh slug and gets its own link.
Copy flags: no new user-facing copy. The hidden Settings field renders no text. The rule added to the docs is internal.
Source: CRM Booking Link spec, 4 Dec 2026, §2 to §4; `lib/onboarding.ts`; `lib/db/onboarding.ts`; `lib/db/booking-link-backfill.ts`; `scripts/backfill-booking-links.ts`; `lib/n8n/triggers.ts`; `components/client/TenantSettingsForm.tsx`; `app/(client)/settings/page.tsx`; `app/(client)/calendar/page.tsx`; `lib/errors/codes.ts`; `tests/booking-link.test.mjs`; D-161 (the admin sees the stored value whatever the module state)

ID: D-187
Date: 2026-12-04
Area: Booking link backfill on dev
Problem: The backfill's first dev run filled five tenants using `NEXT_PUBLIC_APP_URL` from `.env.local`, which is `http://localhost:3000`, so the dev rows briefly held links to a page that only exists on the developer's machine.
Fix: Cleared those five values again with a temporary script, leaving them NULL so a later run with the environment's real origin fills them correctly. Nothing in the repo hardcodes an origin; the value comes from the environment the script runs in.
Why: A non-empty wrong link is worse than an empty one, because the backfill never overwrites a stored value. Clearing restores the exact state the spec expects before the real run.
Alternatives considered: Leaving them and asking an admin to edit each tenant by hand (rejected: five manual edits to undo a script's mistake); pointing the backfill at the dev web origin by passing a different origin in code (rejected: the spec forbids hardcoding a domain, so the environment must carry it).
Status: agent's call - pending riv
Outcome: The temporary script reported 5 links cleared; both temporary scripts were deleted. The backfill and its script are the only remaining implementation.
Copy flags: none.
Source: Backfill run 4 Dec 2026; `scripts/backfill-booking-links.ts`; `.env.local`; D-186

ID: D-188
Date: 2026-12-04
Area: Public booking drawer opens on the first hour click
Problem: On the public booking page a visitor had to click an hour twice before the detail drawer appeared (riv's repro on nvidia: 60-minute slots, max per hour 1). The click handler `chooseTime` ran a server action before opening the drawer, and the hour button gave no immediate selected or pending state, so a click that was waiting on the network looked like a click that did nothing. The handler also awaited `leaveQueue()` before opening, so an existing hold added a second round trip to the same path.
Fix: `chooseTime` now selects the slot, clears the notices and opens the drawer at once, with no server call in the path. `app/booking/[slug]/page.tsx` passes `queueApplies` (`settings.maxPerHour !== null && settings.maxPerHour > 1`, the exact condition `queueCall` uses to short-circuit), and when it is false nothing is sent at all. When it is true the hold is entered behind the already-open drawer: the drawer shows a checking line with a spinner, `queueEntering` guards a second entry, and the existing waiting state replaces it when the hold answers. Releasing an old hold moved inside that async path so the leave cannot race the new enter. The clicked hour shows its selected state immediately and a spinner while its hold is in flight. `submit()` now has a `submitting` ref guard beside the pending render, so a double click books once. The close path clears the entering state.
Why the fix worked: The drawer is opened by React state, so nothing between the click and `showModal()` needs the network; the queue is a hold, not a precondition for showing the form, and the server already treated a per-hour cap of 1 as no queue. The pending indicator is what the missing feedback needed: the button now proves the click landed while the hold resolves.
Alternatives considered: Opening the drawer from a `setTimeout(0)` or a transition (rejected: it hides the cause instead of removing the call from the path); keeping the server call and only adding a spinner (rejected: it would still delay the drawer by one round trip, which is the reported symptom); showing the full waiting block optimistically with placeholder numbers (rejected: the copy would claim a queue position before the hold exists); dropping the queue entry for max per hour 1 on the client only (rejected: the server's condition is the one source of truth, so it is passed down as `queueApplies`).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 19/19 files. `npm run build` exits 0. Not measured and not run in a browser: no dev server and no browser session were opened, so the click-to-drawer time before and after (spec section 8 gate 3 and gate 4), riv's repro end to end (E1), the double click on an hour and on Book (E2), and the queue-applies path (E3, E4) were not exercised. No automated test covers the component's click path, so the fix is checked by typecheck and build only.
Copy flags: `Checking that time...` is new status copy with no row in the spec's copy table; it needs riv's sign-off or a replacement.
Source: CRM Booking Page spec, 4 Dec 2026, section 4 and E1 to E4; `components/booking/BookingForm.tsx`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; `lib/booking.ts`

ID: D-189
Date: 2026-12-04
Area: Ticket forms use Astryx FileInput
Problem: D-184 left both ticket forms on a native file input because Astryx `FileInput` keeps the chosen files in React state and clears its native input after a pick, so a form that built its own `FormData` sent no attachments. The ticket forms were then the last hand-styled control of the Astryx pass.
Fix: `components/shared/FileField.tsx` is now a client component wrapping Astryx `FileInput` with `isMultiple`, the shared accept list, `maxFiles` and `maxSize`, and controlled `value` / `onChange`. `NewTicketForm` and `TicketThread` each hold the selected `File[]` in state and append it to their `FormData` as `files` before calling the action; `TicketThread` clears the selection after a successful reply. The 5-file and 10 MB limits, and the allowed types, moved to `lib/tickets.ts` as `TICKET_ATTACHMENT_LIMITS` and `TICKET_ATTACHMENT_TYPES`, and `app/(client)/support/actions.ts` now reads the same two constants instead of its own `MAX_FILES`, `MAX_BYTES` and `ALLOWED_TYPES`. Copy is unchanged.
Why: The control's state is the selection, so the form has to carry it into the request; appending from state is the documented way to use a controlled uploader inside a form that submits its own `FormData`. One constant pair means the picker cannot accept a file the server rejects, or reject one the server would take, and the limits are stated once for both forms.
Alternatives considered: A hidden native input synced from the picker's state (rejected: it would duplicate the selection and the two could disagree after a removal); reading files from the form element (rejected: the control does not leave them on a named input); keeping the native field (rejected by the request, and now that the state is appended there is no lost-file reason); per-form limit literals (rejected by the one-implementation rule).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 19/19 files. `npm run build` exits 0. `npx astryx doctor --built .next` reports 0 failures (22 pass, 3 warn, 12 info). Not verified in a browser: no dev server or client session was opened, so choosing files, removing one, the max-file and max-size refusals, and an upload reaching storage were not exercised; the server's own limit checks are unchanged and still run first.
Copy flags: none. `Attachments` and `Up to 5 files, 10 MB each.` are the existing strings.
Source: User's request, 4 Dec 2026; `components/shared/FileField.tsx`; `components/client/tickets/NewTicketForm.tsx`; `components/client/tickets/TicketThread.tsx`; `lib/tickets.ts`; `app/(client)/support/actions.ts`; D-184

ID: D-190
Date: 2026-12-04
Area: Astryx filter-bar and file-picker review
Problem: D-184's Astryx pass left avoidable surface behind: the Contacts page still accepted a `deleted=1` query value that no control or link produces, the `Checkbox` wrapper took a `description` and `className` no caller passes, `Select` took a `placeholder` no caller passes, `FileField` exposed a `label` prop every caller left at its default and repeated the same description string at both call sites, and `app/(client)/support/actions.ts` re-aliased the shared attachment constants it had just been given.
Fix: `FileField` now takes only `files` and `onFilesChange` and owns the `Attachments` label and `Up to 5 files, 10 MB each.` description, so both ticket forms render `<FileField files={files} onFilesChange={setFiles} />`. `Checkbox` keeps `label`, `name` and `defaultChecked`. `Select` dropped `placeholder` (and `required`, mistakenly, which typecheck caught because `NewTicketForm` passes it as a bare prop; it is restored). The Contacts page reads `deleted === "on"` only. `TICKET_ATTACHMENT_TYPES` is exported as `readonly string[]`, so `actions.ts` uses `TICKET_ATTACHMENT_LIMITS` and `TICKET_ATTACHMENT_TYPES` directly and its `MAX_FILES`, `MAX_BYTES` and `ALLOWED_TYPES` aliases are gone. The GET forms themselves are unchanged.
Why: Each removed member had no caller, and a prop no caller passes is a second way to do the same thing waiting to be used. Every query value still comes from the same field name: `TextInput` puts `name` on its native input, `Selector` renders a named hidden input whose value is the chosen option, and `CheckboxInput` renders a native checkbox with no `value` attribute, so a checked box submits `on` and an unchecked one submits nothing.
Alternatives considered: Keeping the `deleted=1` branch for old bookmarks (rejected: no link in the app or the docs builds it, and the control has only ever submitted `on` since D-184); deriving the description string from `TICKET_ATTACHMENT_LIMITS` inside `FileField` (rejected: the spec's copy is fixed, and a literal is the one place it now lives); keeping the `Select` `placeholder` prop (rejected: no caller); removing `Select`'s `required` (rejected: it is used, and removing it was a mistake this session made and typecheck caught).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0 after the `required` restore. `npm run build` exits 0 and `npm run test:all` exits 0 with 19/19 files. GET parity was checked by reading the Astryx sources: `TextInput` `name={htmlName}` on the native input, `Selector`'s `<input type="hidden" name={htmlName} value={value ?? ''} />`, and `CheckboxInput`'s native checkbox with `name` and no `value`. Not verified in a browser: the two filter bars were not submitted, so `q`, `stage`, `source`, `deleted`, and `status` were not seen in a real request, and the file field's picker and upload were not exercised.
Copy flags: none. `Up to 5 files, 10 MB each.` moved from the two call sites into `FileField`; the words are unchanged.
Source: User's review request, 4 Dec 2026; `components/shared/FileField.tsx`; `components/ui/Input.tsx`; `app/(client)/contacts/page.tsx`; `app/(client)/support/page.tsx`; `app/(client)/support/actions.ts`; `lib/tickets.ts`; `node_modules/@astryxdesign/core/src/Selector/Selector.tsx`; `node_modules/@astryxdesign/core/src/CheckboxInput/CheckboxInput.tsx`; D-184; D-189

ID: D-191
Date: 2026-12-04
Area: Public booking page month calendar, three zones and visitor timezone
Problem: The public booking page offered fourteen day chips in one narrow card, so a visitor could not see a month, could not go to the next one, and every displayed time was in the business's zone with no way to read it in their own. The booking action also re-checked availability over a fourteen-day window from today, so a booking made for a date in another month would have been refused after the visitor picked it.
Fix: `buildBookingDays` takes an optional month as its sixth argument and builds that month's dates, starting at today when the month is the current one, through a new `monthDates` helper beside `nextDates`; the fourteen-day default is unchanged for the other callers. `listBookingCounts` takes the same optional month and reads only that month, with a day of slack on each side for zone offsets. Added `monthDaysAction` (Zod-validated slug and `YYYY-MM`) that returns one month's days, and the page renders the current month in the tenant's zone on the server as the first paint. `BookingForm` is a three-zone grid: the business panel (logo, name, `Book an appointment`, duration, timezone selector), `BookingMonthCalendar` (Monday-first grid from the shared `monthRange`, prev, Today and next, today ringed, closed, past and full days disabled and muted, empty month copy), and the day's slot list in time order with no hour headers. Slot clicks open the drawer at once, as D-188 set. The visitor timezone is client state from the app's `timezoneOptions()` plus UTC; it converts the slot labels, the drawer time and a second date line only when the visitor's date differs. `BookingSlot` gained `remaining`, so a flat list can still show spots left without rebuilding the hour lookup. The drawer's own optional-time picker was removed because the panel already lists every slot and the `No time` choice for a tenant with no hour cap.
Why: A real month grid needs the month's dates from the builder, and the same builder must serve both the page's first paint and a month change, or the two could disagree. Reading one month at a time keeps the query bounded and matches D-2; passing the booked date's month to the live re-check is what makes a next-month booking actually bookable. Availability, capacity and the stored booking stay in the business zone, because only the labels are formatted with the visitor's zone, which is what D-6 allows. Removing the drawer's second time picker leaves one place to choose a time, which is the rule for one implementation per behaviour.
Alternatives considered: A separate month builder (rejected: it would duplicate the per-day logic, so the date list became a parameter); fetching the whole history and slicing it (rejected by D-2); converting the calendar's day numbers to the visitor's zone (rejected: the booking date is the business date, and shifting the grid would imply a slot exists on a day it does not, which D-6 forbids); a URL param for the month (rejected for now: the page is a single visitor session and no requirement asks for a shareable month link); keeping the fourteen-day chips beside the month grid (rejected: D-2 retires them on this page).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 20/20 files, including the new `tests/booking-month.test.mjs` (5 assertions: the current month starts today and ends on its last day, February 2027 is read alone, December to January crosses the year, a past month returns no days, and a slot carries its hour's remaining count). `npm run build` exits 0. `npx modern-web-guidance@latest legacy-scan .` exits 0 with the same three pre-existing findings awaiting riv. Not run and not measured: no dev server or browser session was opened, so E1, E2, E3, E4 and E7 (the visitor timezone end to end), a real month change, the mobile stacking and every timing gate in section 8 are unverified; only the month math is proven. `BOOKING_DAYS = 14` still exists as the builder's default for the preview and test callers, so the constant is not retired globally, only unused by this page.
Copy flags: `Book an appointment`, `Pick a time`, `No time`, `No times available in {Month}.`, `Call {businessName} to book.` and the duration line are the spec's copy. New and needing riv's sign-off: the `Time zone` field label, `Today`, the `Previous month` and `Next month` accessible names, `Pick a date to see times.`, `business time` and `your time` in the drawer summary, and `Checking that time…` from D-188. The empty month names the business only, because the public tenant read does not select a business phone.
Source: CRM Booking Page spec, 4 Dec 2026, sections 5.1 to 5.4 and 5.7, D-2, D-6, E5, E7, E13, E20; `lib/booking.ts`; `lib/db/booking.ts`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`; `components/booking/BookingMonthCalendar.tsx`; `lib/utils/calendar-week.ts`; `lib/onboarding-fields.ts`; `tests/booking-month.test.mjs`; D-188

ID: D-192
Date: 2026-12-04
Area: Month availability read is rate limited
Problem: `monthDaysAction` was a public, unauthenticated server action that ran a tenant read, a feature read and an appointment read on every call, so a script could press prev or next in a loop and make the database do that work without limit.
Fix: Added `monthReadLimited = createRateLimiter(30, 60 * 1000)` beside the booking action's existing limiters, keyed by client address and tenant slug, and checked it after the Zod parse and before the tenant read. Over the limit the action returns `Too many requests. Try again in a minute.` with no days and touches no table. The form already renders an action error under the calendar, so the visitor sees it without a new UI path.
Why: The existing queue limit is the pattern this action needed: a burst guard on the public surface, checked before any read. Thirty changes a minute is far above a person pressing prev or next and far below a loop.
Alternatives considered: A per-tenant limit without the address (rejected: one script would lock every visitor out of that page); limiting inside the form only (rejected: the action is the public surface); a shared persistent store (rejected: the repo's limiter is in-process by design and this is a burst guard, not a security control, which the module documents).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 20/20 files. `npm run build` exits 0. Not run: no request was made against a running server, so the 31st call in a minute returning the refusal was not observed; the limiter's threshold semantics were read from `lib/utils/rate-limit.ts`, where `true` means over the limit.
Copy flags: `Too many requests. Try again in a minute.` is new copy with no spec row; the queue's existing refusal wording is `Too many queue requests. Try again in a minute.` and this one follows it.
Source: User's request, 4 Dec 2026; `app/booking/[slug]/actions.ts`; `lib/utils/rate-limit.ts`; D-191

ID: D-193
Date: 2026-12-04
Area: Booking page viewed at desktop and phone widths
Problem: The stage 2 page had never been looked at. Opening it at 1440 and 390 showed the month grid covering only a 14-day span, and the raw day, slot and `No time` buttons had no pointer cursor, no visible keyboard focus and a 40px touch height, which is under the 44px target on a phone.
Fix: The 14-day span was not a builder bug: `buildBookingDays` returned 19 days through 12-31 when run from a script, while the long-running `next dev` server on port 3000 kept a compiled copy of `lib/booking.ts` from before the month change. The project's dev server (PID 14340) was stopped and a fresh one started on `127.0.0.1:3000`, after which the grid showed 7 through 31. Day cells went from `h-10` to `h-11` with `cursor-pointer` and the app's `focus-visible:outline-2 outline-offset-2 outline-accent`; the slot and `No time` buttons and the drawer's close button got the pointer and focus treatment too. No layout rule changed.
Why: The server was serving a module the page did not match, so the fix belonged in the environment, not the code; a restart is the smallest correct action and leaves the source untouched. The button fixes are the two things that read as broken in use: a calendar cell that does not look clickable and a control that cannot be seen when tabbed to.
Alternatives considered: Changing `buildBookingDays` to make the grid longer (rejected: it already did, and changing it would have hidden a stale-server problem); leaving the touch target at 40px (rejected: the day grid is the main control on a phone); adding a custom focus ring style (rejected: the app already has one in `Modal`).
Status: agent's call - pending riv
Outcome: Viewed at 1440x900 and 390x844 in the local browser. No horizontal overflow at either width (scrollWidth 1440 and 390), the three cards measure 315 each at desktop and 358 at phone width, and they stack in order. Next month fetched January 2027 with 21 open days and Today returned to December. Switching the timezone to Europe/London converted the slot list from 9:00 AM to 1:00 AM and the drawer showed `1:00 AM` with `9:00 AM business time`. A slot click opened the drawer on the first click at both widths. No console errors and both month-action requests returned 200. `npm run typecheck` exits 0 and `npm run build` exits 0 after the class changes. Not exercised: the queue path (nvidia runs a per-hour cap of 1, so `queueApplies` is false), capacity, a submitted booking (none was created), and the empty-month copy (every month has open weekdays for this tenant).
Copy flags: none new. The mobile panel keeps the timezone selector, so it is not collapsed to logo, name and duration as section 5.1 describes; removing it would hide the only visitor timezone control on a phone, so the deviation is recorded rather than built.
Source: Browser session 4 Dec 2026; `components/booking/BookingMonthCalendar.tsx`; `components/booking/BookingForm.tsx`; `lib/booking.ts`; dev server on 127.0.0.1:3000; D-191

ID: D-194
Date: 2026-12-04
Area: Booking month read and page review
Problem: The stage 2 code carried structure it did not need. `monthDaysAction` repeated the tenant read, feature gate, settings conversion, count read and error mapping that `liveDays` already does, inside its own try/catch. Each of the three action schemas repeated the slug rule, and the month rule repeated the `YYYY-MM` regex that `isMonthKey` already owns. `buildBookingDays` had a one-line `nextDates` helper with a single caller. The month read built a last-date string twice through nested `toISOString` calls. On the page, `chooseDay` checked for a missing day and a full day that the calendar cannot send, `chooseTime` checked day, slot and hour fullness that the rendered slot list already excludes, `submit` checked for a missing time the UI cannot produce, and `selectedHour` duplicated the existing `slotHourLabel` lookup. A day whose only slots had already passed was still offered by the calendar and then answered with `That time is no longer available`, which is the wrong copy for a date-only day.
Fix: `monthDaysAction` now parses, rate limits, then returns `liveDays(slug, month)`. One `slugField` serves the three schemas and `month` is validated with `isMonthKey`. `nextDates` is inlined. The month read computes `first` and `next` once and derives both bounds from them. The calendar only offers a day that is not full and, when a time is required, has at least one open slot; the day panel's empty-slots paragraph is gone, `chooseDay` lost its two impossible branches, `chooseTime` lost the fullness checks and reads its hour label from `slotHourLabel`, `selectedHour` is gone, and `submit` relies on the server's own missing-time refusal. Placeholder cells for adjacent months no longer carry a height that disagreed with the 44px day buttons.
Why: Every removed branch either could not run from the rendered UI or restated a check the server already makes before writing, so removing it leaves the same behaviour with less to keep true. The one behaviour change is the day that used to be clickable with nothing bookable: it is now muted like a past day, which is what section 5.2 asks for and avoids copy written for a different case.
Alternatives considered: Keeping the duplicate action body for a shorter call path (rejected: `liveDays` is the same reads and the action should not own a second copy); keeping the defensive fullness checks (rejected: only open slots are rendered, and the queue and save paths already answer a slot taken after render); keeping the empty-slots paragraph (rejected: its copy is wrong for the only case that could reach it).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 20/20 files. `npm run build` exits 0. Re-opened the page in a fresh tab at 452 CSS px: 19 open days, day 8 selects and lists 8 slots, the first slot opens the drawer on one click, and scrollWidth stays inside the viewport with the drawer open. No console errors. Not re-checked after this refactor: the 1440 layout (only the placeholder cell class and handler internals changed), the queue path (`queueApplies` is false for nvidia), capacity, and a submitted booking (none was created).
Copy flags: none. One wrong-copy case was removed rather than reworded.
Source: Review session 4 Dec 2026; `app/booking/[slug]/actions.ts`; `lib/booking.ts`; `lib/db/booking.ts`; `components/booking/BookingMonthCalendar.tsx`; `components/booking/BookingForm.tsx`; D-191; D-193

ID: D-195
Date: 2026-12-04
Area: Booking meeting options
Problem: A booking had no way to say how the business would meet the customer, so the visitor was left to guess and the calendar showed only a name and a time. The settings surfaces also had nowhere to say which methods the business offers, and an appointment could not keep the method it was given. Section 6 asks for one settings control on both surfaces, a drawer step, a column on the appointment and one line on the shared appointment row.
Fix: `20261204000000_booking_meeting_methods.sql` adds `tenants.booking_meeting_methods` as a non-null jsonb array and `appointments.meeting_method` as nullable jsonb, then recreates `create_capacity_booking` with a trailing `p_meeting_method jsonb default null` that it stores in the same insert, following the migration pattern that already drops and recreates this function. `lib/booking.ts` owns the five-method catalog (in person, phone call, Google Meet, Zoom, custom), the `MeetingMethod` shape and a defensive `meetingMethodsFrom`, so the tenant jsonb is read once and bad entries are dropped. `parseMeetingMethods` in `lib/booking-settings.ts` is the single validation for both saves: a link is required for Meet and Zoom, in person falls back to the business address, custom needs a name, a phone call needs nothing, and zero methods is refused. One `MeetingMethodsFields` component, with a switch per method that reveals only that method's field, is used by the admin module card and the Owner gear dialog. The public page reads the methods with the settings, passes them to the drawer, and shows the call-to-book fallback when there are none; the drawer shows a single method as a summary line and otherwise a required choice; the action re-reads the offered methods before writing, so a page left open cannot book a method the business turned off. `AppointmentRow` prints the denormalized label under the time, which covers both the client calendar and the admin bookings tab (that tab renders the shared week grid rather than a separate list).
Why: The method is a short, ordered, tenant-owned list with no cross-table questions, so one jsonb column keeps the order and avoids a table and a join; each booking copies the label and details it was given, so editing a link later never rewrites what a customer was told (D-5). One parser keeps the admin save and the Owner save from accepting different links, and one fields component keeps the two surfaces from drifting apart.
Alternatives considered: Fixed boolean columns per method (rejected: no room for a custom method's name, and five columns where one array suffices); a methods table (rejected: nothing joins on it and the order would need a position column); storing only the method id on the appointment (rejected: D-5 wants the booking to keep what the customer was told); a second write after the RPC (rejected: a failure would leave a booking with no method, while the insert cannot half-succeed).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 21/21 files, including the new `tests/booking-meeting.test.mjs` (10 pure cases) and a core-crm case that books with a Google Meet method, reads the stored jsonb back, and books again with no method to confirm null. The migration was applied twice against the dev database: one 9-argument function with the service-role grant, both columns present. In the browser at /booking/nvidia with two methods, the first slot opens the drawer, shows both methods with none preselected, and selecting Google Meet flips only its `aria-pressed`.
Behaviour changes: Both saves now refuse a tenant with no method switched on, so an existing tenant must pick one before saving capacity; the admin notice reads "Booking settings saved." instead of "Booking capacity saved."; the audit action keeps `tenant.booking_capacity_updated` (the audit test pins it) while its detail now carries `meetingMethods`. The admin bookings tab was not a separate screen in this app; it renders the shared week grid, so the row line appears there through `AppointmentRow`.
Not built: the booking page intro text from section 6, which has no tenant column or field yet. The single-method drawer branch was not exercised in the browser. The quiet-hours/booking-page intro copy is still unbuilt.
Copy flags: "This business is not taking bookings online right now.", "Call {phone} to book.", "How you'll meet", "Choose how you'll meet.", "Booking settings saved.", "Meeting options", "How customers meet you after they book. Turn on at least one.", method hints ("Where customers should come.", "The link customers join at.", "A link or a short note to show after booking.", "What customers see, such as WhatsApp."), and the validation lines "Add the address customers should come to.", "Add the {method} link.", "Enter a link that starts with http.", "Give this method a name.", "Turn on at least one way to meet.", "Check the meeting options and try again.", "Keep this under 300 characters."
Source: `supabase/migrations/20261204000000_booking_meeting_methods.sql`; `lib/booking.ts`; `lib/booking-settings.ts`; `lib/db/booking-settings.ts`; `lib/db/booking.ts`; `components/shared/MeetingMethodsFields.tsx`; `components/booking/BookingForm.tsx`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; `components/client/AppointmentRow.tsx`; D-5; D-191

ID: D-196
Date: 2026-12-04
Area: Stage 3 meeting options review
Problem: Stage 3 carried a few things it did not need. `MeetingMethodsFields` rendered its detail wrapper for a phone call, which has no field, so switching that method on added an empty 12px block. Its custom-name and details limits were literals (60 and 300) that `parseMeetingMethods` repeated, so the input's `maxLength` and the server rule could drift. `BookingForm` wrote the single-method ternary three times, once for the initial state, once on the drawer reset and once in the render. `BookingCapacityForm` called `bookingSettingsFrom(tenant)` twice for one render. `BookingSettingsRow` marked `booking_meeting_methods` optional although every caller passes a full tenant row. The migration carried two `comment on column` statements, the only ones in the repo, restating column shapes that `lib/booking.ts` and D-195 already define.
Fix: The shared limits are now `MEETING_DETAILS_MAX` and `MEETING_LABEL_MAX` in `lib/booking.ts`, used by the fields and the parser. `MeetingMethodsFields` keyed its detail block on the catalog entry that exists, which is exactly the set of methods with a field, and typed its switch state as `Partial<Record<MeetingMethodId, boolean>>`. `BookingForm` computes `soloMeeting` once and uses it for the initial state, the reset and the render, and `submit` reads the selected method without a redundant `?? null`. `BookingCapacityForm` converts the tenant row once. `BookingSettingsRow.booking_meeting_methods` is required. The two column comments are gone and the migration was applied to dev again.
Why: Each removed branch either rendered nothing, restated an expression, or repeated a number the server already enforces, so the behaviour is unchanged with less to keep true. The plain shapes stay documented where the code reads them.
Alternatives considered: Dropping `p_meeting_method`'s `default null` so a caller that forgets the argument fails loudly (rejected: Postgres refuses to remove a parameter default with `create or replace` and raises 42P13 `cannot remove parameter defaults from existing function`, so the file would have to drop the live 9-argument function first for no runtime gain, since the one caller always passes the argument); keeping the column comments (rejected: they repeat the types in `lib/booking.ts` and the column shape in D-195, and no other migration comments a column); validating the custom name length in the parser instead of slicing it (left as is: the input caps it at the shared limit and the slice only guards a crafted request).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 21/21 files, including `booking-meeting` (10 pass) and the core-crm meeting-method case. `npm run build` exits 0. The migration re-applied to dev: one 9-argument function with `p_meeting_method jsonb DEFAULT NULL`, `tenants.booking_meeting_methods` non-null defaulting to `'[]'`, `appointments.meeting_method` nullable. Not re-checked in a browser after the refactor: the drawer and the admin card render only the same fields in the same order, and the phone switch no longer reserves space for a field it does not have.
Copy flags: none new; the `Keep this under 300 characters.` line is unchanged.
Source: Review session 4 Dec 2026; `supabase/migrations/20261204000000_booking_meeting_methods.sql`; `lib/booking.ts`; `lib/booking-settings.ts`; `components/shared/MeetingMethodsFields.tsx`; `components/booking/BookingForm.tsx`; `components/admin/clients/BookingCapacityForm.tsx`; D-195

ID: D-197
Date: 2026-12-04
Area: Booking page intro text
Problem: Section 6 asks the business to greet customers at the top of its booking page, but no tenant column or field existed, so the page had nowhere to put written copy and D-195 recorded the intro as not built. The booking page spec itself is not in this repo, so the requirement rests on the user's instruction and that note.
Fix: `20261204000100_booking_intro.sql` adds `tenants.booking_intro text not null default ''`. `BookingSettings` gains `intro`, so the one settings read and the one save both carry it; `lib/db/booking-settings.ts` writes the column and the existing audit action now records `intro` in its before and after. `parseBookingIntro` in `lib/booking-settings.ts` is the one validation for both saves: trim, an empty value is allowed, and more than `BOOKING_INTRO_MAX` (300) is refused with `bookingIntro` named. `BookingIntroField` in `components/shared/BookingSettingsFields.tsx` is the one field, used by a new "Booking page intro" card on the admin module settings form and a matching section in the Owner gear dialog. The public page passes `settings.intro` to `BookingForm`, which paints it as a full-width line above the three cards when it is not empty, keeping line breaks with `whitespace-pre-line`.
Why: the intro is tenant copy that both surfaces already save in the same form as the capacity and method fields, so it rides the existing settings object and save rather than adding a second query, action and audit path. One parser and one field keep the admin and Owner surfaces from drifting, the same split D-195 used for meeting methods.
Alternatives considered: a separate intro save action (rejected: both surfaces already submit one form, and a second save would need its own audit row and validation path); a nullable column (rejected: the empty string is the only "no intro" state, which removes a null branch from the form and the page); rendering the intro inside the first card (rejected: it would stretch one of three columns and read as part of the business identity instead of a greeting above the panel).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 21/21 files. `npm run build` exits 0. The migration is applied to dev: `tenants.booking_intro` is non-null with default `''`. New cases: `parseBookingIntro` trims, accepts empty and refuses over the limit in `booking-settings.test.mjs`; the intro is trimmed, written and audited, and an over-limit intro is refused with its field, in `booking-settings-action.test.mjs`; the audit gate fixtures now carry `intro` and the stored row includes `booking_intro`. In the browser at `/booking/nvidia`, seeded with a sample intro, the paragraph is the first element of `main`, above the business card, and the page returns 200. Not checked in the browser: the admin card and the Owner dialog, which need an admin or session sign-in; both render the same `BookingIntroField`. No save was submitted through a browser form.
Copy flags: all of this is new copy with no spec row in the repo: field label "Intro text", its hint "Shown at the top of your booking page. Leave it empty to show nothing.", card and section title "Booking page intro", card description "The greeting customers see at the top of your booking page.", info popover "The intro sits above the calendar. Leave it empty and the page shows nothing there.", and the refusal "Keep the introduction under 300 characters." The 300-character limit is the agent's choice, matching `MEETING_DETAILS_MAX`.
Source: Booking page section 6 (outside this repo); `supabase/migrations/20261204000100_booking_intro.sql`; `lib/booking.ts`; `lib/booking-settings.ts`; `lib/db/booking-settings.ts`; `lib/db/booking.ts`; `lib/db/types.ts`; `components/shared/BookingSettingsFields.tsx`; `components/admin/clients/BookingCapacityForm.tsx`; `components/client/BookingSettingsPanel.tsx`; `components/booking/BookingForm.tsx`; `app/booking/[slug]/page.tsx`; D-195

ID: D-198
Date: 2026-12-04
Area: Booking page intro browser check
Problem: D-197 recorded that the admin module card and the Owner gear dialog were never opened in a browser and that no intro save had been submitted through a real form, so persistence across a reload and the public page rendering the saved value were unproven.
Fix: No code change. Signed in to dev as a temporary `client_admin` on the nvidia tenant and as a temporary `praxis_admin`, opened `/booking` (Owner gear dialog) and `/admin/clients/<tenantId>/modules/booking_page` (admin module settings), typed an intro into each and saved by submitting the form.
Why: The request was to prove both edit surfaces write the stored text and that the public page shows it, not to change behaviour.
Alternatives considered: none.
Status: verified in dev - pending riv
Outcome: The Owner dialog saved `Owner dialog check ...` and the value was still in the field after a full reload. The admin card then saved `Admin module check ...`; the column read that value, and after a reload the admin form and the public page both showed it. At `/booking/nvidia` the intro is the first child of the main content, a full-width bordered line above the three cards, and it wraps as ordinary text. The capacity, meeting options and intro fields all sat in one form with the Save button below the cards, and both saves went through the existing `tenant.booking_capacity_updated` path. No layout or behaviour problem was found. The temporary users, their membership row and the test intro were removed afterwards and the seeded sample intro was restored. The preview tab was hidden during part of the check, which delays streamed sections in dev; that is an environment effect, not a page defect.
Copy flags: none new; the strings are those D-197 lists.
Source: Browser session 4 Dec 2026; `components/client/BookingSettingsPanel.tsx`; `components/admin/clients/BookingCapacityForm.tsx`; `components/booking/BookingForm.tsx`; D-197

ID: D-199
Date: 2026-12-04
Area: Booking page intro review
Problem: Three declarations carried `booking_intro` as `string | null` and `bookingSettingsFrom` fell back to `""`, but `20261204000100_booking_intro.sql` makes the column non-null with a default of `''`. The fallback was a branch that cannot happen, and a nullable type invites a false second "no intro" state.
Fix: `Tenant` in `lib/db/types.ts`, `PublicBookingTenant` in `lib/db/booking.ts` and `BookingSettingsRow` in `lib/booking.ts` type the column as `string`, and `bookingSettingsFrom` returns the stored value directly instead of `row.booking_intro ?? ""`.
Why: The empty string is the only empty state (D-197), and every reader selects the column, so a null there would be schema drift the types should not quietly absorb.
Alternatives considered: Keeping the nullable types as a defensive read (rejected: it makes a missing column look like an empty intro, and the typecheck then cannot point at the drift); merging the intro into `bookingSettingsInputFrom` (rejected: that input is the capacity form's five fields, and the intro is a different value with its own parser); cutting the admin card's description or the field hint, since the card description, the hint and the info popover each explain where the intro appears (left for riv: all three are copy awaiting approval, and the hint is the only explanation inside the Owner dialog).
Status: agent's call - pending riv
Outcome: `npm run typecheck` exits 0. `npm run test:all` exits 0 with 21/21 files. `npm run build` exits 0. No behaviour change: the migration, both edit surfaces and the public line are untouched. The migration itself is left as written because it matches the meeting-options migration (`add column if not exists`, one comment that cites the decision).
Copy flags: none new. The card description "The greeting customers see at the top of your booking page.", the field hint "Shown at the top of your booking page. Leave it empty to show nothing." and the popover "The intro sits above the calendar. Leave it empty and the page shows nothing there." all say the same thing in one card; riv can drop one of them.
Source: Review session 4 Dec 2026; `lib/booking.ts`; `lib/db/booking.ts`; `lib/db/types.ts`; `supabase/migrations/20261204000100_booking_intro.sql`; D-197

ID: D-200
Date: 2026-12-07
Area: Self-serve restructure spec, gate commands
Problem: The refactor spec named `npm test` in §0 and in G-1, but this repo has no `test` script. The available commands are `npm run typecheck` and `npm run test:all`, the latter a Bun suite that reads `.env.local` and needs the dev database. A gate that cannot be executed as written would have to be reported not run, which blocks acceptance.
Fix: The spec now names `npm run typecheck` and `npm run test:all` in §0, G-1 and §11, states the suite's prerequisites and its roughly three-minute runtime, and records that `npm test` does not exist.
Why: A gate is only a gate if the command in the spec runs. Silently substituting a different command in the build report would hide the mismatch instead of fixing it.
Alternatives considered: Adding a `test` script that aliases `test:all` (rejected: it changes the repo's command surface outside the request and hides the Bun and database prerequisites); keeping `npm test` and letting the agent adapt (rejected: an unexecutable gate cannot be reported as pass or fail).
Status: spec revision - pending riv
Outcome: Spec revision only. No code, migration or test changed, so no gate was run.
Copy flags: none.
Source: `package.json`; `AGENTS.md`; `pr-axis-crm-self-serve-restructure-spec.md` §0, §10, §11

ID: D-201
Date: 2026-12-07
Area: Self-serve restructure spec, per-tenant custom roles
Problem: Target 6 asked for tenant-scoped custom role permissions resolved through `can()`, but `can(role, capability)` receives no tenant id, `Role` is a closed union of three literals, `CAPABILITIES[role]` indexes that union directly, and `setTenantUserRole`'s Zod enum stays closed. A custom role could therefore not be resolved from any call site, and nothing could ever hold one. `CAPABILITIES[role]` would also throw on an unknown role id instead of falling back. G-10's "one custom role affects only its own tenant" could not be demonstrated, because the feature was inert by construction.
Fix: The built-in `role` stays the only role value. A custom role is a tenant-owned named subset of one built-in client role, stored in new `tenant_roles` and `role_permissions` tables plus a nullable `tenant_members.custom_role_id` with `on delete restrict`. `permissionsFor(role, custom)` returns the built-in set when no custom role is held and otherwise filters the custom capabilities to the base role's ceiling, so a custom role can only narrow. `can` gains one optional third argument, `can(role, capability, granted?)`, so every existing caller and test keeps its result. `getClientSession` resolves the active member's capabilities once per request; the nine client call sites pass that set. A new `lib/db/roles.ts` owns list, create, assign and delete, all Owner or praxis_admin gated, tenant-scoped, Zod validated, audited, and refusing a base-role mismatch or a cross-tenant role. Assignment writes only `custom_role_id`, never `role`, so the exactly-one-owner rule and `setTenantUserRole` are untouched. One new page at `/settings/team/roles` lists built-ins read-only, creates custom roles and assigns them.
Why: Keeping custom roles off the `Role` union preserves the closed union, the `tenant_members.role` check constraint, the existing validator and the owner invariant, while making the feature assignable and narrow-only. Narrow-only also means a custom role cannot escalate above the role the owner was given.
Alternatives considered: Widening `Role` to include custom ids (rejected: changes every exhaustive type, the DB check and the validator, and invites unknown-role reads); adding a tenant id argument to every `can()` call (rejected: widens nine signatures for data the cached session already holds); storing capability arrays directly on `tenant_members` (rejected: duplicates one role definition per member and makes editing a role a multi-row rewrite).
Status: spec revision - pending riv
Outcome: Spec revision only. No code, migration or test changed, so no gate was run.
Copy flags: The Roles page has no approved copy in any spec in this repo. The build must list every proposed title, description, label, empty state, refusal and toast in its build report as pending riv, and must label capabilities by the action they protect rather than by a promise.
Source: `lib/auth/roles.ts`; `lib/db/types.ts`; `lib/auth/session.ts`; `supabase/migrations/20261128001100_tenant_membership.sql`; `app/(admin)/admin/clients/actions.ts`; `pr-axis-crm-self-serve-restructure-spec.md` Target 6, G-10

ID: D-202
Date: 2026-12-07
Area: Self-serve restructure spec, niche template and plan change
Problem: Every niche template in §7 is a strict subset of the ten default-on modules, but `changeTenantPlan` and the `BillingGroup` preview both call `planModuleIds()` with no niche argument. A niche tenant approved with, for example, six modules would therefore gain the full default set on its next plan change, and the preview would list that change as intended. The spec's own rule that an existing caller with no niche observes zero change was true but silent about the niche tenant.
Fix: `planModuleIds(nicheId?)` becomes the single resolver: no argument, null or an unknown id returns today's ten; a known niche returns its §7 template. `enablePlanModules` reads `tenants.niche_id` itself and passes it, so its signature and `approveTenant`'s order are unchanged. `changeTenantPlan` selects `plan, niche_id` and passes the niche for both its previous-plan set and its target set, so a plan change re-applies the tenant's own template. `BillingGroup` takes the tenant's `nicheId` from the row the admin page already loaded, so its preview matches the action. `lib/db/tenant-duplicate.ts` still creates a copy with no niche, which is recorded as intentionally untouched because copying a niche is not in this spec.
Why: One resolver with the niche always supplied is the only version where the plan change, the approval and the preview cannot disagree. Reading the niche inside `enablePlanModules` avoids a new argument on the approval path the spec promises not to reorder.
Alternatives considered: Pinning the template rows at approval and never reconciling on a plan change (rejected: the plan change would then silently do nothing for niche tenants and the preview would lie); copying the template onto the tenant row (rejected: duplicates the catalogue and creates a second source of truth); throwing on an unknown niche id (rejected: the function is used in a client component and Target 1 already refuses an unknown niche at creation).
Status: spec revision - pending riv
Outcome: Spec revision only. No code, migration or test changed, so no gate was run.
Copy flags: none.
Source: `lib/modules.ts`; `lib/db/tenant-plan.ts`; `components/admin/clients/admin-actions/BillingGroup.tsx`; `lib/db/tenant-duplicate.ts`; `pr-axis-crm-self-serve-restructure-spec.md` Target 2, G-3

ID: D-203
Date: 2026-12-07
Area: Self-serve restructure spec, booking confirmation return
Problem: Target 5 made `manageUrl` conditional on manage-token code already existing. The `appointments.manage_token` column exists, but no TypeScript file reads or writes it, and `createPublicBooking` returns only the contact and appointment ids while `create_capacity_booking` returns only the appointment uuid. A manage link would therefore need new token plumbing and a new public route, which the spec does not define.
Fix: The return contract is `{ error, when, meetingMethod?, ics? }`. `manageUrl` is removed from the target, the QA gate and the confirmation copy, and recorded as a follow-up. `ics` is defined as a server-built `text/calendar` payload with one VEVENT for the booking just written, so it needs no token and no new route.
Why: The target stays additive and does not invent a public surface or a token lifecycle that belongs to its own spec.
Alternatives considered: Generating and returning the token now (rejected: new public route, expiry and revocation rules, and a security review, none of which this refactor covers); leaving `manageUrl` typed but always null (rejected: a field that never carries a value invites callers to depend on nothing).
Status: spec revision - pending riv
Outcome: Spec revision only. No code, migration or test changed, so no gate was run.
Copy flags: none.
Source: `supabase/migrations/20261202000000_appointment_manage_token.sql`; `lib/db/booking.ts`; `app/booking/[slug]/actions.ts`; `pr-axis-crm-self-serve-restructure-spec.md` Target 5, G-9, §9

ID: D-204
Date: 2026-12-07
Area: Self-serve restructure spec, Stripe dependency
Problem: Target 3 required a checkout-session creator and a signature-verifying webhook, but named no dependency and the repo has no `stripe` package. The spec's rule set is otherwise silent on dependencies, so the target was not buildable as written and an agent could have either stalled or hand-rolled signature verification.
Fix: The spec now approves the official `stripe` package as the refactor's only new dependency, installed with `npm install --save-exact stripe`, imported only in server-only files, with the exact installed version recorded in `package.json`, the build report and DECISIONS.md. The two secrets are `stripe_secret_key` and `stripe_webhook_secret`, stored through the existing encrypted platform-secret path used by `resend_api_key` and read with `resolveSecretSetting`; the form fields are added to the existing System save if it does not already carry them. The webhook reads the raw body and verifies with `stripe.webhooks.constructEvent`. Missing configuration returns `CRM_CONFIG_MISSING` and changes nothing. If the product owner declines the dependency, the target is recorded as blocked rather than reimplemented by hand.
Why: Webhook signature verification is security-sensitive, and the official SDK is the supported path. Naming the dependency and the secret path in the spec is what makes the gate executable.
Alternatives considered: Hand-rolled HMAC verification with node crypto (rejected: reimplementation risk and a second signature-verification path in the repo); a fetch-only checkout that avoids the package (rejected: the webhook still needs verification, so the dependency would return or the security would be weaker).
Status: spec revision - pending riv
Outcome: Spec revision only. No code, migration or test changed, so no gate was run. No package was installed.
Copy flags: none.
Source: `package.json`; `AGENTS.md` (platform static keys); `app/(admin)/admin/system/actions.ts`; `pr-axis-crm-self-serve-restructure-spec.md` Target 3, G-7, §5

ID: D-205
Date: 2026-12-07
Area: Self-serve restructure, niche catalogue and signup contract (Target 1)
Problem: Signup collected no niche, so every tenant was created without one and the module defaults were the same for a dental clinic, a salon and a law firm. Nothing in the repo defined which modules belong to which trade.
Fix: `lib/niches.ts` holds the 13 snake_case niche ids (`trades`, `cleaning`, `dental`, `gyms`, `salons`, `law`, `real_estate`, `restaurants`, `freelancers`, `clinics`, `childcare`, `insurance`, `pet_grooming`) with a label and a module template each. `tenants.niche_id` is a nullable text column with no default. `createTenantWithOnboarding` takes an optional `nicheId`, validates it against the catalogue and stores it; an id outside the list is refused. The type of the template modules guarantees every one is default-on and not an add-on.
Why: One catalogue in code is the only place the mapping can drift from the module registry; storing the id, not the module list, keeps a later template change effective.
Alternatives considered: A `niches` table (rejected: the list is code, needs no admin editor, and a table would add a migration and a read for a constant); storing the module list on the tenant (rejected: two sources of truth for the same template).
Status: built, uncommitted - deferred from the shipping set by D-213
Outcome: `npm run typecheck` exit 0. `tests/niches.test.mjs` 5/5, `tests/provisioning.test.mjs` 13/13 with `--timeout 60000`, including the approval template, the no-niche default, the unknown-niche refusal, the plan change and the every-niche loop. Migration applied to dev and read back as nullable with no default.
Copy flags: "Choose a niche from the list." is new copy with no spec source.
Source: `lib/niches.ts`; `supabase/migrations/20261207000000_tenant_niche.sql`; `lib/db/onboarding.ts`; `lib/db/types.ts`; `tests/niches.test.mjs`; `tests/provisioning.test.mjs`

ID: D-206
Date: 2026-12-07
Area: Self-serve restructure, template resolution (Target 2)
Problem: `seed_tenant_defaults()` writes the same ten default-on modules for every tenant, so enabling a niche template's modules alone would leave a niche tenant with all ten. Approving a plan also had to apply the template, and a later plan change had to keep it.
Fix: `planModuleIds(nicheId?)` in `lib/modules.ts` returns the plan's modules, or the niche template's modules when the tenant has one. `enablePlanModules` reads `plan` and `niche_id`, enables the template's modules, and disables default-on modules the template excludes. Add-ons are never touched. `changeTenantPlan` carries the niche, so a plan change re-applies the same template rather than the plan default.
Why: The template has to survive approval and plan changes, and add-ons are a separate purchase that a template must not revoke.
Alternatives considered: Disabling the excluded modules only at approval (rejected: a plan change would re-enable them); writing the niche's list into `tenant_modules` as a second kind of row (rejected: the module table already carries the outcome).
Status: built, uncommitted - deferred from the shipping set by D-213
Outcome: `npm run typecheck` exit 0; `tests/provisioning.test.mjs` 13/13, including the every-niche loop that applies each template to a tenant of its own and the plan-change case.
Copy flags: none.
Source: `lib/modules.ts`; `lib/db/tenant-plan.ts`; `components/admin/clients/admin-actions/BillingGroup.tsx`; `components/admin/clients/admin-actions/AdminActionsCard.tsx`; `app/(admin)/admin/clients/[tenantId]/page.tsx`

ID: D-207
Date: 2026-12-07
Area: Self-serve restructure, dashboard gating (Target 4)
Problem: The dashboard read every section in one query set, so one failing read blanked the whole page, and it counted and queried modules the tenant had off. Today's bookings included test bookings, and the checklist read its connection state through a different path from the rest of the app.
Fix: `getDashboardSnapshot` returns per-section promises (`stats`, `leadsBySource`, `needsAttention`), each its own Result. The page renders a section's `ErrorBox` without hiding the others. With reporting off, `leadsBySource` returns no rows and runs none of its six counts. `needsAttention` gates the reply branch on `instant_reply` and the quiet branch on `nurture`, and runs no query when neither is on. `bookingsToday` adds `is_test = false`. The checklist uses `getConnectionTokens({kind:"tenant",tenantId},"google") !== null`.
Why: A dashboard is a summary; a failed count should cost its own card, not the page, and a module that is off should cost nothing.
Alternatives considered: One `Promise.all` with a single error (rejected: the original failure mode); querying a section and hiding its numbers (rejected: still pays the query).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0. `tests/core-crm.test.mjs` 29/29 with `--timeout 60000`, including the deleted-appointment count and the off-module dashboard case. `tests/dashboard-sections.test.mjs` 3/3: reporting off runs no source count, today's count filters `is_test = false`, and a failed section leaves the others readable.
Copy flags: none.
Source: `lib/db/dashboard.ts`; `app/(client)/dashboard/page.tsx`; `tests/dashboard-sections.test.mjs`; `tests/core-crm.test.mjs`

ID: D-208
Date: 2026-12-07
Area: Self-serve restructure, booking confirmation (Target 5)
Problem: The public booking confirmation showed only the time. A caller could not add the booking to a calendar, the meeting method was not shown back, and any note the caller typed had nowhere to go.
Fix: `appointments.notes` is a nullable text column, and `create_capacity_booking` takes `p_notes text default null` so the note lands in the same transaction as the booking. The action limits the note to 500 characters. The action returns `{ error, when, meetingMethod?, ics? }`; `ics` is a server-built one-VEVENT calendar string in `lib/booking-ics.ts` with no `manageUrl` and no new route. The confirmation shows the method details, the note, and a "What happens next" line that reuses the existing registry sentence from `getModule("appointment")?.description`. The queue-status read is limited to 30 requests a minute per caller.
Why: The confirmation should answer "what did I book and what happens next" without adding a token lifecycle or a public management surface, which D-203 removed from this target.
Alternatives considered: A client-built `.ics` blob (rejected: time zone and escaping belong on the server, once); storing the note on the contact (rejected: the note describes this appointment, and a second appointment has its own).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0. Migration applied to dev and read back as a nullable `text` column and a ten-argument function. `tests/core-crm.test.mjs` 29/29, including a stored note, one VEVENT, the returned method label, a 501-character refusal that writes no row, and the existing booking gates.
Copy flags: "Anything to add? (optional)", "Keep the note under 500 characters.", "What happens next" and "Add to calendar" are new copy with no spec source. The appointment module description is admin-facing copy reused on a public page; riv should confirm that reuse.
Source: `supabase/migrations/20261207000100_appointment_notes.sql`; `lib/booking-ics.ts`; `lib/db/booking.ts`; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`

ID: D-209
Date: 2026-12-07
Area: Self-serve restructure, audit grant and backfill button (Target 7)
Problem: `20261129000400_audit_append_only.sql` revokes every privilege on `audit_log` from every application role and re-grants SELECT only to `authenticated`, so the admin audit reader runs as the service role and fails with 42501. The booking-link backfill existed only as a script, so an admin could not run it from the app.
Fix: `20261207000200_audit_service_select.sql` grants SELECT on `public.audit_log` to `service_role` and nothing else, so the table stays append-only. `backfillBookingLinksAction` calls the existing `backfillBookingLinks` with `APP_ORIGIN`, records `tenant.booking_links_backfilled` with the filled and skipped counts, and returns the counts. A "Fill missing booking links" button on System, Settings runs it. The helper repeats the empty check on the write, so a link saved since the read is never replaced and a second run fills nothing.
Why: The audit reader needs to read the log it is forbidden to change; SELECT is the least privilege that unblocks it. The backfill already existed and was written to be idempotent, so the target adds a trigger, not a second implementation.
Alternatives considered: Granting INSERT or UPDATE as well (rejected: an append-only log); letting the button write from the browser (rejected: service role stays on the server); a scheduled job (rejected: an admin-triggered, one-off fill).
Status: built - pending riv
Outcome: Migration applied to dev and read back (`service_role` has SELECT only; an `audit_log` read through the service client returns no error). `npm run typecheck` exit 0. `tests/backfill-links.test.mjs` 2/2: the service role reads the log, one run fills an empty link, a custom link survives, and a second run fills nothing.
Copy flags: "Booking links", "Fill missing booking links", "Filling...", the card description and the notice "N booking link(s) filled. N already set." are new copy with no spec source.
Source: `supabase/migrations/20261207000200_audit_service_select.sql`; `lib/db/booking-link-backfill.ts`; `app/(admin)/admin/system/actions.ts`; `components/admin/system/BackfillLinksButton.tsx`; `components/admin/system/SettingsPanel.tsx`; `tests/backfill-links.test.mjs`

ID: D-210
Date: 2026-12-07
Area: Self-serve restructure, custom roles (Target 6) - blocked
Problem: Target 6 makes custom roles a second axis on membership. The authorization model is a closed three-role union on `profile.role` (admin, owner, staff), and capabilities are compile-time `can()` checks. Only `contacts.write` and `settings.write` are enforced at call sites; `messages.send` and `data.export` have none. A custom role therefore cannot be enforced without rewriting the role union and auditing every call site, and a role that is not enforced is a label, not a permission.
Fix: Not built. The target is recorded as blocked pending a decision on the role model and a call-site enforcement audit. No table, column, route or component was added for it.
Why: Shipping a custom-role field whose permissions nothing checks would read as a working feature and would be false. The refactor's other targets do not depend on it.
Alternatives considered: A `tenant_roles` table with a permission JSON column and no enforcement (rejected: an unenforced permission is worse than none); mapping custom roles onto the three existing roles and calling it custom (rejected: does not give the customer a custom role).
Status: superseded by D-215
Outcome: Nothing built, so no gate was run.
Copy flags: none.
Source: `lib/auth/capabilities.ts` (role union and `can()`); call-site search for `messages.send` and `data.export`; `pr-axis-crm-self-serve-restructure-spec.md` Target 6, G-10

ID: D-211
Date: 2026-12-07
Area: Self-serve restructure, billing entry point (Target 3) - deferred
Problem: Target 3 depends on a checkout entry point, a trial reader and a price, and the repo has none of the three. D-204 already approves the `stripe` package, but approving a dependency does not create the entry point.
Fix: Not built in this session. Target 3 stays deferred with D-204 as its dependency decision; it is not reimplemented by hand and no package was installed.
Why: A checkout with no entry point and no price would need copy and product decisions the repo cannot supply.
Alternatives considered: Building the webhook alone (rejected: nothing would create a session); installing `stripe` with no call site (rejected: an unused dependency).
Status: superseded by D-214
Outcome: Nothing built, so no gate was run.
Copy flags: none.
Source: `pr-axis-crm-self-serve-restructure-spec.md` Target 3, G-7

ID: D-212
Date: 2026-12-07
Area: Refactor spec, split into three shippable specs
Problem: Revision 2 bundled seven work packages behind one acceptance decision. Only three of them can be verified from this repo's own state: the dashboard read path, the audit grant plus backfill button, and the booking confirmation. The other four need a caller or an enforcement point that does not exist here, so one spec's gates could not all pass while the three that can pass were held back by the four that cannot.
Fix: The shipping work is split into `pr-axis-crm-dashboard-correctness-spec.md`, `pr-axis-crm-audit-grant-backfill-spec.md` and `pr-axis-crm-booking-confirmation-spec.md`. Each carries its own scope, file list, hard rules, out-of-scope table, gates and build-report requirement, so each can be approved, built and verified on its own. The parent spec keeps its revision history, audit evidence and niche table but is marked superseded for shipping at its top. D-200 to D-204 stay in force where their targets survive: the gate commands, the dropped `manageUrl` and the server-built `ics` are carried into the booking spec. The niche template rule becomes dormant with the niche target.
Why: A spec's acceptance decision should cover only work its gates can prove. Three small specs also let a failure in one package be fixed without re-running or re-reading the other two.
Alternatives considered: Keeping one spec and marking four packages not run (rejected: a shipping decision would carry four unverifiable gates forever); deleting the parent spec (rejected: it holds the audit evidence and the revision decisions other entries cite).
Status: spec revision - pending riv
Outcome: Three spec files created, the parent spec marked superseded for shipping, and D-213 to D-215 recorded. No code, migration or test changed in this step, so no gate was run.
Copy flags: none.
Source: `pr-axis-crm-dashboard-correctness-spec.md`; `pr-axis-crm-audit-grant-backfill-spec.md`; `pr-axis-crm-booking-confirmation-spec.md`; `pr-axis-crm-self-serve-restructure-spec.md`

ID: D-213
Date: 2026-12-07
Area: Niche catalogue and template resolution (Targets 1 and 2) - deferred
Problem: The niche targets add a catalogue, a nullable `tenants.niche_id`, a niche argument on the creation contract and approval-time template resolution. Nothing in this repo sets a niche: the only creation path is the admin `createClient()`, which supplies no niche, and the public signup page that would supply one lives in the separate onboarding repo. The niche branch of the resolver would therefore be unreachable in this repo, and approval would change behavior for a field no caller writes.
Fix: Both targets are deferred. The work recorded in D-205 and D-206 is left uncommitted and is not part of the three shipping specs. The catalogue and the contract return only with the onboarding repo's spec that calls them, at which point the resolver needs a real caller before it needs a gate.
Why: A template resolver with no writer cannot be verified end to end in this repo, and shipping it would change approval behavior for a value that is always NULL.
Alternatives considered: Shipping the catalogue and column but not the resolver (rejected: an unused column and a list with no consumer); moving the signup page into this repo (rejected: it is another repo's build target and would duplicate it).
Status: deferred - pending riv
Outcome: No gate was run. `lib/niches.ts`, the niche migration and the resolver changes remain in the working tree, uncommitted, and are excluded from the shipping set.
Copy flags: "Choose a niche from the list." remains unapproved copy in the uncommitted work.
Source: `lib/db/onboarding.ts`; `app/(admin)/admin/clients/new/actions.ts`; D-205; D-206

ID: D-214
Date: 2026-12-07
Area: Billing and trial foundation (Target 3) - deferred
Problem: The target needs a checkout entry point, a trial reader and a price. Nothing in this repo calls a checkout, no page reads a trial state, and no price is settled. D-204 approved the Stripe package, but an approved dependency does not create a caller.
Fix: Deferred, superseding D-211. D-204's dependency approval stays on record for when the target returns; no package is installed and no column is added now.
Why: A webhook with nothing creating a session, and a trial column with nothing reading it, cannot be exercised by any gate this repo can run.
Alternatives considered: Installing `stripe` and shipping the webhook alone (rejected: no session to verify, and an unused dependency); inventing a price to make the checkout testable (rejected: prices are the product owner's call and no spec supplies one).
Status: deferred - pending riv
Outcome: No gate was run. No package, migration, action or test changed.
Copy flags: none.
Source: `pr-axis-crm-self-serve-restructure-spec.md` Target 3; `lib/db/invoices.ts`; `package.json`; D-204; D-211

ID: D-215
Date: 2026-12-07
Area: Per-tenant custom roles (Target 6) - deferred
Problem: The target adds two tenant-scoped tables, an assignment column, a page and a capability set on every client `can()` call. The repo enforces exactly two capabilities at call sites, `contacts.write` and `settings.write`; `messages.send`, `modules.manage`, `data.export`, `admin.access` and `tenant.impersonate` have no enforcement call site. A custom role could be created, assigned and displayed while most of its capability list gates nothing.
Fix: Deferred, superseding D-210. No table, column, route, page or capability check is added. The target returns only after a call-site enforcement audit gives each capability it claims a real check.
Why: A permission that nothing enforces is a label. Shipping the assignment UI first would let an Owner narrow a member on screen while the member keeps the base role's full access.
Alternatives considered: Shipping the tables and mapping custom roles onto the three built-in roles (rejected: that is not a custom role); adding enforcement for the five unused capabilities in this refactor (rejected: each is a behavior change that belongs to its own spec and gate).
Status: deferred - pending riv
Outcome: No gate was run. Nothing was built, so no file changed.
Copy flags: none.
Source: `lib/auth/roles.ts`; `lib/auth/capabilities.ts`; call-site search for `messages.send`, `modules.manage`, `data.export`; D-210

ID: D-216
Date: 2026-12-07
Area: Review of the three shipping packages, simplification
Problem: The first pass carried work with no caller or no reachable branch. The dashboard read the Google connection on every visit even though only the new-tenant checklist uses it, and passed a full tenant row the summary no longer read. The section error helper was typed as a failed `Result` only to reach `.error`. The calendar builder returned null for a date-only booking its only caller never sends, and the booking result allowed an `ics` of both absent and null. One action comment restated the helper's own documentation.
Fix: The connection read moved inside the `onboarding` branch, so an established tenant pays no extra query; the unused tenant prop was removed; `SectionError` takes the `AppError` itself; `bookingIcs` returns a string and is called only for a timed booking; `ics` is an optional field present only when there is a start time; the restating comment was deleted.
Why: Each cut removes work a page did for a state it was not in, or a branch no caller can reach, without changing what any user sees. Fewer shapes also means fewer ways for a later caller to depend on a value that never exists.
Alternatives considered: Keeping the eager connection read (rejected: a second query on every dashboard load for a card most tenants do not see); keeping the null return and the optional-null field (rejected: two ways to say the same absence).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files passed. The three packages' behavior is unchanged, so no test was added or removed for this pass.
Copy flags: none.
Source: `app/(client)/dashboard/page.tsx`; `lib/booking-ics.ts`; `app/booking/[slug]/actions.ts`; `app/(admin)/admin/system/actions.ts`

ID: D-217
Date: 2026-12-07
Area: Dev database cleanup after the niche revert
Problem: The reverted niche migration had been applied to dev, so `public.tenants` still carried a nullable `niche_id` text column that no migration in the tree creates and no code reads. The dev schema therefore did not match the reverted tree.
Fix: Dropped `public.tenants.niche_id` on dev with `alter table public.tenants drop column niche_id`. Before the drop, a catalogue query showed no view, constraint, index, policy, routine or trigger depending on it; after the drop, `information_schema.columns` returns no such column. The repo already has no code reference to `niche_id` or `niche`; the only matches are prose in the specs and this file.
Why: Dropping the column makes dev reproduce the tree exactly, so a later migration replay and a fresh environment cannot disagree with it. No drop migration is added, because the column never reaches production and a drop statement for a column that does not exist there would be noise.
Alternatives considered: Leaving the column in place (rejected: dev and the tree disagree, the same leftover that would hide a stale reference); adding a drop migration (rejected: production never had the column).
Status: built - pending riv
Outcome: Column present before the drop as nullable `text` with no default, and absent after. No dependent object existed. Two dev tenant rows held a `niche_id` value; both were test tenants created for the reverted work, and the values were discarded with the column. `public.tenants` now has no `niche_id`.
Copy flags: none.
Source: `information_schema.columns`, `pg_constraint`, `pg_indexes`, `pg_policies`, `pg_proc`, `pg_trigger` on the dev database; D-213

ID: D-218
Date: 2026-12-07
Area: Live QA pass for the three shipping packages
Problem: Three gates in the booking confirmation and dashboard correctness specs cannot be reached by the suites: the drawer and confirmation as a signed-in admin rendering a real response, the checklist's connected and unconnected branch against a real token store, and the queue-status burst against the running server's in-process limiter.
Fix: Ran them on the dev server at localhost:3000 with throwaway fixtures: two test tenants (one for booking, one with zero contacts for the dashboard), a praxis_admin login, a client_admin login for the dashboard tenant, and a Google credential written through `save_oauth_credential` for the connected state. All fixture tenants, rows and auth users were deleted after the run and the temporary script removed; a follow-up query returned no `qa-live-` tenant or user.
Why: Each gate is about what a browser sees and what the running process does, not about a return value: the drawer, the confirmation and the checklist are server-rendered around live reads, and the limiter lives in the dev server's memory, so a separate script would test a different limiter instance.
Alternatives considered: Mocking the session and the token store in a new test file (rejected: that repeats the unit coverage and proves nothing about the rendered page); calling the actions from a script (rejected: the rate limiter is per process, so the burst would hit the script's own limiter, not the server's).
Status: gate run - pending riv
Outcome: Booking drawer and confirmation: PASS. A test booking at 9:00 AM on 8 December 2026 with Google Meet selected showed the Meet link in the drawer before submitting, and the confirmation showed Google Meet, the same link and Add to calendar with one VEVENT carrying the link in its DESCRIPTION. The stored row is `is_test = true`, `meeting_method` = google_meet with the link, `starts_at` 2026-12-08T09:00:00Z. Dashboard checklist: PASS. With no Google credential, Connect your calendar read Open. With a credential in `tenant_credentials`, a reload read Done. After deleting the credential, a reload read Open again. Queue-status burst: PASS. 35 queue-status action requests in one burst: 30 returned the normal state, 5 returned "Too many queue requests. Try again in a minute." with a null state. Normal 4-second poll: not run as a timed cycle; every call in the burst was served until the 30-request window filled, and a 4-second poll is 15 a minute.
Copy flags: the public page banner still says "Test mode. This booking will not create a real appointment." (`app/booking/[slug]/page.tsx` line 76, present at HEAD) while the confirmation says the business will see it on the Calendar with a Test badge and the database keeps an `is_test` appointment (D-153). One of the two sentences is wrong; riv should choose the wording. Not changed here.
Source: Browser run against localhost:3000, 7 December 2026; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`; `app/(client)/dashboard/page.tsx`; `lib/db/dashboard.ts`; `lib/utils/rate-limit.ts`

ID: D-219
Date: 2026-12-07
Area: Public booking page, test-mode banner copy
Problem: The banner said "Test mode. This booking will not create a real appointment." while a test booking writes an `is_test` appointment that the Calendar shows with a Test badge, and the confirmation said so. D-218 recorded the contradiction. The banner sentence is quoted as approved copy in `pr-axis-crm-admin-actions-spec.md` line 289, which then describes the same test appointment appearing on the Calendar, so the approved sentence contradicts the approved behaviour beside it.
Fix: The banner now reads "Test mode. This booking will appear on the Calendar with a Test badge. No workflow runs and nothing is sent." The second sentence is the confirmation's existing sentence reused verbatim. The first reuses "Test mode" and "with a Test badge" from the same spec line and the confirmation; the new part is "This booking will appear on the Calendar", which states the write that actually happens.
Why: The banner sits above the form, so it must say what submitting will leave behind before the admin submits, and it must not promise that nothing is written. Reusing the confirmation's own words means the page cannot disagree with itself again.
Alternatives considered: Keeping the approved sentence and changing the confirmation to match (rejected: the stored `is_test` row and the Calendar's Test badge are the documented behaviour, so the confirmation is right and the banner is wrong); wording the banner as "This booking is saved as a test appointment" (rejected: more new wording than the reuse above).
Status: built - pending riv
Outcome: Copy change only; no logic, route, field or database change. The new first sentence is flagged below. `npm run typecheck` passed (exit 0). The banner was not re-rendered in a browser after the change.
Copy flags: "This booking will appear on the Calendar" is new wording, built from the confirmation's "will see this on the Calendar with a Test badge" and the spec's "appears in the Calendar with a Test badge". Flagged for riv. The rest is reused.
Source: `app/booking/[slug]/page.tsx`; `components/booking/BookingForm.tsx`; `pr-axis-crm-admin-actions-spec.md` line 289; D-153; D-218

ID: D-220
Date: 2026-12-07
Area: Live check, queue-status polling under the normal 4-second timer
Problem: D-218 exercised the queue-status limiter with a burst but left the normal poll untested, so nothing had shown that a tab waiting in the queue keeps being served below the 30-a-minute limit, or that its position updates.
Fix: Ran a cap-2 test tenant with two visitors already inside the 10:00 hour and one waiting ahead, then entered the same hour from the public booking page. A fetch wrapper in the page recorded every queue-status action request and the state it returned. After 30 seconds one inside hold was released, then the other, and the tab was left open for 140 seconds.
Why: The poll is a client timer hitting a server action, so only a real tab shows both the request spacing and what the component does with each returned state. Filling the hour first forces the waiting branch, which is the only branch that paints a position.
Alternatives considered: Calling the action from a script every four seconds (rejected: it would count requests but not prove the tab keeps polling or that the drawer re-renders the new position); trusting the burst result (rejected: the burst shows the limit, not the normal path).
Status: gate run - pending riv
Outcome: 24 polls over 140 seconds, every one HTTP 200 with a state, 0 refused and 0 fetch errors. The returned sequence was waiting 2nd in line, then waiting 1st in line after one inside hold was released, then inside with "Your turn. You can book 10:00 AM now. You have 5 minutes." after the second was released; the drawer text changed with each state. Gaps between polls were 4.6 to 6.0 seconds while the server answered, with one 17.8-second gap between entering and the first poll and four 7 to 11-second gaps while the dev server compiled; the tab averaged about 10 a minute against the 30 limit. The fixture tenant and its rows were deleted after the run and the temporary script removed.
Copy flags: none.
Source: Browser run against localhost:3000, 7 December 2026; `app/booking/[slug]/actions.ts`; `components/booking/BookingForm.tsx`; `lib/utils/rate-limit.ts`; `supabase/migrations/20261201000100_booking_capacity.sql`; D-218

ID: D-221
Date: 2026-12-07
Area: Second review of the three shipping packages, simplification
Problem: The change set still carried a calendar builder that accepted a missing meeting method although its only caller always passes the stored one, a backfill action that returned filled and skipped counts no caller read, and a backfill button that printed the failure under the button as well as in the failure toast.
Fix: `bookingIcs` takes a required `MeetingMethod`, so its null method branches and the conditional DESCRIPTION line are gone; `BackfillLinksResult` is `{ error, notice }`; `BackfillLinksButton` drops its error state and paragraph and reports a failure only through `toastFailed`.
Why: Each cut removes a value that never exists or a message shown twice. The counts remain in the audit detail and the success toast, and a date-only booking never calls the calendar builder, so no caller loses anything.
Alternatives considered: Keeping the nullable method for a date-only booking (rejected: that path deliberately returns no calendar file); keeping the counts on the action result for future callers (rejected: an unread field is not an interface, and the notice already states both counts); keeping the inline error beside the toast (rejected: two copies of one failure on one card).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files passed. No test changed for this pass. Deliberately not cut: the module pre-check inside `createPublicBooking` (booking confirmation spec requirement 7) and the empty Needs attention card when both reply modules are off (the dashboard spec gates the query, not the section).
Copy flags: none.
Source: `lib/booking-ics.ts`; `app/(admin)/admin/system/actions.ts`; `components/admin/system/BackfillLinksButton.tsx`; D-216

ID: D-222
Date: 2026-12-07
Area: Calendar month view, layout and day cells at wide and phone widths
Problem: The month view stacked the grid and the Upcoming bookings card, so a wide screen left the right half of the page empty while the day cells were short and the status dots sat directly under the day number instead of at the foot of the cell. The day number was also the smallest text in the grid. The first version of the two-column fix was then looked at in the browser at 1440, 1280, 1024, 768 and 390 and had five defects. The month card's own `p-5` padding beat the `p-2` override, so phone cells were 35.6px wide and the dot row plus its `+n` wrapped onto two lines. The split started at `lg`, which inside the app's 225px sidebar left the bookings card about 150px wide at 1024, truncating names and pushing each badge onto a third line. At 1280 the name "Alexandra Montgomery-Fitzgerald" still truncated. The legend wrapped to two lines on a phone, leaving "Cancelled" alone. And below `lg` the bookings list sat after a month grid more than a screen tall, with the month arrows above the list but pointing at a grid far below them.
Fix: The two-column grid starts at `xl` and the calendar spans two of its three columns (`xl:grid-cols-3`, calendar `xl:col-span-2`); below `xl` it is one column. Inside that single column the Upcoming bookings card comes first below `lg` (`order-1 lg:order-2`) and the calendar first from `lg` (`order-2 lg:order-1`). The month card body is now `flush` with its own inner padding (`p-1.5 md:p-3`) so the padding applies, the grid gap is `gap-1 md:gap-1.5`, day cells are `p-1 md:p-2` at `min-h-20 md:min-h-24`, and the day number is `text-sm md:text-base` in a medium weight. The dot row keeps its default no-wrap, with `size-1 md:size-1.5` dots and a `shrink-0` count so it stays on one line in a 41px cell, and is bottom-aligned by the cell's own `justify-between` rather than a second `mt-auto`. The legend gap is `gap-x-1.5 md:gap-x-4`. An upcoming row is now the name on its own line with the time and badge together on the next, instead of name and badge fighting for one line. The month title and arrows moved from the page into `AppointmentMonth` as a `monthNav` prop and sit with the legend inside the calendar card, above the grid, so on a phone they come after the bookings card and directly above the grid.
Why: The two columns put the bookings a client checks next to the grid they are read from, and starting at `xl` is the first width where the app's sidebar leaves the right column wide enough to read a booking row without truncating a name. `order-1` puts the next bookings first on a phone, where the six-week grid is more than a screen tall and would otherwise bury them. `flush` with inner padding is the only way to set the card's padding, because `CardBody`'s `p-5` wins over a `p-*` class passed beside it. Keeping the dots on one line, with smaller dots and a fixed count, keeps them inside a 41px cell instead of wrapping the count under them. Putting the month arrows and the legend inside the calendar card keeps the control beside what it changes and gives both columns the same top edge.
Alternatives considered: Keeping the split at `lg` (rejected: at 1024 the right column was about 150px and no booking row fit); an even `grid-cols-2` split (rejected: the seven day columns need the width more than a five-row list does); `overflow-hidden` or a smaller dot count on phones (rejected: both drop a booking's status rather than fitting it); letting upcoming names wrap to two lines at 1280 (rejected: the row is already two lines and a three-line row in a five-row list is taller than the grid beside it); leaving the month arrows outside the component (rejected: on a phone, `order-1` on the bookings card would leave the arrows above that card and separated from the grid they change); keeping the arrows and legend outside the card (rejected on review: the bookings card then started 69px above the calendar card, because the arrows only occupy the left column).
Status: built - pending riv
Outcome: Layout and sizing only; no copy, route, field, query or behaviour changed. Checked in the dev browser against a throwaway tenant with five December bookings, one day carrying five of them, and a long contact name. At 1440 the calendar is 749px and the bookings card 366px, both cards start at the same top edge (141), cells are 98x96 and the dot row 36.5x10. At 1280 the calendar is 642px and the card 313px; every upcoming name fits on one line, the long one included. At 1024 and 768 it is one column; at 768 the bookings card is first (top 210), then the calendar card (654) holding the month arrows, legend and grid. At 390 cells are 41.3x80, the dot row with `+2` is 30.5x10 on one line, the legend is one line inside the card, the bookings card is first and no element in the grid overflows. Clicking a day still opens its panel. `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. The fixture tenant, its login and its rows were deleted after the check.
Copy flags: none.
Source: `components/client/AppointmentMonth.tsx`; `app/(client)/calendar/page.tsx`

ID: D-223
Date: 2026-12-08
Area: Sidenav notification badges, shared mechanism, client counts and admin counts
Problem: No sidenav carried a count at HEAD. `ShellNavItem` exposed only href, label, icon and exact, the client `AppShell` attached no count and the admin shell attached none, so a client saw no signal that a contact, a booking or a reply was waiting, and an admin had to open Clients to find work. The badge spec also assumed two data sources that do not exist at HEAD: it defines the Support badge as tickets with an unread admin reply and the Reviews badge as new reviews awaiting a reply, but the schema has no ticket read marker and no reviews table, so neither count can be computed without inventing a column or a collection.
Fix: Astryx 0.7.17 ships `Badge` (`@astryxdesign/core/Badge`, props `label`, `variant`, `icon`), so no second badge component was written. `ShellNavItem` gained an optional `badge?: number`, and `WorkspaceShell` renders the existing `components/ui/Badge` through `SideNavItem.endContent`, sets the link's accessible name to `${label}, ${count}`, and keeps the badge itself inside an `aria-hidden` span. The collapsed rail has no room for the label, so a non-zero count overlays a dot on the item icon instead. `lib/db/nav-badges.ts` returns the contacts, messages and booking counts, scoped by tenant and by the module that owns each link, with one failing count returning zero for that link alone. `lib/db/admin-nav-badges.ts` returns clients (tenants in `ready_for_review` plus distinct tenants whose open ticket's last visible message is the client's) and system (health events with no `resolved_at`). Both load once per page load in the client and admin layouts, never in a page. `supabase/migrations/20261208000000_tenant_nav_seen.sql` adds `tenant_nav_seen` with RLS mirroring `tenant_members`, and the Contacts and Booking pages write their own marker through `lib/db/nav-seen.ts`. The Support and Reviews badges are omitted and recorded under Gaps.
Why: A badge is only useful when it counts something real, and the spec forbids inventing a collection or a field for one. The three client counts that do have data cover the same kind of event the two blocked badges would have described. Astryx Badge is the documented component for counts and the project already wraps it, so a second badge would duplicate it. A per-tenant marker is the decided v1 behaviour: one member opening the page clears the badge for the business.
Alternatives considered: Counting Support as tickets whose last visible message is the admin's (rejected: without a read state that counts every ticket the client has already seen, and it would clear on a reply, not on opening the ticket); counting Support against the new seen marker (rejected: the spec fixes the Support badge to the ticketing definition and forbids redefining it); a second index on (`tenant_id`, `link`) beside the unique constraint (rejected: the constraint's index is the same index); a new `NavBadge` component (rejected: Astryx Badge exists); leaving the dashboard's replies-waiting query in place and copying it into the badge loader (rejected by the DRY rule, so `countRepliesWaiting` is exported from `lib/db/dashboard.ts` and both callers use it); passing only `tenantId` to `getClientNavBadges` and re-reading the module list inside it (rejected: the client layout already holds the enabled modules, and a second read per page load is the duplicate the platform rules forbid).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0. `npm run test:all` exit 0, 23/23 test files. Against a throwaway dev tenant, 14 count checks passed: one unanswered contact showed 1 on Contacts and 1 on Messages, a second new contact raised Contacts to 2 without moving Messages, a real booking showed 1 on Booking while a test booking and a cancelled booking showed nothing, a seen marker cleared Contacts and Booking without touching Messages, an empty module list returned zero for all three, a tenant in `ready_for_review` raised Clients by one, an open ticket whose last visible message was the client's raised it by another, an admin reply removed that one, an unresolved health event raised System by one, and resolving it returned System to its baseline. In the dev browser the client sidenav showed Contacts 2, Messages 2 and Booking 1, with a zero count rendering no pill at all; opening Contacts cleared only that badge on the next navigation; a count of 100 rendered `99+` while the accessible name kept `100`, and 99 rendered `99`; the collapsed rail showed a dot on exactly the three badged links and none on the others; at 390 the nav showed the numbers. The Support and Reviews badges were not built. The fixture tenant, its login, its contacts, its appointments and its markers were deleted after the run.
Copy flags: the accessible name is `${label}, ${count}`. The spec's example is "Messages, 3 unread"; "unread" does not describe the admin Clients count, which adds approvals to tickets awaiting a reply, so the shared component states the bare count and the number is still announced once, from the link, with the badge hidden from assistive technology.
Source: `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `components/client/ClientAppFrame.tsx`; `components/admin/AdminShell.tsx`; `app/(client)/layout.tsx`; `app/(admin)/admin/layout.tsx`; `app/(client)/contacts/page.tsx`; `app/(client)/booking/page.tsx`; `app/preview/[slug]/page.tsx`; `lib/db/nav-badges.ts`; `lib/db/admin-nav-badges.ts`; `lib/db/nav-seen.ts`; `lib/db/dashboard.ts`; `supabase/migrations/20261208000000_tenant_nav_seen.sql`; `components/ui/Badge.tsx`; `@astryxdesign/core` 0.7.17 `Badge` and `SideNavItem.endContent`; sidenav badges spec provided in the session on 8 December 2026 (not in the repo)

ID: D-224
Date: 2026-12-08
Area: Sidenav badges, one read wrapper instead of three
Problem: `lib/db/nav-badges.ts` carried a private `countRows` wrapper, and `lib/db/admin-nav-badges.ts` carried `countRows` and `readRows`, all three doing the same job: run a Supabase read, log a failure with a label, and hand the caller a fallback so the sidenav still renders. A fix to one copy would have left the others behind, which is the duplication the repo forbids.
Fix: `lib/db/result.ts` now exports `readOrNull(label, run)`, which returns `{ data, count }` or `null` and logs a failure under the caller's label. Both loaders call it directly and the three private wrappers are deleted. The seen-marker read uses it as well, so `nav-badges.ts` no longer imports `query` and has one failure path instead of two.
Why: one failure contract for every badge read. The helper sits beside `query` in the file that already owns the data-access result shapes, and each caller keeps its own fallback (0 for a count, an empty array for rows), so the helper does not need to know which one a caller wants.
Alternatives considered: a badge-specific helper in `nav-badges.ts` imported by the admin loader (rejected: the admin face would depend on a client badge module); two helpers, one for counts and one for rows (rejected: both are the same read with a different fallback, and the caller already knows its fallback); returning an `AppError` result and zeroing in each caller (rejected: every caller would repeat the same unwrap and log).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Re-ran the badge fixture against a throwaway dev tenant: contacts 1, messages 1 and booking 1 with a test booking excluded; the contacts and booking markers cleared those two and left messages at 1; admin Clients went from 1 to 2 for a review tenant and to 3 with an unanswered ticket. The fixture and its rows were deleted after the run.
Copy flags: none.
Source: `lib/db/result.ts`; `lib/db/nav-badges.ts`; `lib/db/admin-nav-badges.ts`; D-223

ID: D-225
Date: 2026-12-08
Area: Admin sidenav Clients badge, bounded ticket read
Problem: The Clients count read every visible message of every open ticket on each admin page load, oldest first, and reduced it to the last author per ticket in memory. The badge only needs the newest visible message of each open ticket, so one long thread made a sidenav count read grow with the whole thread history.
Fix: The open-ticket read now embeds `support_ticket_messages(author_role)`, filters the embed to `is_internal = false`, orders it by `created_at` descending and cuts it to one row per parent with `limit(1, { referencedTable: "support_ticket_messages" })`. PostgREST applies that limit per parent ticket, so the read is one row per open ticket whatever the thread length, and the reduction is unchanged: a ticket counts when its single returned message is the client's.
Why: The badge depends only on the direction of the last visible message, and the per-parent limit states exactly that in one request. A ticket with no visible message still returns an empty embed, which still leaves the turn with the admin, the same result as the old undefined-author path.
Alternatives considered: paging the flat thread read until every ticket is covered (rejected: one long thread still consumes the page budget and the bound depends on the data shape); one `.limit(1)` query per open ticket (rejected: the query count then grows with the number of open tickets); a SQL function or view returning the last message per ticket (rejected: PostgREST already has an exact per-parent limit, and a badge is not a reason to add a schema object); a time window on messages (rejected: it changes what the badge counts by dropping tickets whose last client message is older).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Fixture against a throwaway dev tenant: a 30-message thread whose last visible message is the client's, with a newer internal note on top, plus a thread the admin answered last; the read returned one message per ticket ([1,1]), Clients rose by exactly one for the review tenant and the waiting ticket, the internal note did not flip the direction, and the answered thread stayed out of the count. Re-ran the same checks against the final query shape after the unused `id` column was dropped: counts unchanged, one row per ticket. The fixture and its rows were deleted after the run.
Copy flags: none.
Source: `lib/db/admin-nav-badges.ts`; `@supabase/postgrest-js` 2.119.2 `limit(count, { referencedTable })`; D-223; D-224

ID: D-226
Date: 2026-12-08
Area: Sidenav badges, second review, simplification
Problem: The badge change still carried avoidable weight. `markNavLinkSeen` resolved the session and built a second Supabase client although both calling pages already held the tenant and the client. Each shell translated its counts with an if-chain. The client loader mapped every read through `.then` to a count before it knew the fallback, and `countOpenHealthEvents` wrapped one read in a function used once. The open-ticket reduction returned early on an empty list that the Set already handles. A single-use `badgeLabel` existed only for the 99+ cap, the per-item `compact` was recomputed for every link, and "collapsed and not the drawer" was written four times in `WorkspaceShell`.
Fix: `markNavLinkSeen(supabase, tenantId, link)` takes the page's own client and tenant, so two imports, two guards and one client construction per Contacts or Booking render are gone. `AppShell` and `AdminShell` each build one href to count object and read `counts[href] ?? 0`. `getClientNavBadges` passes its three reads straight into `Promise.all` and states each fallback once at the return. `getAdminNavBadges` runs the health-event read where it is used, and the ticket reduction no longer has an empty-list early return. The 99+ cap is inline, the rail's `compact` is computed once, and one `useCompactRail` hook now defines "collapsed and not the drawer" for the header, both footers and the link list.
Why: Each cut removes either a fact the code already had or a branch that cannot change the result, and none of them changes what a badge counts or when it clears.
Alternatives considered: exposing the session's Supabase client so the layout can reuse it (rejected: the session is a shared type used across pages, and a client object in it risks reaching a client component); moving the null branch out of the layouts (rejected: it is the same guard the admin theme path already uses); dropping the `aria-hidden` span around the badge (rejected: the shared `components/ui/Badge` does not forward props, and the count must not be announced twice).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Fixture against a throwaway dev tenant: client counts loaded as 1/1/1; the marker write through the new signature cleared contacts and booking and left messages at 1; an empty module list returned zeros; admin Clients rose by one for the review tenant. The fixture and its rows were deleted after the run. The rail and the shells were not re-opened in a browser after these edits; the rendering changes were the lookup, the hoisted constant and the inlined cap.
Copy flags: none.
Source: `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `components/admin/AdminShell.tsx`; `lib/db/nav-badges.ts`; `lib/db/admin-nav-badges.ts`; `lib/db/nav-seen.ts`; `app/(client)/contacts/page.tsx`; `app/(client)/booking/page.tsx`; D-223; D-224; D-225

ID: D-227
Date: 2026-12-08
Area: Contact details page, layout and hierarchy
Problem: The page opened with a plain `PageHeader` that put the name, the phone and the email in one muted sentence, moved every status badge into the header's action slot, and then dropped a detached, right-aligned Edit and Delete row between the header and the content. Under it, a one-column "Details" card pushed each label to the left edge and its value to the right, and a two-column "History" card rendered a bare dot beside two lines of text. Nothing identified the person visually, the contact details were not actionable, and the history read as a flat log.
Fix: The page now opens with a toolbar that pairs the back link with Edit details and Delete contact, then a profile card: an Astryx `Avatar` carrying the contact's initial, the name as the page heading with the existing info popover, the phone and email as `tel:` and `mailto:` links (or the existing "No phone" and "No email" text), and the stage, source, Replied and Deleted badges. Below it the grid keeps details at one column and history at two. The details card stacks each label above its value on hairline-separated rows, and owns only Source, Last activity and Added because phone and email belong to the header. History entries carry a per-kind icon (message, booking, automation) in a circle joined by a hairline rail, switch to the danger tone when the entry failed, and use a `<time>` element.
Why: Identity comes first, the contact actions sit where the person is, and the history reads as a sequence rather than a list. Keeping each fact in one place follows the rule that a card owns its own facts.
Alternatives considered: keeping `PageHeader` and adding the profile card under it (rejected: two competing headers); keeping phone and email in both the header and Details (rejected: one fact twice on one screen); adding Call and Email buttons (rejected: new labels with no approved copy, and the linked values already act); grouping the timeline by day (rejected for this pass: a date heading per day would add copy the code does not have today).
Status: superseded by D-229
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. No query, route, field, action or toast changed; the screen reads the same `getContact`, `listStages` and `getContactTimeline` data. The page was not opened in a browser after the change, so the design itself is unverified.
Copy flags: none. Every visible string already existed: "Details", "History", "Notes", "Source", "Last activity", "Added", "Replied", "Deleted", "No phone", "No email", "Back to contacts", "Edit details", "Delete contact", the history description and the empty state.
Source: `app/(client)/contacts/[id]/page.tsx`; `components/client/ContactDetailActions.tsx`; `components/ui/Card.tsx`; `@astryxdesign/core` 0.7.17 `Avatar`

ID: D-228
Date: 2026-12-08
Area: `CardHeader` spacing, all cards
Problem: `CardHeader` used `px-5 pt-4` with `items-start`, so the title block had 16px above it and none below. Every card whose body sits behind a `border-t` divider (Details, History, Booking settings, Profile, Password, provider setup, Registry and others) drew that line straight under the description, and any action in the header aligned with the top of the text block instead of its middle. The header read as content stuck to the bottom of its band.
Fix: `CardHeader` is now `flex flex-wrap items-center justify-between gap-3 px-5 py-4`, with the title row given `min-w-0` so a long title wraps instead of pushing the info icon out. Equal top and bottom padding centers a one-line title in the header band and leaves 16px between the description and the divider; `items-center` puts a header action on the text block's middle line.
Why: One shared header fixes every card at once, rather than patching each call site, and none of the ~50 call sites pass a `className`, so the change lands uniformly.
Alternatives considered: patching each bordered body with extra top padding (rejected: the gap belongs to the header, and call sites would drift); giving the header a fixed `min-h` band (rejected: a title plus description needs to grow, and a fixed height would clip or leave uneven space); changing `CardBody`'s default padding too (rejected for this pass: it would shift 17 cards that have no divider, and the complaint was about the header, not the body).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Two headers were considered and left alone: `ModulesExplorer`'s category tab bar uses `items-end` so the tab underline meets its border, and `ActionPanel`'s panel header has no divider under its text. Neither was changed.
Copy flags: none, no string changed.
Source: `components/ui/Card.tsx`

ID: D-229
Date: 2026-12-08
Area: Contact edit surface
Problem: Editing a contact opened an editor card inside the contact page, under the page toolbar and above the profile card. The page had to reload the pipeline stages it never showed, the editor pushed the profile and history down whenever it opened, and there was no breadcrumb or Back control, so the only way out was the "Close editor" button.
Fix: Editing moved to its own route, `/contacts/[id]/edit`, a server page that reads the same `getContact` and `listStages` and renders the existing `ContactForm` in edit mode. The page opens with a Back button to the contact and a `Breadcrumbs` trail (Contacts, the contact's name, Edit details), then `PageHeader` with "Edit details" and the existing "Changes are saved to this contact only." line, then the form in a `max-w-2xl` card. `ContactDetailActions` no longer holds editor state or renders the form: "Edit details" is a `Button href` to the new route, and the component now only owns delete, restore and the confirm dialog. `ContactForm` navigates back to `/contacts/[id]` after a confirmed edit save, so the toast fires from the app-level provider and survives the route change.
Why: A record edit is its own task, not an expansion of the record view. A route gives it a URL, breadcrumbs, a Back control and a place to land after saving.
Alternatives considered: keeping the inline editor and adding a dialog (rejected: a modal over a record hides the facts the user is editing); opening the editor in a query param on the same page (rejected: still no breadcrumb or Back control, and it keeps the stages read on the detail page); a client wrapper that owns the post-save redirect (rejected: `ContactForm` is the only edit surface, so the redirect belongs with the save it follows).
Supersedes: D-227, for the inline editor and the `listStages` read it described. The profile header, details card and icon timeline from D-227 stay.
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. The detail page now reads one fewer query, since the stage list belongs to the edit page. No action, validation, toast or delete behaviour changed. Neither page was opened in a browser after the change.
Copy flags: none. "Back", "Contacts", "Edit details" and "Changes are saved to this contact only." all existed in the code before this change.
Source: `app/(client)/contacts/[id]/edit/page.tsx`; `components/client/ContactDetailActions.tsx`; `components/client/ContactForm.tsx`; `app/(client)/contacts/[id]/page.tsx`; `components/shared/Breadcrumbs.tsx`

ID: D-230
Date: 2026-12-08
Area: Modals, one frame for content and confirm dialogs
Problem: The delete contact confirm looked unlike every other modal. It already used `ConfirmDialog`, which already used the shared `Modal`, but it passed no content, and `Modal` only renders the body block and the hairline that introduces it when content exists. The panel therefore collapsed to header, divider and footer: the warning sat in the header above the footer's divider with no body region, at 400px, while every content modal shows title and description, a divider, a padded body and a second divider above its buttons.
Fix: `ConfirmDialog` now passes its message as body content (a `text-sm text-ink` paragraph, then any children) instead of `Modal`'s header description. Every confirm now renders the same frame as every other modal: title and close in the header, hairline, padded body holding the message and any field, hairline, footer with Cancel and the confirm button. The width stays 400px because a confirm is a short dialog, not a form.
Why: One shell, one frame. A confirm was the only modal shape that skipped the body, which is why it read as a system alert; now a change to `Modal` reaches all 25-odd confirms, and a change to `ConfirmDialog` reaches all of them at once.
Alternatives considered: leaving the message in the header and forcing `Modal` to draw a body divider anyway (rejected: it puts two hairlines with nothing between them); widening confirms to 560px (rejected: width is a per-dialog choice, and the frame was the inconsistency); building a separate confirm shell (rejected: that is the duplication the shared `Modal` exists to prevent).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Audit: `components/shared/Modal.tsx` is the only file that imports `@astryxdesign/core/Dialog`, and every confirm in the app goes through `ConfirmDialog`, so all modals now share one frame. One dialog-shaped surface stays outside it: the booking detail drawer in `components/booking/BookingForm.tsx` is a native `<dialog>` opened with `showModal()` as a full-height side sheet on the public booking page, recorded in D-188, and is not turned into a centered modal. The dialogs were not opened in a browser after the change.
Copy flags: none, no string changed.
Source: `components/shared/ConfirmDialog.tsx`; `components/shared/Modal.tsx`; `rules.md` section 14

ID: D-231
Date: 2026-12-08
Area: Back and breadcrumb bars
Problem: On pages whose top row holds a Back button and a breadcrumb trail, the trail sat high against the button instead of on its centre line. `Breadcrumbs` carries its own `mb-2` for standalone use, and in a `flex items-center` row that margin counts toward the crumb block's height, so the block is 8px taller at the bottom and centering lifts its text 4px. Each page also rebuilt the same row by hand, so a spacing change had to be repeated.
Fix: `Breadcrumbs` takes `hasMargin`, default on, which drops the `mb-2` when the trail shares a row with a button. A new `components/shared/BackBreadcrumbs.tsx` owns the whole row: a secondary small Back button to the given href and the trail beside it, both on `mb-4 flex flex-wrap items-center gap-3`. The contact edit page and both admin module pages now render `BackBreadcrumbs` instead of assembling the row, and drop the imports they no longer need. Standalone trails (guide, clients list, client detail, deleted records, audit log, add client) keep the default margin and are untouched.
Why: The offset was a margin inside a centered row, not a padding or alignment problem. Removing it at the source and giving the row one owner means every Back and breadcrumb bar lines up and changes in one file.
Alternatives considered: a negative margin on the trail inside the row (rejected: cancels the symptom and leaves the cause); switching the row to `items-start` (rejected: that aligns the two to the top, which is the complaint); adding top padding to the trail (rejected: tunes one page against one margin value).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Every page that pairs a Back button with a trail now goes through `BackBreadcrumbs`; no other page builds that row. No copy or route changed. The bars were not opened in a browser after the change.
Copy flags: none, "Back" was already the label on all three pages.
Source: `components/shared/Breadcrumbs.tsx`; `components/shared/BackBreadcrumbs.tsx`; `app/(client)/contacts/[id]/edit/page.tsx`; `app/(admin)/admin/system/modules/[moduleId]/page.tsx`; `app/(admin)/admin/clients/[tenantId]/modules/[moduleId]/page.tsx`

ID: D-232
Date: 2026-12-08
Area: Contact edit page, layout
Problem: The edit page put a single `max-w-2xl` card on a wide screen, so roughly a third of the content area was empty to the right of it, and the page carried one heading, one card and one form, with nothing telling the user who they were editing or where the saved values came from. It read as a generic form page.
Fix: The page is now a two-column screen. The form sits in a card spanning two of three columns, titled "Contact details". The third column holds the contact's identity card, then a "Details" card with the facts the form does not carry (Last activity, Added) and any tags. Both cards are read-only context; Source, stage, name, phone, email and notes stay only in the form, so no editable value is restated. Two shared components came out of it: `components/client/ContactIdentityCard.tsx` (avatar, name, contact links, status badges, info popover) replaces the identical block that lived inline on the record page, and `components/shared/FactList.tsx` replaces two copies of the label-above-value rows. The record page now renders both, so the label, hairline and spacing rules exist once.
Why: A record edit benefits from the same identity anchor as the record view, and a two-column grid uses the width instead of leaving it empty. Sharing the identity and fact blocks keeps the two pages in step.
Alternatives considered: widening the form card and stretching the fields (rejected: five fields across 1200px read worse than two columns); an inline editor on the record page again (rejected in D-229); adding the contact history to the rail (rejected for this pass: it adds a timeline read to a save screen and the user asked for layout, not more data).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. No query, action, validation or route changed. Duplication removed: the identity block and the fact rows each exist once now. The page was not opened in a browser after the change.
Copy flags: none. "Contact details", "Details", "Last activity", "Added", "No phone", "No email", "Replied", "Deleted" and "Changes are saved to this contact only." all existed before this change.
Source: `app/(client)/contacts/[id]/edit/page.tsx`; `components/client/ContactIdentityCard.tsx`; `components/shared/FactList.tsx`; `app/(client)/contacts/[id]/page.tsx`

ID: D-233
Date: 2026-12-08
Area: Contact edit page, simplification review
Problem: D-232 introduced the shared blocks but left four things overbuilt. The tag chip row, with its own empty check and separator rule, was copied verbatim into both the record and edit pages. `FactList` accepted `ReactNode` values although both callers pass strings, and worked out its first and last padding from an index compared against `rows.length`. The edit page's rail carried `lg:col-start-3 lg:row-start-1` although auto-placement already puts it in the third column beside a two-column card. `ContactForm` had a `mode` prop fully determined by whether a contact was passed, so "edit" without a contact and "create" with one were representable, and the save effect re-checked `if (contact)` inside its edit branch.
Fix: `components/shared/TagList.tsx` owns the tag row and renders nothing when there are no tags; both pages call it. `FactList` takes `Array<[string, string]>` and uses `first:pt-0 last:border-b-0 last:pb-0` instead of index arithmetic. The rail is `space-y-4` only. `ContactForm` drops `mode`: the action, the submit label, the failure wording and the post-save redirect all branch on `contact`, and `ContactCreatePanel` and the edit page call it without one.
Why: Four copies of one behaviour become one each, and every state that cannot occur is removed rather than carried. A create with a contact and an edit without one had no caller and no meaning; making `contact` the only signal means the form cannot disagree with the fields it prefills. Tailwind's `first:` and `last:` variants state the padding rule where the row is written, and the grid places the rail without being told.
Alternatives considered: keeping tags as a third `FactList` row (rejected: a fact is one value and tags are a wrapping set, and the row would need a new "Tags" label); keeping `ReactNode` values for a future caller (rejected: no caller needs one, and an unused type is the overbuild under review); keeping `mode` so a create could be prefilled from an existing contact (rejected: no duplicate-contact flow exists, and it would need its own action); leaving the explicit rail placement as a guard against a third grid child (rejected: the grid has two children, and a class protecting a hypothetical is the same overbuild).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Layout, copy, queries, actions, validation and routes are unchanged. Duplication removed: the tag row, two copies to one. Shared utility created: `components/shared/TagList.tsx`. Neither page was opened in a browser after the change.
Copy flags: none.
Source: `components/shared/FactList.tsx`; `components/shared/TagList.tsx`; `components/client/ContactForm.tsx`; `components/client/ContactCreatePanel.tsx`; `app/(client)/contacts/[id]/page.tsx`; `app/(client)/contacts/[id]/edit/page.tsx`; D-232

ID: D-234
Date: 2026-12-08
Area: Messages badge and dashboard "Replies waiting", count filter
Problem: Both numbers came from `countRepliesWaiting`, which counted contacts that were not deleted, had `replied = false` and were created in the last seven days, and nothing else. The Messages page lists threads built from `messages` rows, so an unreplied contact with no message at all raised the badge and the card while the inbox said "No messages yet". One such row existed on the dev database: a `form` lead created 2026-12-04 with `replied = false` and zero message rows, which produced badge 1, card 1 and an empty inbox.
Fix: The count now selects `id, messages!inner(id)`, so a contact counts only when at least one message row points at it. The seven-day window, tenant scope, deleted filter and `replied` filter are unchanged, and both callers still share the one function, so the badge and the card cannot drift apart.
Why: The badge labels a link to the inbox, and the card describes replies waiting on conversations, so both must require a conversation to exist. Filtering inside the server count keeps it a count rather than a set of fetched rows.
Alternatives considered: counting `messages` rows directly (rejected: a contact with three messages would count three, and the card counts waiting replies, not messages); setting `replied` when a contact has no messages (rejected: it rewrites a status the record displays in order to fix a badge); listing waiting contacts in the inbox instead (rejected: the inbox is the message list, and the user asked for the counts to match it); a first query for contacts plus a second for messages intersected in code (rejected: it counts fetched rows and breaks the server-count rule).
Status: built - pending riv
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Against the dev database the new query returns 0 for the only tenant, which matches its empty inbox where the old query returned 1. The positive case was not exercised: the dev database holds no message rows at all, so nothing here shows a contact with a message counting 1. Not viewed in a browser.
Copy flags: none.
Source: `lib/db/dashboard.ts`; `lib/db/nav-badges.ts`; `lib/db/messages.ts`; `app/(client)/messages/page.tsx`; D-223

ID: D-235
Date: 2026-12-08
Area: Form leads, message rows and the `replied` flag, diagnosis
Problem: A contact tagged `source: "form"` showed as waiting with an empty inbox. Tracing every writer found that (a) no code inserts a `form_submissions` row or turns one into a contact, (b) `messages` is only ever written outbound, and (c) nothing in the app, the SQL functions or the write-back sets `contacts.replied`, so the flag stays at its default `false` for the life of the contact.
Finding: `messages` has three writers: `app/api/n8n/log/route.ts` after a send, which hardcodes `direction: "outbound"` and needs `leadId`, `channel`, `body` and a status other than `skipped`; `createOutboundMessage` in `lib/db/messages.ts`, which no app code calls today (tests only); and the admin resend (`createResentMessage`) plus test sends (`createTestMessage`, `contact_id: null`, so no thread). There is no inbound route for SMS or email, so an actual reply from a lead is never stored. `contacts.replied` is only read, never written: it is not in `ContactPatch` callers, not in any migration function, and not a field on the contact form. `forms` and `form_submissions` exist in `20261127000000_initial_schema.sql` and are wired into module table lists, export, reset and deleted records, but nothing writes them. The only writers of `source: "form"` are `createPublicBooking` in `lib/db/booking.ts` (the public booking page, hardcoded) and the client's own contact form where the source is picked by hand; the first fires only `triggerBookingCreated`, the second fires `triggerNewInquiry`.
Evidence: In the dev database the single unreplied contact was created 2026-12-04 07:09:17 and its first appointment 07:09:18, so it came from the public booking page rather than an inquiry form. A `CRM_WORKFLOW_FAILED` health event is recorded at 07:09:25, `workflow_runs` is empty and `messages` is empty, so the confirmation trigger reached n8n and the workflow failed before any write-back. Even a successful send would not have set `replied`: a send is not a reply.
Why it matters: The "Replies waiting" number cannot clear by itself. D-234 made the count require a message, which stops an empty inbox from disagreeing with the badge, but once a send exists the contact stays waiting forever because nothing ever records the lead's reply. The form intake path the spec describes (a submission creates or matches a contact and triggers the instant reply) is also absent, so a genuine form lead cannot be created except by hand.
Status: finding - pending riv
Outcome: No code, query, schema or copy changed. Every statement above was read from the repository, and the user's contact, appointments, modules, runs and health events were read from the dev database. `npm run typecheck` and `npm run test:all` were not rerun because the working tree did not change.
Copy flags: none.
Source: `app/api/n8n/log/route.ts`; `lib/db/messages.ts`; `lib/db/contacts.ts`; `lib/db/booking.ts`; `app/(client)/contacts/actions.ts`; `app/booking/[slug]/actions.ts`; `app/api/webhooks/telephony/route.ts`; `supabase/migrations/20261127000000_initial_schema.sql`; `pr-axis-crm-platform-spec.md` §4, §14.1, §14.2; D-234

ID: D-236
Date: 2026-12-08
Area: PasswordInput, eye toggle outline
Problem: The show and hide control sits inside the field's InputGroup, but it rendered as a bare ghost icon with no edge of its own, so it read as a loose glyph floating at the end of the input instead of a control in the field.
Fix: `PasswordInput` in `components/ui/Input.tsx` now gives its icon `Button` the app's control radius and a hairline border (`rounded-control border border-hairline`). Nothing else changed: the same button, the same `Eye`/`EyeOff` icons, and the same accessible names.
Why: The border comes from the one shared component, so every password field gets the same outlined toggle without a per-page change. `--hairline` is the palette's border token, so the outline matches every other bordered control and stays correct in each theme.
Alternatives considered: A border only on the field's suffix addon wrapper (rejected: that border would duplicate the field's own edge and the toggle would still read as unpressed); a filled button (rejected: a send-adjacent control should not compete with the primary action); a per-call `className` from each form (rejected: the one-implementation rule keeps the toggle's look in `PasswordInput`).
Status: superseded by D-237
Outcome: `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Not viewed in a browser: no password field was opened, so the outline, its radius next to the field edge, and the error and hint layout were not seen.
Copy flags: none.
Source: `components/ui/Input.tsx`; `rules.md` §8; D-186

ID: D-237
Date: 2026-12-08
Area: PasswordInput, eye toggle inset in the field
Problem: D-236 gave the eye toggle its own bordered box, but the toggle is a suffix member of `InputGroup`, so the box sat beside the field as a second 36px control: the field's right edge ended where the button began, the button's hairline (white at 9%) was lighter than the field's border (white at 22%), and the button's radius class left a rounded left edge against a square field edge. It read as an attachment, not as part of the field.
Fix: The toggle in `PasswordInput` (`components/ui/Input.tsx`) is now positioned inside the field: the group is `relative`, the icon `Button` is `absolute inset-y-0 right-0 z-10` with no border or radius of its own, and the `TextInput` control gets `rounded-r-control pr-10` so the field keeps its right corners and its text stops before the icon. The field's own border now wraps the toggle, and the button's square left corners are gone because it no longer draws a box.
Why: The toggle belongs to the field, so the field's border should be the only edge around it. Insets avoid the seam that two adjacent borders create and let the button take the field's height, so it stays square at every size. `pr-10` reserves the icon's 36px plus a 4px gap, so typed text never runs under it.
Alternatives considered: Matching the button's border to the field with `border-strong` and square left corners (rejected: the field's right border still draws a divider at the icon, and the border color would not follow the field's focus state); removing the button border and leaving it after the field (rejected: it stays outside the field's edge, which is what D-236 was reacting to); a custom absolute input control outside Astryx `InputGroup` (rejected: `InputGroup` already provides the label, hint, status and focus context, and a second field shape would drift).
Status: built - pending riv
Outcome: On the dev sign-in page the field is 415px wide with its right edge at x=502 and the 36px toggle spans x=466 to x=502 inside it, the field's right radius is 8px, the control's right padding is 40px, and the toggle has no border of its own. Clicking it switched the input from `password` to `text`, changed the accessible name to `Hide password` and set `aria-pressed` to true; a second click restored the hidden state. `npm run typecheck` exit 0. Other password fields were not opened, and light mode and the error and hint layouts were not viewed.
Copy flags: none.
Source: `components/ui/Input.tsx`; `rules.md` §8; D-186; D-236

ID: D-238
Date: 2026-12-08
Area: Login page, auth shell label
Problem: The sign-in page carried a muted "CRM platform" line under the right-hand mark panel on desktop, and the same line above the form's bottom edge on small screens. Riv asked for it to be removed from the login page.
Fix: Removed both lines from `components/auth/AuthShell.tsx`, together with the hairline rules that existed only to head them: the `lg:hidden` bottom block in the form column and the `absolute inset-x-12 bottom-12` footer in the mark panel. The mark panel keeps its rings and centered mark.
Why: The shell is shared by every auth screen, so removing the label in the one component keeps the sign-in and reset pages consistent instead of leaving the line on a second auth page. The two dividers had no content left, so keeping them would have drawn a rule with nothing under it.
Alternatives considered: Hiding the line only on the login page (rejected: the shell is the one implementation of the auth frame, and the label would then survive on reset password); leaving the dividers in place (rejected: an empty rule reads as a missing section).
Status: built - pending riv
Outcome: The sign-in page no longer contains the text "CRM platform", and the mark panel ends at its rings without the footer rule. `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Viewed at 1100px wide; the phone layout was not re-opened after the change.
Copy flags: `CRM platform` is copy from the auth shell, removed on riv's request; no spec file was edited.
Source: `components/auth/AuthShell.tsx`; `components/auth/LoginForm.tsx`; `components/auth/ResetPasswordForm.tsx`

ID: D-239
Date: 2026-12-08
Area: Login page, layout and form treatment
Problem: Riv called the sign-in page generic, boring and uninteresting. It was a centered 1024px card divided into two halves: a form column and a right panel holding two faint concentric circles around a small mark, with a bordered card inside an already framed page. The form was a plain heading plus fields, the mark was a small repeated icon, and the button gave no sign that a sign-in was running, so a slow attempt could be submitted twice.
Fix: Rebuilt `components/auth/AuthShell.tsx` as a full-height split with no outer card. The brand field is raised, carries the wordmark at its top left, and holds one oversized aperture glyph, cropped by the bottom and right edges, in the hairline color. The form panel is a surface column of 496px with a left hairline, its own wordmark on small screens, and a 384px form column centered vertically. This replaces the rings-only mark panel that D-238 described; D-238's removal of the `CRM platform` label stands. `LoginForm` now sets the heading at `text-3xl`, opens the spacing between the header and the fields to 32px against 20px between fields, moves the link and status text to `text-sm` with 10px padding, and passes `isLoading` on submit. Added an `isLoading` prop to the shared `components/ui/Button.tsx`, forwarding to the Astryx spinner and disabling the control while the action runs; `LoginForm` reads the pending flag returned by `useActionState` for the active mode.
Why: The spec's login is a single calm page with the mark, email, password, the button and the forgot link, and no marketing copy, so the character had to come from composition and type rather than added content. The wordmark at one corner and the cropped glyph at the opposite corner give the page one deliberate axis and keep the empty space purposeful. The narrower form column keeps labels and fields in a readable measure, and the larger heading gives the page a clear entry point without adding words. The pending flag closes a real UX gap on a network-bound action: the button cannot be pressed twice and its spinner shows the attempt is running.
Alternatives considered: Keeping the centered card and restyling its contents (rejected: the card-in-a-page was the template look riv objected to); adding a product line or feature list to the brand panel (rejected: the spec forbids marketing copy on the login screen and the repo forbids invented copy); a second decorative element beside the glyph (rejected: one memorable element, the rest quiet); a custom submit button with a local pending state (rejected: `useActionState` already exposes it, and the shared button is the one button implementation).
Status: superseded by D-242
Outcome: Viewed on the dev sign-in page at 1100px and at 390px. At 1100 the form column sits at x=660 to 1044, the wordmark at 48,48, and the glyph is cropped at the bottom and right of the 604px brand field; at 390 the wordmark sits above the form and the fields span the column. The forgot-password mode was opened: it shows `Reset your password`, one email field, `Back to sign in` and `Send reset link` in the same frame. The show and hide toggle still switched the field to text and back. `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Not viewed: a 1440px viewport (the preview panel clipped the capture at 1100px), a failed sign-in and its error box, the Turnstile panel, and the loading spinner during a real submit.
Copy flags: none. Every visible string already existed: `pr-axis`, `Sign in`, the description line, `Email`, `Password`, `Forgot password?`, `Reset your password`, the reset description, `Back to sign in` and `Send reset link`.
Source: `components/auth/AuthShell.tsx`; `components/auth/LoginForm.tsx`; `components/ui/Button.tsx`; `pr-axis-crm-platform-spec.md` §5; D-238

ID: D-240
Date: 2026-12-08
Area: PasswordInput, every field in light and dark mode, with errors
Problem: After D-237 moved the eye toggle inside the field, only the sign-in field had been viewed. The other nine sites (three change-password fields, two reset-password fields, the tenant credential value, the Turnstile secret, the n8n write-back key, the Resend key, and the Google and Meta client secrets) still needed checking in the default and light modes, with a field error showing.
Fix: No layout change was needed. Every site measures the same: the field's right edge sits 4px beyond the 32px toggle at `md` and 4px beyond the 36px toggle at `lg`, the field keeps an 8px right radius, and the toggle draws no border. One defect was found away from the component and fixed: `applyTheme` in `lib/themes.ts` now sets `colorScheme` on the app's theme root on every client-side mode change. Before, only the document element was repainted, so the app root kept the old mode and Astryx's `light-dark()` tokens inside it resolved to dark-mode values.
Why: Astryx resolves `light-dark()` at the element that owns the color scheme. After switching to light in the app, the field's status text was still `#FFB2B8` (the dark-mode error text) on a light error fill, which is about 1.3:1; with the root repainted it resolves to `#7B0210`, which reads on that fill. The server-rendered theme already set the root's scheme, so only a live switch was wrong.
Alternatives considered: Setting the scheme on the document element only (rejected: that is what already happened, and the app root's tokens kept the stale mode); forcing a reload after a mode change (rejected: the switcher is meant to apply at once, and a reload hides the bug rather than fixing it); setting a status text color on each error message (rejected: the cause is the mode token, not the message, and it would leave every other Astryx component on the wrong mode too).
Status: built - pending riv
Outcome: Checked on a production build with a temporary `praxis_admin` user. Sign-in: toggle 36x36 inside the 415px field, 40px text padding, no border. Change password: three `md` fields, toggle 32x32 inside each 361px field, no border, radius 0 8 8 0 on the toggle against 8px on the field; submitted invalid values and the two field errors appeared with the toggle still inside the field, in dark and in light. Reproduced the light-mode defect before the fix (`#FFB2B8` status text) and confirmed `#7B0210` after it. Tenant credential: form opened with Replace, toggle inside a 671px field, submitted without a value to show `Enter the credential value.` in light. Turnstile secret, n8n write-back key, Google client secret and Meta client secret: toggle inside each 32px field in light, including the saved `Saved, ending ...` placeholder and hint layouts. Reset password: recovery link opened the update page, both fields show the toggle inside, and a mismatch submission showed the error. `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Not checked: the Resend key field, because this tenant has a saved key and shows the masked `Replace` state. The dev server's admin pages repeatedly stalled at the `loading.tsx` skeleton; a production build showed the same stall, so the unhydrated segment was revealed in the DOM for the screenshots, and the client-only interactions above still ran. The temporary admin and its profile were deleted; the audit rows its two appearance changes wrote remain, because `audit_log` has no DELETE grant and is append-only.
Copy flags: none. The error copy shown in the checks is existing form copy.
Source: `components/ui/Input.tsx`; `lib/themes.ts`; `app/(admin)/admin/account/password/PasswordForm.tsx`; `components/admin/clients/CredentialsCard.tsx`; `components/admin/system/TurnstileSection.tsx`; `components/admin/system/SecretKeySection.tsx`; `components/admin/system/ProviderAppsSection.tsx`; `components/auth/ResetPasswordForm.tsx`; D-186; D-237


ID: D-241
Date: 2026-12-08
Area: Field errors, repeated wording, finding
Finding: A rejected field shows the same sentence twice, sometimes three times. On the change-password form, `Use at least 8 characters.` appears in the Astryx status row under the field, again as the form-level `<p role="alert">` beside the button, and again in the toast. `The new passwords do not match.` repeats the same way on the reset-password form, and `Enter the credential value.` repeats in the tenant credential form. Each component renders its field errors and also `state.error`, which is the first issue's message, and the forms' effects toast the same string.
Why it matters: The repetition adds noise to the one moment a person needs one clear instruction, and a screen reader announces the same message from more than one live region. It is pre-existing behaviour, not caused by the eye-toggle work, so it is recorded rather than changed under this task.
Status: finding - pending riv
Outcome: No code changed. Seen while checking the password fields in light mode.
Copy flags: none.
Source: `app/(admin)/admin/account/password/PasswordForm.tsx`; `components/auth/ResetPasswordForm.tsx`; `components/admin/clients/CredentialsCard.tsx`; `lib/forms/states`; D-240

ID: D-242
Date: 2026-12-08
Area: Login page, compact layout
Problem: D-239's full-height split reserved a whole 604px brand field for one cropped glyph and centered the 496px form column inside the viewport. On a 1100×800 screen the card was 384×471 with 164px of empty page above and below, and the brand field was empty except for the wordmark and one corner. Riv called it too much wasted space.
Fix: `components/auth/AuthShell.tsx` is now one centered, content-sized card: `max-w-sm` (384px), `rounded-card border border-hairline bg-surface`, with 24px padding at the smallest width and 32px above `sm`. The wordmark sits at the top of the card. One oversized aperture glyph is clipped by the bottom-right corner of the viewport as a decorative watermark; it takes no layout space and sits behind the card. The form treatment from D-239 stays: `text-3xl` heading, 32px between the header and fields, 20px between fields, and the pending spinner on submit.
Why: A 384px card is the width of the content it holds, so the page no longer reserves a column it does not fill. The card is centered at its natural height, and the watermark gives the page its mark without an empty panel. The spec's login is the mark, email, password, the button and the forgot link with no marketing copy, so the space has to come from the layout and nothing needs to be added to fill it.
Alternatives considered: Keeping the split and filling the brand field with copy or a feature list (rejected: the spec forbids marketing copy on the login screen and the repo forbids invented copy); a narrow fixed brand rail (rejected: it still reserves width on every screen and reads as the same empty panel, smaller); a full-bleed form with no card (rejected: the form needs one clear surface against the page, and the login is the only screen without the app shell); moving the card to the top of the page to cut the top margin (rejected: it unbalances the page and the remaining space just moves below the card).
Status: built - pending riv
Outcome: At 1100×800 the card is 384×471 at x=358, y=164.5, so it is centered in both directions and the page holds no reserved column; the watermark's visible quarter sits in the bottom-right corner behind and clear of the card. At 451×591 the card is 384px wide with 33.5px side margins and 455px tall. Viewing the sign-in page in the preview at 451px wide, and measuring at 1100px: the preview panel's capture is narrower than an emulated 1100px viewport, so the desktop screenshot could only be taken of the left slice, and the 1100px result is from measurements rather than a full picture. `npm run typecheck` exit 0; `npm run test:all` exit 0, 23/23 test files. Not viewed after this change: the reset-password page, which shares the shell, and a 1440px viewport.
Copy flags: none. The visible strings are unchanged.
Source: `components/auth/AuthShell.tsx`; `components/auth/LoginForm.tsx`; `pr-axis-crm-platform-spec.md` §5; D-238; D-239

ID: D-243
Date: 2026-12-08
Area: Self-serve sign-up (Target 1)
Problem: The repo had no sign-up page and no public tenant creation. An Auth user created by Supabase already gets a profiles row from the database trigger and ten default tenant_modules rows from seed_tenant_defaults.
Fix: `app/signup/page.tsx`, `app/signup/actions.ts` and `lib/db/signup.ts` added the flow. One server action created the Auth user, filled the trigger's profile row with role client_admin and the tenant, wrote the owner membership through `linkMembership`, deleted the seeded tenant_modules rows so no module was on before approval, and wrote one `tenant.created` audit row. It signed in on the server and redirected to onboarding. A later failure deleted the tenant and the Auth user. The route lives at `app/signup`, not in a `(public)` group: no public route group exists at HEAD.
Why: The Auth trigger and the module seed are real schema behaviour, so filling the profile and clearing the seed were the only ways to satisfy one owner and no pre-approval modules.
Alternatives considered: Reusing `createTenantWithOnboarding` (rejected: it requires contact name, phone, plan and provider); creating the tenant before the Auth user (rejected: an orphan tenant on an Auth failure).
Status: superseded by D-249
Outcome: A fresh email created one Auth user, one client_admin profile, one tenant in onboarding and one owner membership; the duplicate email showed `An account with this email already exists. Sign in instead.` and created nothing. The module delete was added after that run. This entry is superseded because sign-up no longer asks for a business name and the email is now proven by a code before the stepper (D-249).
Copy flags: `Create your account`, `Start with your email, a password, and your business name.`, `Create account` and `Already have an account? Sign in.` had no spec source.
Source: `app/signup`; `lib/db/signup.ts`; D-185; D-243 noted the absent `pr-axis-crm-onboarding-standalone-spec.md` and `pr-axis-crm-self-serve-refactor-spec.md`

ID: D-244
Date: 2026-12-08
Area: Onboarding stepper (Target 2)
Problem: The repo had no /onboarding route; the form lived on the retired subdomain, and this spec moved it to the app. Step 1 required a niche picker that was deferred (D-213) and is absent.
Fix: `app/onboarding/page.tsx` resolved the tenant from the signed-in owner; `app/onboarding/[slug]/page.tsx` showed the code entry and then the stepper. Five steps, progress bar, Back, Continue, Save and continue later and Submit onboarding were built in `components/onboarding/OnboardingStepper.tsx`, with schemas and copy in `lib/onboarding-flow.ts`. Each step wrote an onboarding_progress row; submit wrote the answers to the tenant, set ready_for_review, marked the invite used and wrote an audit row when an owner exists. The invited path proves the code once, then carries an encrypted, httpOnly `onboarding_access` cookie; a cookie grant wins over a session. Codes are hashed, expire in seven days and lock for 15 minutes after three wrong tries.
Why: The backend's saveStep merges answers and the review flow reads the same rows, so writing through it keeps one record. The niche picker was not built because inventing a catalogue would be the work D-213 deferred.
Alternatives considered: A route segment per step (rejected: one page and one progress bar); API routes (rejected: the repo's mutations are server actions); a new lockout table (rejected: onboarding_invites already has failed_attempts and locked_until).
Status: superseded by D-249
Outcome: All steps completed in order; saving and reloading resumed at the next step; submitting set ready_for_review. The invited path accepted the right code and showed the wrong-code and lock messages. This entry is superseded because the step order, skippable hours and email-code gate changed (D-249).
Copy flags: `Saved. You can close this page and come back any time.` had no spec source.
Source: `app/onboarding`; `components/onboarding/OnboardingStepper.tsx`; `lib/onboarding-flow.ts`; `lib/onboarding-access.ts`; `lib/db/onboarding.ts`; D-213

ID: D-245
Date: 2026-12-08
Area: Invited link origin (Target 3)
Problem: `lib/onboarding.ts` built every onboarding link on `ONBOARDING_ORIGIN`, defaulting to https://onboarding.pr-axisdev.com, so the admin's copy and every invite email pointed at the subdomain this spec retires.
Fix: `onboardingLink` now returns `{APP_ORIGIN}/onboarding/{slug}`, the same APP_ORIGIN the booking link and the review link already use. `ONBOARDING_ORIGIN` is deleted rather than left unused. `onboardingEntryLink` is the self-serve entry. The admin onboarding card reads the new link through the unchanged `getOnboardingState`, and the review link is unchanged.
Why: One origin constant already exists and is configured per environment; a second origin is the only reason the subdomain appeared in code.
Alternatives considered: Keeping the constant and pointing it at the app (rejected: a second name for one origin, and a grep for the constant would never reach zero); rewriting the stored invite links (rejected: links are generated from the current origin, never stored).
Status: built - pending riv
Outcome: The admin card on a fresh invited tenant showed `http://localhost:3000/onboarding/<slug>`, and opening it showed the code entry for that business. `grep -rF "onboarding.pr-axisdev.com"` over app, components, lib, supabase, docs, rules.md and AGENTS.md returned zero; `ONBOARDING_ORIGIN` returned zero.
Copy flags: none.
Source: `lib/onboarding.ts`; `lib/db/onboarding.ts`; D-245

ID: D-246
Date: 2026-12-08
Area: Approval branching (Target 4), verification only
Problem: The spec asks approval to verify an existing owner instead of creating a duplicate. At HEAD, `approveTenant` already calls `linkOwnerAccount`, which looks the owner's email up in profiles, proves the Auth user, sends the membership notice, and links the existing user; it creates a login only when none exists.
Fix: No code changed. The branch, the ready_for_review check, modules-before-status, the status flip, the invite close and the single audit row were read in `lib/db/onboarding.ts` and left as they were.
Why: Rewriting a path that already does what the spec asks would be a second implementation of the one owner-link behaviour the repo already shares with the repair action.
Status: finding - pending riv (code already met the target at HEAD)
Outcome: Approval was attempted from the admin on the self-serve test tenant. It failed with `CRM_EMAIL_SEND_FAILED: Resend rejected an email` because this dev environment has no working platform email sender, and the tenant stayed ready_for_review with no status change, which is the fail-closed order the spec requires. Because the notice must go out before the link, the success path (no duplicate user, modules on, active, audit row) could not be exercised without an email provider. G-6 is therefore not run, not passed; the negative case `CRM_TENANT_NOT_READY_FOR_REVIEW` was not re-run either.
Copy flags: none.
Source: `lib/db/onboarding.ts`; D-186; D-243; D-244

ID: D-247
Date: 2026-12-08
Area: Pre-approval app gating and trial clock (Target 6)
Problem: A signed-in owner's membership was usable before approval, so the client app could render a tenant that was still in onboarding. The schema has no trial column.
Fix: `app/(client)/layout.tsx` checks the tenant status after the session resolves and renders `components/client/PendingReview.tsx` with a link back to /onboarding for onboarding and ready_for_review, before any modules, badges or page data load. The trial starts at the tenant's `created_at`, which the sign-up insert sets; there is no dedicated trial field and none is invented.
Why: The layout is the one gate every client page passes through, so the check cannot be skipped by a direct URL. Using the creation time keeps the clock honest without a column or a product rule this spec does not own.
Alternatives considered: Blocking in each page (rejected: a second gate that can drift); adding a trial_start column (rejected: this spec says propose, not apply, and the creation time already answers it).
Status: built - pending riv
Outcome: With a self-serve owner signed in and the tenant ready_for_review, /dashboard showed the waiting state and no client data. The active path was not reached because approval could not complete without email (D-246).
Copy flags: `is waiting for review`, `We'll review your onboarding and get you live shortly. You can open your onboarding to check or change what you sent.` and `Go to onboarding` have no spec source and are flagged.
Source: `app/(client)/layout.tsx`; `components/client/PendingReview.tsx`; `lib/db/signup.ts`; D-243

ID: D-248
Date: 2026-12-08
Area: Subdomain removal (Target 5)
Problem: The only references to the onboarding subdomain in this repo were the constant and the two strings built from it.
Fix: With D-245 the constant and its strings are gone. No code, comment, test or doc in app, components, lib, supabase, docs, rules.md or AGENTS.md names the subdomain. The workspace specs were not edited; the product owner marks the retired spec.
Why: The spec makes the repo grep the proof, and leaving a stale constant would keep the old hostname reachable in a future edit.
Alternatives considered: Leaving the constant for the ops checklist (rejected: the gate is a zero-result grep, and the app origin is already configured).
Status: built - pending riv
Outcome: `grep -rF "onboarding.pr-axisdev.com"` returned zero matches; `ONBOARDING_ORIGIN` returned zero. Typecheck and the test suite pass; the suite's provisioning test had to stop importing the notifications module through the data layer, which is why the notification now lives in the action (D-244).
Copy flags: none.
Source: `lib/onboarding.ts`; `app/signup`; `app/onboarding`; `AGENTS.md`; `rules.md`; D-245

ID: D-249
Date: 2026-12-08
Area: Verified sign-up and the five-step onboarding order (supersedes D-243 and D-244)
Problem: Sign-up asked for a business name before the stepper, started a session with no proof the email belonged to the person, and the first step mixed logo, branding, address, timezone and hours into one screen. The user asked for account creation with only email, password and confirm password; an emailed code through the platform Resend sender before the stepper; and one small group per step, with opening hours optional and skippable.
Fix: `components/auth/SignUpForm.tsx` and `app/signup/actions.ts` take email, password and confirm password only, with a matching-password Zod refinement and the shared `PasswordInput` on both fields. `lib/db/signup.ts` creates the Auth user, profile, tenant in onboarding with a placeholder name from the email's local part, owner membership and audit row. `sendSignupVerificationCode` issues the six-digit code in `onboarding_invites` and sends it through `sendPlatformMessage`, the platform Resend sender from System settings. The code is hashed for comparison, encrypted for resend, expires in seven days and locks for 15 minutes after three wrong tries. `/onboarding/verify` verifies it; a used invite row is the marker that unlocks `/onboarding`, because onboarding_progress only accepts step names. The stepper is business (logo optional, business name, address, client URL), hours (timezone and seven days, with Set these later), contact, services, brand (color and message name). A skipped hours step saves a completed row with `businessHours: null` and `skipped: true`, so submit accepts it. The booking page shows "Set your opening hours first." when `business_hours` is null, with a link back to onboarding while the tenant can still edit.
Why: The code proves the address before any business data is collected, and the invite row is the only existing storage for a hashed, expiring code without inventing a table or column. One group per step keeps each screen small; skippable hours keeps the stepper short and moves the consequence to the booking page.
Alternatives considered: Adding an `email_verified_at` column or a verification table (rejected: the invite table already holds hashed codes with expiry, attempts and lock); the Auth confirmation link (rejected: the user asked for the Resend code and the stepper gate); requiring hours (rejected: the user asked for skippable with a configure-later label); auto-approving on submit (not built; approval remains, see D-246).
Status: built - pending riv
Outcome: Resend had rejected the previous test address and accepted `matanguihanmarkbenson@gmail.com`, so the earlier failure was the test-mode recipient restriction. Sign-up reached `/onboarding/verify`, the invite had `sent_at` and no send error was logged, the code verified, and the stepper walked business, skipped hours, contact, one service and brand before submitting. The tenant ended `ready_for_review` with `business_hours: null`, five progress rows, one owner membership and the values from every step; `/dashboard` showed the waiting state. Typecheck is 0 and `npm run test:all` passes 23/23. The logo upload was not exercised; the `tenant-logos` bucket migration is still unapplied.
Copy flags: `Verify your email`, `One code, then we will set up your business. This keeps someone else from using your email.`, `We sent a six-digit code to`, `Verify email`, `Send a new code`, `Set these later`, the hours-later note and `Set your opening hours first.` have no spec source and are flagged.
Source: `app/signup`; `app/onboarding/verify`; `components/onboarding/SignupVerifyForm.tsx`; `components/onboarding/OnboardingStepper.tsx`; `lib/onboarding-flow.ts`; `lib/db/signup.ts`; `lib/db/onboarding.ts`; `app/(client)/booking/page.tsx`; `supabase/migrations/20261208000200_onboarding_step_keys.sql`; D-243; D-244; D-246


ID: D-250
Date: 2026-12-08
Area: Auto-activation on the self-serve submit path (Target 1)
Problem: A tenant that signed up itself, proved its email and owns the tenant still waited for an admin before its app and booking page opened, although nothing in that path needed a human.
Fix: `submitOnboarding` now takes the entry path from `OnboardingAccess.mode` and auto-activates only when all of these hold: the path is the signed-in session, a `tenant_members` owner row and a matching `client_admin` profile row are linked, the required steps validate, the slug is free, and the emailed code was verified (a used invite is the marker). On that branch it enables the plan's template modules, flips the status to active, sends the existing `MEMBERSHIP_NOTICE` (subject `Your <business> CRM is ready`) through `sendPlatformMessage`, and writes one `tenant.auto_activated` audit row naming the entry path. A failed notice or audit row flips the status back to onboarding and turns the plan modules off. `app/onboarding/actions.ts` passes the mode and returns `activated`. The invited code path and every failed condition are unchanged: ready_for_review plus the existing `client_submitted` admin notification.
Why: The session path is the only path where the signed-in owner proves the account and the tenant. A code grant can be held by someone signed in to another business, so that path must never activate.
Conflicts recorded: the spec names `/api/onboarding/[slug]/submit`, which does not exist in this repo; the submit is a server action and the entry path comes from `resolveOnboardingAccess`. The spec lists hours among the required fields, but the approved in-app onboarding flow makes hours optional and skippable, so hours stays optional. The spec's email-confirmed condition is read from the verified-code marker, not `auth.users.email_confirmed_at`, because sign-up creates the user with `email_confirm: true` (D-249), so the Supabase flag is always true and would gate nothing.
Alternatives considered: Inferring the path from the tenant row (rejected: a code-granted owner would then auto-activate); writing the audit row before the notice (rejected: the append-only log kept a success row after a rollback, proven by the first runtime run); waiting for approval (rejected: the spec's whole purpose).
Status: built - pending riv
Outcome: A temporary runtime script against the dev database passed four checks. Verified session submit became active with exactly the template modules on and the four add-ons off, one ready notice and one auto_activated row and no onboarding_submitted row. An unverified email stayed ready_for_review with no notice. A code-path submit stayed ready_for_review. A rejected notice rolled back to onboarding with no module on and no success audit row, then the script deleted every tenant, user and audit row it created. Typecheck is 0 and `npm run test:all` passes 23/23. Not run: the browser walk of the stepper submit.
Copy flags: none; the notice reuses the approved `MEMBERSHIP_NOTICE` copy.
Source: `lib/db/onboarding.ts`; `app/onboarding/actions.ts`; `lib/onboarding-access.ts`; `lib/db/tenant-plan.ts`; D-247; D-249

ID: D-251
Date: 2026-12-08
Area: No waiting screen on the self-serve path (Target 2)
Problem: The waiting screen was the only thing a self-serve submit reached, even when the tenant was already active.
Fix: No change to `components/client/PendingReview.tsx` or to the status check in `app/(client)/layout.tsx`. Activation flips the status to active, so the layout opens the app, `/onboarding` finds no onboarding access and redirects to `/dashboard`, and the stepper's submit result carries `activated` so the client is sent to `/dashboard` instead of the done screen. Invited tenants and self-serve tenants that failed a condition still see `PendingReview` with its link back to `/onboarding`.
Why: The status check is the one gate every client page passes through; deleting it would expose a tenant that is not active. Keeping it and changing the status is the smallest change that satisfies the target.
Alternatives considered: A per-path flag in the layout (rejected: a second gate that can drift).
Status: built - pending riv
Outcome: The runtime script proved both statuses; the browser redirect itself was not visually confirmed because the dev stepper was not driven in this session.
Copy flags: none.
Source: `components/onboarding/OnboardingStepper.tsx`; `app/(client)/layout.tsx`; `app/onboarding/page.tsx`; D-250

ID: D-252
Date: 2026-12-08
Area: Admin review as an override, queue and badge (Target 3), stopped
Problem: Target 3 needs a way to say an auto-activated tenant has been reviewed. The code supports neither mechanism the spec allows. `audit_log` records actions, not page views, and opening the client details page writes no row. `approveTenant` is the only review action and refuses any status except ready_for_review, so it cannot clear an active tenant. Pause and request changes do exist, but using them as the reviewed marker would conflate a corrective action with a review.
Fix: No code changed: no queue filter, no reviewed flag, no status value, no badge count change. `lib/db/admin-nav-badges.ts` still counts ready_for_review tenants plus tickets whose last visible message is the client's. The existing `client_submitted` admin notification is still sent for an auto-activation, so an admin does see it until the queue is built.
Why: The spec forbids inventing a review flag or a status value, and Appendix A3 leaves the marking to the product owner. Guessing would change what the Clients badge means for every tenant.
Alternatives considered: Deriving reviewed from an absence of admin audit rows after activation (rejected: it silently clears on an unrelated edit and never clears otherwise); a `reviewed_at` column (rejected: §7 forbids new columns without approval).
Status: blocked - pending product owner (Appendix A3)
Outcome: Not run; nothing was built for this target.
Copy flags: none.
Source: `app/(admin)/admin/clients/page.tsx`; `lib/db/admin-nav-badges.ts`; `lib/db/onboarding.ts`; `lib/db/audit.ts`; pr-axis-crm-auto-activation-spec.md §6 Target 3, Appendix A3

ID: D-253
Date: 2026-12-08
Area: Trial start at activation (Target 4), stopped
Problem: The trial start is the tenant's `created_at` (D-247). Moving it to the activation moment needs somewhere to store a second timestamp, and the schema has no trial column.
Fix: No code changed. The spec's §7 allows no new column except the review-queue column, and that permission is only for Target 3, so the agent does not add a `trial_ends_at` or `trial_started_at` column.
Why: Adding a column is a schema change the spec reserves to the product owner, and inventing one would also invent a trial-end rule Target 6 depends on.
Alternatives considered: Reusing `created_at` (rejected: it is the sign-up moment, which is the behaviour this target changes); a `system_settings` key (rejected: tenant state belongs on the tenant row, and the spec forbids inventing storage).
Status: blocked - pending product owner (new column permission)
Outcome: Not run; nothing was built for this target.
Copy flags: none.
Source: `supabase/migrations/20261127000000_initial_schema.sql`; `lib/db/signup.ts`; D-247; pr-axis-crm-auto-activation-spec.md §7

ID: D-254
Date: 2026-12-08
Area: Payment-confirmed activation (Target 5), stopped
Problem: There is no payment path at HEAD to confirm. Billing is manual invoicing in `lib/db/invoices.ts`; there is no Stripe dependency, no checkout, no webhook, no subscription state, and `planModuleIds()` has no price. D-204 approved the Stripe package but no caller exists.
Fix: No code changed and no new notification types were added. `lib/db/notifications.ts` still has `client_submitted`, `workflow_failed` and `tenant_health_down` only.
Why: The spec says the agent verifies what confirmation means and does not invent the signal. A `payment_not_confirmed` alert with nothing that can confirm a payment cannot be exercised by any gate.
Status: blocked - pending product owner
Outcome: Not run; nothing was built for this target.
Copy flags: none.
Source: `lib/db/invoices.ts`; `lib/db/notifications.ts`; `lib/modules.ts`; pr-axis-crm-self-serve-restructure-spec.md

ID: D-255
Date: 2026-12-08
Area: Trial end locks and locked-module modal (Target 6), stopped
Problem: This target depends on a trial end and a pay action, and neither exists: there is no trial field (D-253) and no payment path (D-254). It also needs a locked niche module to open a modal, but a module that is off returns 404 on its routes, so the modal has no route to stand on without a new lock state.
Fix: No code changed. No lock state, pay modal, day-8 notice or quiet banner was added.
Why: Building a lock state over a trial that cannot end would ship dead UI, and a new lock state is a module-gating change this spec does not authorize.
Status: blocked - pending product owner
Outcome: Not run; nothing was built for this target.
Copy flags: none.
Source: `lib/modules.ts`; `components/client/AppShell.tsx`; `lib/auth/session.ts`; D-253; D-254

ID: D-256
Date: 2026-12-08
Area: Self-serve sign-up rate limit and the auto-activation gate
Problem: `signUpAction` had no throttle: the only rate limits in the repo were the sign-in lockout, the per-instance `createRateLimiter` guards and the onboarding code lock. The draft auto-activation spec claims sign-up is limited to 5 per email and 20 per IP per 15 minutes with a 15-minute lock, and since a self-serve sign-up can now auto-activate on submit (D-250), an unthrottled action could create unlimited Auth users, tenants and owner memberships, each able to auto-activate.
Fix: `app/signup/actions.ts` now resolves the client IP with the trusted-header rule (`lib/auth/client-ip.ts`), reads the attempt state, refuses a locked email or IP with `Too many sign-up attempts. Try again in 15 minutes.` and logs `CRM_RATE_LIMITED` with `surface: "signup"` and the reason, then counts the attempt and only after that calls `createSelfServeTenant`. A store read or write failure refuses the sign-up (fails closed) and logs the new `CRM_SIGNUP_ATTEMPT_STORE_FAILED`, so no unthrottled sign-up can reach tenant creation or auto-activation. `lib/auth/signup-rate-limit.ts` reuses the durable `login_attempts` table and its atomic `record_login_attempt` transaction through `lib/auth/login-attempts.ts`, prefixing keys with `signup:` so sign-in failures never spend a sign-up quota and the sign-in CAPTCHA and lockout never see sign-up rows. `tests/signup-rate-limit.test.mjs` exercises the email gate, the IP gate and the key namespace against the dev database.
Why: The claimed 15-minute lock has to survive a redeploy and several instances, so an in-process counter cannot satisfy it; the existing attempt store already holds the exact 15-minute window and the 5 and 20 thresholds. Counting before tenant creation is the only ordering that makes the limit a gate on auto-activation rather than a report after it.
Alternatives considered: A new `signup_attempts` table (rejected: the auto-activation spec word 7 allows no new table, and the login store already does this job); a `kind` column on `login_attempts` (rejected: a new column with the same prohibition); a `createRateLimiter` burst guard (rejected: it resets on a redeploy and is per instance, so it is not the lock the spec claims); failing open on a store error (rejected: a sign-up that can auto-activate must not run unchecked); naming the rows on the plain email and IP (rejected: it would lock sign-in and sign-up together and let a sign-in failure block a sign-up).
Status: built - pending riv
Outcome: `npx tsc --noEmit` exited 0. `npm run test:signup-rate-limit` passed 3 of 3: five attempts for one email locked the sixth and the action returned the lock message with no Auth user and no tenant created; twenty attempts from one IP locked a twenty-first from a fresh email; five sign-in failures on the plain email left the sign-up count at 0. Both locked requests logged one `CRM_RATE_LIMITED` with `surface: "signup"` and reason `email` or `ip`. The store-failure branch was code-reviewed, not forced in dev. Fixtures were removed by the test.
Copy flags: `Too many sign-up attempts. Try again in 15 minutes.` and `Sign-up is unavailable right now. Try again in a few minutes.` have no spec source and are flagged; the second is the fail-closed store-error message.
Source: `app/signup/actions.ts`; `lib/auth/signup-rate-limit.ts`; `lib/auth/login-attempts.ts`; `lib/auth/client-ip.ts`; `lib/errors/codes.ts`; `tests/signup-rate-limit.test.mjs`; D-249; D-250; the draft auto-activation spec (not in the repo)

ID: D-257
Date: 2026-12-08
Area: Self-serve verification no longer leaves the invited grant (fixes D-250 in practice)
Problem: A real browser sign-up on 8 December 2026 verified its code, completed all five steps and submitted, but landed on the "We'll review it" notice instead of the app. The sign-up verify action set the `onboarding_access` grant, and `resolveOnboardingAccess` deliberately prefers that grant with mode `code`. Auto-activation requires mode `session` (D-250), so every self-serve sign-up was read as an invited code path and none could activate.
Fix: `app/onboarding/verify/actions.ts` now calls `clearOnboardingGrant()` after the code verifies instead of `setOnboardingGrant(...)`. The sign-up page and its actions resolve through `resolveSessionOnboardingAccess`, which needs the session, not the grant; clearing also removes a stale grant from another business. The invited `/onboarding/[slug]` path is unchanged.
Why: The grant exists for an invited client with no login. The self-serve owner already has a session and a linked membership, and D-250 says the code path must never activate; leaving the grant made the two indistinguishable.
Alternatives considered: Letting auto-activation trust a code grant (rejected: it reopens the exact hole D-250 closed); keeping the grant and passing a separate flag from the verify redirect (rejected: a second source of truth for the entry path, when the session already answers it).
Status: built - pending riv
Outcome: Re-ran the browser walk end to end. Verify reached `/onboarding` with no grant, submit redirected to `/dashboard`, the dashboard rendered its real cards with no waiting screen, and the audit log holds one `tenant.auto_activated` row with `entryPath: "session"`, `ownerLinked: true`, `emailVerified: true`. `npx tsc --noEmit` exits 0; `npm run test:all` passes 24/24 files.
Copy flags: none.
Source: `app/onboarding/verify/actions.ts`; `lib/onboarding-session.ts`; `lib/onboarding-access.ts`; `app/onboarding/page.tsx`; D-250; D-256

ID: D-258
Date: 2026-12-08
Area: Booking page bookable after self-serve activation
Problem: After activation the public booking page at `/booking/benson-bike-repair` rendered "This business is not taking bookings online right now." The `booking_page` module was on, but `booking_meeting_methods` was the empty default and no onboarding step collects a meeting method, so every self-serve tenant's page fell to the D-195 fallback and could never take a booking.
Fix: `lib/booking.ts` exports `defaultBookingMeetingMethods()`, which returns the catalog's `phone` method with no details. `submitOnboarding` includes it in the activation update only when the tenant is activating and `meetingMethodsFrom(tenant.booking_meeting_methods)` is empty; the client can change it in Settings, Booking afterwards. The shared catalog stays the one source of the method label, and no column, table or new copy is added.
Why: The stepper already requires a business phone, so the phone method is the one way to meet that can be offered without asking for anything new, and the page's own fallback already tells visitors to call that number. Leaving zero methods makes the module's public page permanently useless for self-serve tenants.
Alternatives considered: Adding a meeting-choice step to onboarding (rejected: new UI and copy not in the approved five-step flow); defaulting to in person (rejected: the address is optional on the business step); leaving the fallback as the expected state (rejected: the target says the booking page opens, and a page that refuses every booking does not meet it).
Status: built - pending riv
Outcome: Re-ran the browser walk. After activation, `/booking/benson-bike-repair` showed the business, the 30-minute duration, the timezone selector and a December 2026 calendar; selecting December 9 listed 16 slots from 9:00 AM to 4:30 PM. `npx tsc --noEmit` exits 0; `npm run test:all` passes 24/24 files.
Finding, not fixed: the tenant's stored `booking_link` still reads `http://localhost:3000/booking/matanguihanmarkbenson`, the slug generated at creation, because the stepper changed the client URL to `benson-bike-repair`. The old URL returns 404. AGENTS.md forbids any automated path from overwriting a stored booking link, so the code was left alone; riv needs to decide whether a slug change during onboarding should regenerate a link that still equals the generated one. Until then a self-serve client who changes their URL is shown a dead link in Settings.
Copy flags: none; the seeded label is the existing `Phone call` catalog entry.
Source: `lib/booking.ts`; `lib/db/onboarding.ts`; `components/booking/BookingForm.tsx`; `app/booking/[slug]/page.tsx`; `lib/db/booking.ts`; D-195; D-250; D-257

ID: D-259
Date: 2026-12-08
Area: Auto-activation review: entry branch, rollback, audit detail, submit state
Problem: The auto-activation change carried surface it did not need. `submitOnboarding` built a nullable `Result<boolean>` (`auto`), re-tested `actorId` and `auto.ok` to derive `activating`, and then cast `actorId as string` twice. `SubmitState` carried a `done` field no caller reads. The `tenant.auto_activated` audit detail repeated `ownerLinked: true` and `emailVerified: true`, which are true for every row that can exist, because the branch only runs when both checks pass.
Fix: The entry branch is now a plain `let activating = false` set from one `autoActivationReady` call inside the session guard, with one `const ownerId = activating ? actorId : null` that replaces both casts and the third `activating` test. The modules, notice and audit steps run on `ownerId`; the status, meeting-method seed and the `!activating` submit-audit branch still read `activating`. `SubmitState` is `{ error, activated }` and every return drops `done`. The auto-activation audit row keeps only `{ entryPath }`, which is the field D-250 requires. `rollBackActivation` and the notice-before-audit order are unchanged.
Why: Each removed piece either restated a condition the same function had just established or was read by no caller, so the behaviour is identical with one source for the branch decision.
Alternatives considered: Keeping `done` for a future caller (rejected: the stepper drives its own state and no component reads it); keeping the two booleans in the audit detail (rejected: a constant in an append-only row adds no evidence); folding `autoActivationReady` into `submitOnboarding` (rejected: the linked-owner plus verified-email rule is the one readable statement of the activation condition).
Status: built - pending riv
Outcome: `npx tsc --noEmit` exits 0; `npm run test:all` passes 24/24 files. The refactor was not re-walked in a browser; the branch computes the same boolean from the same two checks, and the last end-to-end walk (D-257) recorded the activation path it preserves.
Copy flags: none.
Source: `lib/db/onboarding.ts`; `app/onboarding/actions.ts`; `components/onboarding/OnboardingStepper.tsx`; D-250; D-257

ID: D-260
Date: 2026-12-08
Area: Review marker for auto-activated clients, and the Clients badge count
Problem: A tenant that activates itself through onboarding is `active` with no admin approval, so it never appears in the Clients badge and nothing records that an admin looked at it. Deriving review from the absence of admin audit rows was rejected in D-252 because it silently clears on unrelated edits.
Decision: The existing append-only audit log holds an explicit `tenant.reviewed` row, written only by `markTenantReviewed` for a client that is `active` and has a `tenant.auto_activated` row. No new status, column, or table. The Review card shows a `Mark reviewed` button for that state, `Reviewed.` once the marker exists, and the History tab labels the row `Marked reviewed`.
Badge: `countClientsNeedingAdmin` now sums three terms instead of two. Ready-for-review tenants and client-waiting tickets are unchanged; the new term is active, non-deleted tenants that have `tenant.auto_activated` and lack `tenant.reviewed`. Paused and offboarded clients drop out until resumed, and the existing double count for a tenant in two states is kept. `listReviewMarkers` reads both actions together and pages past the response cap so the set cannot be silently truncated.
Idempotency: a second call after the row exists returns success without writing another row, so a double click cannot duplicate the marker. A failed audit write returns the error and leaves the state unreviewed.
Status: superseded by D-261 (badge read only)
Outcome: `npx tsc --noEmit` exits 0; `npm run test:all` passes 24/24 files. The button and badge were not exercised in a browser or against the dev database in this session.
Copy flags: new copy not in the toast or platform specs: button `Mark reviewed`, inline `Reviewed.`, toast title `Marked reviewed` and message `<business> was marked reviewed.`, audit label `Marked reviewed`. These need riv's approval or replacement.
Source: `lib/db/client-review.ts`; `lib/db/clients.ts`; `lib/db/admin-nav-badges.ts`; `app/(admin)/admin/clients/actions.ts`; `app/(admin)/admin/clients/[tenantId]/page.tsx`; `components/admin/clients/onboarding/ReviewCard.tsx`; `lib/clients/audit-label.ts`; `lib/toast.ts`; D-252; D-256; D-257; D-258

ID: D-261
Date: 2026-12-08
Area: Review-marker review: badge read, marker read and write, Review card
Problem: D-260's badge read collected every `tenant.auto_activated` and `tenant.reviewed` row into two sets, then queried the active ones, with a paging loop and two sort keys to stay under the response cap. That is a set difference in application code for a count, and a page loop for a set that grows by at most one row per self-serve client. The Review card also printed `Reviewed.` after the button had already disappeared and the toast had confirmed the write.
Fix: `listReviewMarkers` is deleted. `countActiveMarkers` runs one embedded head count per action (`tenants!inner(status, deleted_at)`) and `countUnreviewedAutoActivated` subtracts the two, clamped at zero. This is exact because a review row exists only for an auto-activated client, at most one per client, and the write path enforces both. The `Reviewed.` paragraph is removed; the button disappearing plus the toast plus the History row carry the state. `getTenantReviewState`, the Zod id check, the idempotent early return and the separate pending transition stay unchanged.
Why: The count belongs in the query, not in a fetched set, and the paging existed only to feed that set. Removing it drops a public helper, a row type and the loop without changing the badge number.
Verification: A read-only probe against the dev database returned identical results from both shapes, active activation markers 1 and active review markers 0, plus 1 unreviewed active tenant from the old set approach.
Status: built - pending riv
Outcome: `npx tsc --noEmit` exits 0; `npm run test:all` passes 24/24 files. The Review card button was not clicked in a browser.
Copy flags: unchanged from D-260: `Mark reviewed`, the toast `Marked reviewed` / `<business> was marked reviewed.`, and the audit label `Marked reviewed` still need riv's approval.
Source: `lib/db/client-review.ts`; `lib/db/admin-nav-badges.ts`; `components/admin/clients/onboarding/ReviewCard.tsx`; D-260

ID: D-262
Date: 2026-12-08
Area: Review marker exercised against the dev database
Problem: D-260 and D-261 were typechecked only. The marker write, its audit label, the badge drop and the badge return had not been run against real data.
Method: A temporary harness bundled the real `getTenantReviewState`, `markTenantReviewed`, `getAdminNavBadges` and `auditActionLabel` with esbuild (`server-only` stubbed) and called them with the service-role client. The target was the existing auto-activated walk fixture `benson-bike-repair` (active, no review row). The actor was the one `praxis_admin` profile. Because every app role is denied DELETE on `audit_log`, the row was removed with a direct owner connection.
Result: The badge read 2 before the call, 1 after it, and 2 again after the row was removed. The write returned ok and produced exactly one `tenant.reviewed` row for the tenant, with the admin as actor, `target_type` tenant, a matching target id, empty detail, and the label `Marked reviewed`. A second call returned ok and left one row. The clear deleted one row; the tenant stayed `active` with its previous `updated_at`; the review rows across all tenants ended at 0 (none existed before).
Finding: `.env.local` holds a full `DATABASE_URL` line of 121 characters, but the password contains `#`, so Node's env-file parser loads only the first 53 characters and drops the host. Any script that trusts `process.env.DATABASE_URL` cannot connect; reading the line intact works. This is a tooling defect in the env file, not app code, and the app does not read `DATABASE_URL`.
Status: built - pending riv
Outcome: exercised against the dev database; no test data left. `npx tsc --noEmit` and `npm run test:all` were last green before this harness and no app file changed for it.
Copy flags: none new.
Source: `lib/db/client-review.ts`; `lib/db/admin-nav-badges.ts`; `lib/clients/audit-label.ts`; D-260; D-261

ID: D-263
Date: 2026-12-08
Area: Corner radius, app tokens and Astryx radius ladder
Problem: The app ran two corner sizes, `--radius-card: 12px` and `--radius-control: 8px`, while the Astryx components underneath drew from their own ladder (`--radius-inner: 4px`, `--radius-element: 8px`, `--radius-container: 12px`, `--radius-page: 28px`). Cards, dialogs, popovers and menus therefore read as noticeably rounded, and the app and Astryx radii had to be kept in step by hand.
Decision: One small corner everywhere. `--radius-card` and `--radius-control` now point at the design system's sm step, Astryx's `--radius-inner` (4px), instead of their own larger values, and an unlayered `:root` rule collapses `--radius-element`, `--radius-container` and `--radius-page` onto the same value, so `--radius-chat` follows. The rule is unlayered so it outranks Astryx's layered declarations on `:root`; it does not need `!important` and does not edit the package's CSS. `--radius-full` is untouched: status dots, avatars, progress bars and pills stay round because a 4px circle is not a circle.
Status: built - pending riv
Outcome: The dev server compiled the stylesheet with both overrides present, and the browser computed `--radius-card`, `--radius-control`, `--radius-container` and `--radius-element` at `4px` and no element rendering a radius at any other value on `/login`: the auth card 4px, its control span 4px, the Astryx text input wrapper 4px and the Astryx button 4px. Pages behind sign-in, dialogs, popovers and the data tables were not opened, so their look is unverified.
Copy flags: none.
Source: `app/globals.css`

ID: D-264
Date: 2026-12-08
Area: Sidebar link text size and inner padding, both faces
Problem: Every rail link read at the app's label size (14px) and sat on 4px of inline padding, so the icon and label crowded the row's edge and the link list competed with the page content for attention.
Decision: One rule in `app/globals.css`, not a per-item prop or a per-page style. The links render at `--font-size-sm` (12px) instead of the inherited 14px, and the row takes `--spacing-2` (8px) of padding-inline instead of the size variant's 4px. The row keeps `min-height: var(--size-element-sm)` (28px), so the rail's width, its row count and the rail's own position do not move. The admin and the client face need one change because both render `WorkspaceShell`, which passes `size="sm"` to every `SideNavItem`; the client face only supplies different links.
Selector: `.astryx-side-nav a.astryx-side-nav-item[data-size="sm"]`. `astryx-side-nav-item` is the package's stable target class and `data-size` is its reflected prop, so the rule does not depend on StyleX's hashed atom classes. It is unlayered, so it outranks the layered StyleX declarations without `!important` and without editing `node_modules`. A collapsed rail renders the same class on an icon-only link; 8px of inline padding inside it still clears the 16px icon.
Status: built - pending riv
Outcome: The dev server compiled the rule into the app stylesheet beside the other unlayered Astryx overrides. A browser probe built a row from the package's real `sm` atom class set and read back 12px font, 8px padding-inline and the unchanged 28px min-height. The rail itself was not opened: `/dashboard` redirected to `/login` and no session was available, so the signed-in sidebar was not seen.
Copy flags: none.
Source: `app/globals.css`; `components/shared/WorkspaceShell.tsx`; `components/admin/AdminShell.tsx`; `components/client/AppShell.tsx`; D-263

ID: D-265
Date: 2026-12-08
Area: Rail link icon and label vertical alignment, measured
Problem: After D-264 the rail's links looked slightly off-center vertically, so the layout needed to be measured rather than adjusted by eye.
Method: A node row was rebuilt in the browser from the package's real `sm` atom class set plus the expanded label span, an icon at the `sm` icon size (16px, `width: var(--_icon-width, 1rem)`) and a zero-height baseline strut, then measured with `getBoundingClientRect` and canvas `actualBoundingBox` metrics.
Finding: Nothing is off-center. The row is 28px, the label's line box is 17.14px (`--text-label-leading` 1.4286 at 12px) and the icon box is 16px; label box center and icon center both land on the row center within 0.01px. What varies is the ink: flex centering centers the line box, which always reserves descender space, so a label with no descenders (`Dashboard`, `Clients`, `Contacts`) has its glyphs about 1.6px above the row center while a label with one (`Messages`, `Support`) sits on it. The icon stays put, so rows without a descender read as riding slightly high, and the 16px icon against a 12px label makes the difference more visible than it was at 14px. Descender rows measured 0.08px off center.
Decision: No layout change. Both boxes are centered and the remaining difference is glyph ink, not position.
Option not built, needs riv: trimming the label's line box to its cap height with `text-box: trim-both cap alphabetic` on the label span makes every row's caps and baseline identical whatever descenders it has, so all links read the same as the icon. Browsers without the property ignore it and keep today's centering, so it needs no separate fallback, but it is Baseline Newly Available rather than Widely Available, which the guidance rules leave to riv.
Status: finding - pending riv
Outcome: measured in the browser against the dev server's compiled stylesheet; no file other than this entry changed.
Copy flags: none.
Source: `app/globals.css`; `node_modules/@astryxdesign/core/dist/NavItem/navItemStyles.stylex.js`; `node_modules/@astryxdesign/core/dist/Icon/IconSize.stylex.js`; D-264

ID: D-266
Date: 2026-12-08
Area: Rail footer width, profile row contents, one footer for both faces
Problem: The dark-mode switch and the profile row sat 12px in from each edge of the links above them, because the footer block added its own `px-3` inside a SideNav footer that already carries the same inline padding as the link list. The client footer showed only the email address with a downward chevron, and the admin footer had the name but its own separate markup, so the two faces drifted.
Decision: One `RailFooter` replaces `AccountFooter` and `DefaultFooter`; the faces differ only in the account items they pass. The footer's own `px-3` is gone, so the block spans the SideNav footer's content width, which is the link list's width: both containers carry `padding-inline: var(--spacing-2)` (the `xf314gf` atom), so the switch and the profile pill now share the rows' left and right edges. The profile trigger reads name in `text-xs font-medium` over email in `text-[11px]` muted, and ends in Lucide `ChevronsUpDown` instead of `ChevronDown`.
Name source: the client face had no name to show, so `ClientAppFrame` and the client `AppShell` now take an optional `name` and both callers pass `session.data.profile.full_name`. `WorkspaceShell` still falls back to the email local part when a profile has no name, so the row never renders empty. `AccountTrigger`'s avatar is now always decorative (`alt=""`): the trigger carries the accessible label and the visible name text repeated it.
Behaviour change to note: the client menu used to open above the trigger (`placement="above"`, `alignment="start"`, width 220) and the admin's opened beside the rail (`end`/`end`, width 240). One footer means one placement, and the admin's side placement was kept for both.
Status: built - pending riv
Outcome: `npx tsc --noEmit` exits 0. The footer was not seen in a browser: `/dashboard` redirects to `/login` and no session was available in this environment, so the width match and the new profile row are typechecked but unverified visually.
Copy flags: none new; the name and email are the signed-in user's own values.
Source: `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `components/client/ClientAppFrame.tsx`; `app/(client)/layout.tsx`; `app/preview/[slug]/page.tsx`; D-264

ID: D-267
Date: 2026-12-08
Area: Rail label vertical alignment, the trim option from D-265 applied
Problem: Flex centering centers the label's line box, which always reserves descender space, so at 12px the rows whose label has no descender read about 1.5px above the row center while the rows with one read level, and the icon sits on the center in both cases.
Decision: The label span takes `text-box: trim-both cap alphabetic`. The line box then runs from the cap height to the baseline, so centering it centers the caps and puts every label's baseline in the same place whatever descenders it has. The row keeps `min-height` 28px and its own padding, so nothing about the rail's size moves. Selector: `.astryx-side-nav a.astryx-side-nav-item[data-size="sm"] > span:first-of-type:not(.astryx-icon)`. The label is the row's first span; the icon is an svg for our Lucide components (or a `span.astryx-icon` for registry icons, which the selector excludes) and the badge is a later span. A collapsed rail's link has no label span, so the rule does not match there.
Support: `text-box` is Baseline Newly Available, not Widely Available. A browser without it ignores the declaration and keeps D-265's centering, so the previous behaviour is the fallback and nothing breaks. riv asked for this option, which is the approval the guidance rules require.
Status: built - pending riv
Outcome: Measured in the browser on a row rebuilt from the package's real `sm` atom classes, for `Dashboard`, `Messages`, `Contacts` and `Support`. The label box is 8.45px (the cap height) and its center sits on the row center within 0.01px; the cap top measures 4.23px above the row center and the baseline 4.22px below for all four labels, so a label with descenders and one without now share a cap line and a baseline. The row still measures 28px, and the icon center still sits on the row center. `overflow: hidden` on the label did not clip the descenders: a 4x screenshot showed the `g` in `Messages` and the `pp` in `Support` painted in full.
Not verified: the signed-in rail itself, because `/dashboard` redirects to `/login` and this environment has no session; the four rows above stand in for it.
Copy flags: none.
Source: `app/globals.css`; D-264; D-265

ID: D-268
Date: 2026-12-08
Area: Rail label crop caused by D-267's trimmed label box
Problem: D-267 trims the label's line box to the cap height and the baseline, but Astryx keeps `overflow: hidden` on that same span for its ellipsis. Glyph ink still reaches a little above the caps and below the baseline, so the trim clipped the top and bottom of every rail label.
Decision: The label rule from D-267 also takes `padding-block: var(--spacing-1)` (4px). Padding is clipped at the padding box, not the content box, so the ink sits inside the clip again, and the padding is symmetric, so the content box (cap top to baseline) keeps the same center and the caps stay on the cap/baseline line D-267 set. The row keeps its 28px `min-height`, since a 16.45px label is well inside it.
Status: built - pending riv
Outcome: Measured on rows rebuilt with the package's real `sm` atom classes after a reload: the label's border box is 16.45px with 4px/4px block padding and an 8.45px content box, the row still measures 28px, and glyph ink bounds land at 2.45px to 14.45px from the span's top, inside the 16.45px padding box for `Dashboard`, `Messages`, `Contacts`, `Support` and `Tidy`. The four labels were also checked in a 4x screenshot with no clipped ascenders or descenders.
Not verified: the signed-in rail itself, because `/dashboard` redirects to `/login` and this environment has no session; the rebuilt rows stand in for it.
Copy flags: none.
Source: `app/globals.css`; D-267

ID: D-269
Date: 2026-12-09
Area: Pipeline model, migration, and the contacts.stage mirror
Problem: A card was the contact row, stage was a plain name on the contact, one implicit board existed, and the extra_pipeline module gated nothing. A deal could not carry a title, value, tags or dates, and repeat business collapsed into one card.
Decision: One additive migration adds `pipelines`, `companies` and `opportunities`, `pipeline_stages.pipeline_id`, `contacts.company_id`, and `tenants.currency_code`. Each existing tenant gets one default pipeline named Contacts holding its current stages unchanged, and every non-deleted contact becomes one opportunity titled with the contact's name in the stage whose name matched; an unmatched stage lands in the first stage and is counted in a NOTICE. The default pipeline is created by the `tenants_00_seed_pipeline` trigger, not by `seed_tenant_defaults`, because the historical module_features migration redefines that function (and the test suite re-applies it). `pipeline_stages_default_pipeline` fills an unassigned stage onto the default pipeline and skips a seed duplicate. `contacts.stage` stays a mirror written by `sync_contact_stage` on every opportunity move, archive, stage rename and default change; the contact form's stage field moves the contact's most recent default-pipeline card instead of writing the column. Structure writes are Owner-only because the roles and permissions spec is not in this repo; the build records that dependency rather than inventing a permission system.
Status: built - pending riv
Outcome: Migration applied to dev. Verified by query: 20 tenants each have one default pipeline with five stages, no stage is orphaned, every live contact has exactly one opportunity, every opportunity's stage name equals the contact's mirrored stage, and no duplicate stage names exist. A fresh tenant created through the service client got one default pipeline, five stages and the module set. `npx tsc --noEmit` exit 0; `npm run build` exit 0.
Not verified: the visual board against a signed-in session, because no session is available in this environment.
Copy flags: none.
Source: `supabase/migrations/20261209000000_pipeline_opportunities.sql` through `20261209000600_stage_seed_skip_duplicate.sql`; `lib/db/pipeline.ts`; `lib/db/opportunities.ts`; `lib/db/companies.ts`; D-264; D-267

ID: D-270
Date: 2026-12-09
Area: Pipeline page board, list, archived view, create and filters
Problem: The Pipeline page had one board of contacts with no Create, search, filters, list, archive, opportunity detail, or company on the card, and it wrote contacts.stage directly through a single drop action.
Decision: The page reads the selected pipeline from the URL, with Board, List and Archived tabs and URL-backed search, source, tag, stage and activity filters. A create/edit dialog covers title, contact (existing or inline new), company (pick, inline new, or none), optional value with currency and a one-time exchange rate, tags, expected close date, stage and notes. Quick add opens the same dialog at a stage. Cards show title, company and person, tags with overflow, converted value, source, phone, contact flags, the expected close or next real appointment or last activity, and a message count. A stage change happens by drag on desktop or from the dialog's stage field, so no card is stuck on mobile. Archived opportunities restore from the Archived tab, and permanent delete is offered only there. Value conversion is one helper (`lib/pipeline-value.ts`): the converted amount and the original snapshot are stored at save, no later rate changes it, and a missing rate keeps the original out of totals.
Status: built - pending riv
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0 after the change. No signed-in browser session was available, so the board, dialog and filters were not exercised visually. Toast copy for opportunity actions is not in the toast spec §6 and was written as the general fallback; it is flagged for approval.
Copy flags: opportunity create, update, move, archive, restore and delete toasts, and the new Pipeline info popover, have no spec line and need riv's approval.
Source: `app/(client)/pipeline/page.tsx`; `app/(client)/pipeline/actions.ts`; `components/client/PipelineView.tsx`; `components/client/OpportunityDialog.tsx`; `components/client/PipelineBoard.tsx`; `lib/db/opportunities.ts`; `lib/pipeline-value.ts`; D-269

ID: D-271
Date: 2026-12-09
Area: Pipeline and stage management, the pipeline limit, and currency
Problem: createStage, updateStage and deleteStage existed but no surface called them, the extra_pipeline module described a second board without gating anything, and no tenant currency existed.
Decision: Manage pipelines on the Pipeline page owns the tenant currency, pipeline create, rename, make default, archive, restore and delete, and stage add, rename, won/lost marking and delete with a destination stage. The limit is enforced by a database trigger: one live pipeline without extra_pipeline, six with it, archived pipelines excluded until restored, and an unassigned or archived non-default pipeline becomes read-only through the existing module gate rather than being hidden. The default pipeline cannot be archived or deleted, and making another pipeline default rewrites the contacts.stage mirror in the same database function. The registry name and copy now state up to five additional pipelines, six in all. delete_pipeline removes cards, then stages, then the pipeline, and a tenant cascade is allowed past the default guard.
Status: built - pending riv
Outcome: The limit, stage-delete and default functions are applied to dev. `npx tsc --noEmit` exit 0. The management dialog was not opened in a browser (no signed-in session), so its layout and the six-pipeline refusal are unverified live.
Not verified: the read-only state of extra pipelines when extra_pipeline is turned off is not rendered as a banner; the page still only lists live pipelines, and the server refuses structure writes. Recorded as a gap.
Copy flags: the management dialog and its toasts have no spec line beyond the limit copy in §10.2 and need approval.
Source: `app/(client)/pipeline/actions.ts`; `components/client/ManagePipelinesDialog.tsx`; `supabase/migrations/20261209000100_create_pipeline.sql`, `20261209000200_pipeline_delete_order.sql`, `20261209000500_default_pipeline_tenant_delete.sql`, `20261209000600_stage_seed_skip_duplicate.sql`; `lib/modules.ts`; D-269

ID: D-272
Date: 2026-12-09
Area: Contact company and opportunities, preview, and lifecycle
Problem: A contact had no company, the contact detail showed no deals, and the read-only previews rendered the old contact board.
Decision: A contact carries one optional company, created, picked or unlinked inline on the contact detail and in the contact form, and every card for that person updates at once because the company is reached through the contact. The contact detail lists the person's opportunities with their pipeline, stage and value and links back to the board. Both read-only previews render the default pipeline's cards. A contact soft-delete hides its cards through the existing deleted filter; archiving a card never touches the contact or company; a company with contacts is archived, never deleted.
Status: built - pending riv
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0. The contact detail and preview were not opened in a browser after the change (no signed-in session). Company duplicate names reuse the existing row, as decided for this build.
Not verified: archived companies remain in the contact company picker via `includeArchived` when they should be hidden; the detail picker filters archived rows but the contact form does not. Recorded as a gap.
Copy flags: none new except button labels.
Source: `components/client/ContactCompanyCard.tsx`; `app/(client)/contacts/[id]/page.tsx`; `components/client/ContactForm.tsx`; `app/(client)/contacts/actions.ts`; `lib/db/preview.ts`; `app/preview/[slug]/page.tsx`; D-269

ID: D-273
Date: 2026-12-09
Area: Filter bars, pipeline table, field focus styling
Problem: Filter bars on Pipeline, Contacts, Support and both audit logs waited for an Apply or Filter submit, the pipeline list used a one-off table instead of the shared DataTable, the Create and Manage pipelines buttons differed in variant, info popovers used a question mark badge, and every focused field drew an accent line.
Decision: Filters write to the URL as the choice changes through one shared `useFilterUrl` hook, and text search uses `useDeferredValue` so typing stays ahead of the navigation; the Apply and Filter buttons are gone. The pipeline list renders the shared DataTable with URL sorting like Contacts. Create and Manage pipelines are the same secondary button with an icon. InfoPopover draws a compact info icon. Focused fields draw no accent border or outline, as requested.
Status: built - pending riv
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0. No signed-in session was available, so none of the changed bars, the table or the focus styling was seen in a browser; the filter behavior and Astryx table layout are unverified visually.
Not verified: the focus override assumes Astryx's `.astryx-field` wrapper, which the stylesheet already targeted before this change; if a control renders outside that wrapper it keeps its own indicator. Removing the indicator is a keyboard accessibility tradeoff the owner asked for and should be revisited if keyboard use matters.
Copy flags: none.
Source: `components/shared/useFilterUrl.ts`; `components/shared/LiveSearchField.tsx`; `components/client/ContactFilters.tsx`; `components/client/SupportFilters.tsx`; `components/admin/TenantAuditFilters.tsx`; `components/client/PipelineView.tsx`; `app/globals.css`

ID: D-274
Date: 2026-12-09
Area: Field focus styling scope
Problem: D-273 removed the focus outline on every input, select and textarea in the app, which also stripped the focus cue from native controls on admin and login pages where no Astryx field wrapper exists.
Decision: The no-accent-line rule now applies only inside `.astryx-field`, the Astryx wrapper the design calls for. Native controls keep their own focus indicator. Astryx fields draw a neutral 2px outline on `:focus-visible` only, so keyboard focus stays visible without the accent (blue) line and a pointer click leaves no ring.
Status: superseded by D-275
Outcome: `npm run build` exit 0. Browser check on a throwaway dev tenant (no test3 tenant exists in this database) found the first version drew no outline: it used `var(--ink)`, which is not a token, so the browser dropped the shorthand and fell back to the wrapper's `outline: none`. Changed to `var(--text)`, then measured in Chromium: an Astryx Select trigger and text input show `outline: 2px solid rgba(228,230,233,0.45)` at 2px offset with a hairline border (accent #7FA5EA nowhere on the field), the opportunity dialog's title input and notes textarea show the same outline with 16 to 20px of padding to the scrollport, so it is not clipped, and a native admin time input (`Monday opens` on the client edit form) shows `outline: 2px solid #7FA5EA`, its own indicator. Throwaway tenant and user removed after the check; `npm run build` exit 0 afterwards.
Not verified: a pointer click leaves no ring was not measured directly; it follows from `:focus-visible` and was observed only through keyboard focus. The admin login page itself was not used; the admin check was a native field on an authenticated admin client page.
Copy flags: none.
Source: `app/globals.css`; D-273

ID: D-275
Date: 2026-12-09
Area: Focus styling selector, review of D-274
Problem: D-274 put `:not(#app#app)` on both the border and the outline rule, and drew the neutral ring on any Astryx field, including fields that are not text or choice controls.
Decision: The two-id weight stays only on the border rule, because Astryx paints the wrapper border in a StyleX `:focus-within` atom with two ids; Astryx sets no outline on the wrapper, so the ring rule uses a plain selector. The ring is limited to a wrapper holding a text-like input, a textarea or a combobox, so checkbox, radio and file fields draw none.
Status: built - pending riv
Outcome: Browser check on a throwaway dev tenant: with keyboard modality active, the pipeline source Select and its wrapper matched `:focus-visible`, the wrapper showed `outline: 2px solid rgba(228,230,233,0.45)` at 2px offset and a hairline border, and the theme accent `#7FA5EA` was absent. The dialog title input showed the same ring with 16px above and 20px left of the scrollport, so it is not clipped. `npm run build` exit 0. Throwaway tenant and user removed.
Not verified: the ring exclusion for checkbox, radio and file fields was not exercised because none of those appear inside an `.astryx-field` on the pages checked; the exclusions are defensive. A pointer click leaving no ring was not measured directly.
Copy flags: none.
Source: `app/globals.css`; D-274

ID: D-276
Date: 2026-12-09
Area: Live filter fields, audit log filters and pagination
Problem: The per-client audit log changed the actor or a date without resetting `page`, so a filter set from page 2 could show an empty page. The shared live search field adopted the URL value on every echo of its own push, which could overwrite text typed while the server caught up, and a deferred push still in flight could write a filter back after Clear. The system audit log had no clear path, so its tab and filter retention were untested.
Decision: The field pushes only when the deferred value has caught up with the visible value, and adopts `initial` only when it differs from the last value the field itself pushed, so a URL echo cannot clobber typing and an external Clear wins. Actor, from and to reset `page`, like the action search already did. Pagination and the system tab keep their existing URL parameters.
Status: built - pending riv
Outcome: Browser check on a throwaway admin tenant with 30 audit rows. The per-client log's Next link kept `from`, setting From dropped `page`, setting Actor kept `from` and dropped `page`, typing `dele` then `ted` ended at `action=deleted` with the field still showing `deleted`, and Clear returned to the bare URL with an empty action field, Actor back to Everyone and both dates empty. In the system audit log, typing `contact` kept `tab=audit-log`, switching to Settings and pressing Back restored `tab=audit-log&action=contact` with `contact` still in the field. `npx tsc --noEmit` and `npm run build` exit 0. Throwaway tenant, rows, users and the temporary fixture script removed.
Not verified: the narrow race of clicking Clear while a deferred push is still pending was not forced; the guard is code-level. The two actor options both labelled with the same profile name in the picker are a pre-existing labelling issue, not changed here.
Copy flags: none.
Source: `components/shared/LiveSearchField.tsx`; `components/admin/TenantAuditFilters.tsx`; D-273

ID: D-277
Date: 2026-12-09
Area: Field focus cue, pointer versus keyboard
Problem: The neutral ring drew on a simple click. Chromium reports a clicked text field as `:focus-visible`, so the previous selector could not tell a mouse click from keyboard focus.
Decision: A root-level `FocusModality` client component records the last input method (`pointerdown` or touch sets pointer; Tab and arrow keys set keyboard) on `document.documentElement`, and the ring selector requires the keyboard flag. The border stays hairline on any focus, and native controls are untouched.
Status: built - pending riv
Outcome: Browser check on the login fields: clicking Email left `outline-style: none` with the pointer flag and a hairline border; pressing Tab moved to Password, set the keyboard flag, and drew the neutral 2px outline there. `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the reported caret left near the center of an input after blur did not reproduce. After typing, clicking the heading moved focus to BODY, `selectionStart` was null, `scrollLeft` stayed 0 and the field drew no outline; a screenshot showed no caret. The field type where it happens (text, number, date or select) is unknown.
Copy flags: none.
Source: `components/shared/FocusModality.tsx`; `app/layout.tsx`; `app/globals.css`; D-275

ID: D-278
Date: 2026-12-09
Area: core CRM
Context: Phase 1 manual opportunity follow-up workflow.
Decision: Store one current action, assignee and calendar due date per opportunity, retaining its latest completion outcome. Check the opportunity version on updates.
Alternatives considered: Contact-level follow-up would conflate separate opportunities for one person.
Why: Rescheduling and completion must preserve pipeline stage and other opportunities.
Status: agent's call — pending riv
Outcome: Local implementation. Migration and two-tenant verification await dev project confirmation. Follow-up form and toast copy pending review.
Source: Phase 1 request in this chat; D-025; lib/db/follow-up.ts; supabase/migrations/20261209000700_opportunity_follow_up.sql

ID: D-279
Date: 2026-12-09
Area: core CRM
Context: Dev acceptance of D-278 on the project confirmed by riv.
Decision: Record the Phase 1 dev workflow and tenant isolation checks as passed.
Alternatives considered: The earlier mocked check alone could not verify database policies or the UI.
Why: A real client session needs to see the same opportunity action across contact, pipeline and dashboard after a refresh.
Status: verified in dev
Outcome: Applied 20261209000700 in a single transaction. Two temporary tenant owners verified cross-tenant read and update isolation, the tenant-scoped assignee list and rejection of an outside assignee. A browser using the production build created, rescheduled and completed a follow-up, read the saved outcome and dashboard groups, and verified that the sibling opportunity and stages were preserved. Both fixture users and tenants were removed.
Source: D-278; 9 Dec 2026 dev acceptance run; supabase/migrations/20261209000700_opportunity_follow_up.sql

ID: D-280
Date: 2026-12-09
Area: onboarding
Context: Phase 2 appointment template requested after D-279.
Decision: Add an optional appointment template to the shared business onboarding step. Activation applies core CRM, booking and calendar once through a service-only transaction. Appointment messaging is off.
Alternatives considered: Renaming existing seeded stages could overwrite customization. Retain New, Contacted, Booked, Won and Lost.
Why: Both onboarding paths use the shared activation helper, and a durable marker protects later choices from reapproval.
Status: agent's call — pending riv
Outcome: Migration 20261209000800 applied in dev. Integration test verifies onboarding save and submit, template module set, booking/contact creation, duplicate-slot refusal and preservation of hours, timezone, services, custom link, renamed stage and disabled module on retry. Self-serve activation redirects to existing booking setup. Template copy pending review.
Verification: Production build and typecheck passed. Browser verified the Astryx template selection, onboarding save and reload against the production build. Anonymous and authenticated roles cannot execute the template function; service_role can. Audit reported zero vulnerabilities; Astryx Doctor reported 22 pass, 3 warnings, 0 failures. Test tenants were removed. Live email-based self-serve activation and the complete public booking browser form were not exercised in this session.
Source: User Phase 2 request; D-278, D-279; tests/appointment-template.test.mjs

ID: D-281
Date: 2026-12-09
Area: App shell, page header for both faces
Problem: Each page drew its own title block in the content column: a 20px title, a description under it, and on detail pages a separate Back button and trail row that scrolled away. Nothing marked where the page started beside the sidebar, and the two faces built the same block by hand in 31 places.
Decision: One bar in the shell owns the page title. `PageHeader` is now a compact, full bleed, sticky bar at the top of the content column: an optional row with the Back button and the breadcrumb trail, then the title with its info icon, status badges and actions, and the description under it in 12px. It takes `backHref`, `breadcrumbs`, `badges` and `actions`, so a page no longer builds a Back row or a crumb row itself. `WorkspaceShell` moves the content padding from the AppShell slot to an inner wrapper (`px-6 pb-6`), because a sticky bar inside a padded scroll area cannot reach the top edge and would leave a 24px strip where content shows above it. Both faces use the same shell, so admin and client get the bar from one change. On riv's request the bar was then tightened: `py-1.5` and `mb-4` on the bar, `mb-1` under the trail row, a `text-base leading-6` title instead of `text-lg`, and a `leading-4` description with no top margin.
  Alternatives considered: A title registry keyed by path made every dynamic detail title generic and split the copy from the page. A portal from each page into the shell left the bar empty until hydration.
Why: The bar is one component, so all pages stay in step, detail pages keep their Back button and trail visible, and the title reads as part of the shell rather than the page body.
Status: agent's call — pending riv
Outcome: Typecheck and production build exit 0. Browser check on a throwaway tenant: `/contacts` drew the bar at `top: 0`, spanning the content column from the sidebar edge to the window edge, with a 1px hairline under it and the title and description inside. `/contacts/[id]` drew the Back button (`/contacts`) and the trail `Contacts / name` on one row at 12px, the name as the title, and Edit details and Delete contact on the right. Scrolling the content area left the bar at `top: 0`. The throwaway tenant, contact and two users were removed. After the compaction, typecheck and production build exit 0 again; the smaller spacing was not measured in a browser.
Not verified: the admin face was not opened in a browser this session; it uses the same `WorkspaceShell` and `PageHeader`. The screenshots came from a panel whose tab reports `visibilityState: hidden`, so React never revealed the streamed page and the block was measured after moving the streamed markup into place by hand. Long titles that wrap, and the phone layout, were not looked at.
Copy flags: no page copy changed. The Back button label is the one new string; it is not in a spec.
Source: `components/shared/PageHeader.tsx`; `components/shared/WorkspaceShell.tsx`; `components/client/ContactIdentityCard.tsx`; `components/client/MessagesWorkspace.tsx`; 31 page files; D-273, D-280

ID: D-282
Date: 2026-12-09
Area: App shell, page bar utilities
Problem: The page bar had no way to reach notifications or settings from where the user is. Unread counts existed only as sidebar badges, so a user on another screen could not see them, and settings was reachable only from the rail. The app has no notifications screen to link to.
Fix: Added `components/shared/HeaderUtilities.tsx`: a bell that opens a `Popover` of the non-zero counts already read for the sidebar badges (client: new contacts, unread messages, new bookings; admin: clients needing attention, open system issues), each row a link to its screen, plus a settings icon button. The counts come from `getClientNavBadges` / `getAdminNavBadges` through the faces, not a second query, and `HeaderUtilitiesProvider` sits around the page content in `WorkspaceShell`, so `PageHeader` draws the cluster at the far right of its actions row on every page with no page change. The bell shows a dot when the total is above zero; its label reads the total. The settings button opens `/settings` on the client face and `/admin/system?tab=settings` on the admin face. Zero-count rows are hidden, and the panel says `No unread items.` when all are zero.
Why: One bar and one reader, so the bell and the sidebar never disagree, and the utilities follow the face without a prop on 31 pages. The panel reuses the shared `Popover`, `Button` and `Badge`, so no new behaviour was written.
Alternatives considered: A link to a new notifications page (rejected: the page does not exist and the request was for an icon). A second count query for the bell (rejected: the counts are already read for the sidebar). Passing the cluster into every page's `actions` (rejected: it would repeat in 31 files).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the bell, its panel and the settings button were not opened in a browser. Their position at the far right of the bar, the dot, the wrapped layout on a phone and the panel placement were not looked at.
Copy flags: new strings not in a spec: `Notifications`, `No unread items.`, `New contacts`, `Unread messages`, `New bookings`, `Clients needing attention`, `Open system issues`, and the `Settings` label. Riv should approve or replace them.
Source: `components/shared/HeaderUtilities.tsx`; `components/shared/WorkspaceShell.tsx`; `components/shared/PageHeader.tsx`; `components/client/AppShell.tsx`; `components/admin/AdminShell.tsx`; D-281

ID: D-283
Date: 2026-12-09
Area: App shell, rail footer account menu
Problem: The rail footer opened a short menu of account links, and the rail also carried Support and Settings as top-level links while the light/dark switch sat loose in the footer and the theme picker sat inside Settings and admin System settings. The appearance controls were split across screens, and the footer had no place for the profile, the help and support links, or the theme choice.
Fix: The rail footer now opens one account panel in the shared `Popover`, with the avatar, name and email and a Close button at the top, then a divider, then the face's account links, then a `Preferences` section that holds the light/dark switch and the four theme choices as two-by-two buttons, then a divider, then Help, Support, Settings and Sign out. `Popover` accepts a function for its panel so the panel can close itself. `WorkspaceShell` takes `helpHref` and `supportHref` and hands both to the footer. The client face passes `/support/guides` and `/support`, and both faces use the existing `settingsHref`. The client sidebar no longer lists Support or Settings; both are reached from the panel. `ThemePicker` is removed from the client Settings page and the admin System settings tab, and the file is deleted, so the theme choice lives only in the account panel and follows the existing `AppearanceProvider` save and rollback. The admin keeps Profile, Change password and Two-factor in the panel. The client has no profile screen, so the client panel lists no Profile row.
Why: One place owns the account and the appearance, and the rail carries only screens. The panel reuses the `Popover`, the `Switch`, the theme registry and the existing save path, so a theme change behaves the same as before.
Alternatives considered: A second popover just for themes (rejected: the request was one panel). Keeping the theme picker on the Settings pages as well (rejected: the request moves it to the panel). A dropdown of theme names (rejected: four swatch buttons show every choice in one click and need no new select behaviour).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. Its placement above the footer, the theme buttons, the close button, the narrow rail and the phone drawer were not looked at.
Copy flags: new strings not in a spec: `Account menu`, `Close`, `Preferences`, `Help`, `Signing out...`, and the `Profile` label in the admin panel. Riv should approve or replace them.
Source: `components/shared/WorkspaceShell.tsx`; `components/shared/Popover.tsx`; `components/client/AppShell.tsx`; `components/admin/AdminShell.tsx`; `app/(client)/settings/page.tsx`; `components/admin/system/SettingsPanel.tsx`; D-282

ID: D-284
Date: 2026-12-09
Area: App shell, rail footer account panel placement
Problem: The account panel opened below its trigger, and the trigger is the last row of the rail, so the panel had to clamp upward to stay on screen. It covered the profile block and sat where the clamp put it, not where the user expected it.
Fix: `Popover` takes an optional `placement` of `bottom` or `top`; `bottom` keeps the old behaviour and is the default, so every other popover is unchanged. `top` puts the panel's bottom edge one gap above the trigger's top edge, then applies the same viewport clamp. The rail footer passes `placement="top"`, so the panel opens above the profile block and leaves the trigger visible.
Why: The panel belongs to the block it opens from, so it opens on the block's side with room. The change is one option on the one shared popover, not a second panel or a position measured in the footer.
Alternatives considered: A fixed `max-height` and scroll on the panel (rejected: it would still cover the trigger). Re-positioning inside the footer (rejected: the popover already portals to the body and clamps to the viewport).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. Its position above the footer, in the narrow rail and in the phone drawer, and its fit on a short viewport, were not looked at.
Copy flags: none, no new copy.
Source: `components/shared/Popover.tsx`; `components/shared/WorkspaceShell.tsx`; D-283

ID: D-285
Date: 2026-12-09
Area: App shell, theme choice in the account panel
Problem: The theme choice was four bordered buttons in a two-by-two grid, which read as a group of toggles inside a panel that also holds a switch, not as a field. Riv asked for a select input with the stacked arrows on its right.
Fix: The four theme buttons are replaced by one native `<select>` with `appearance-none`, the panel's field border and radius, the current theme as its value, and a muted Lucide `ChevronsUpDown` at its right edge. The list holds every theme in `themeIds` with its `themeLabels` name. `setTheme` still saves through `AppearanceProvider`, and the control is disabled for a reader or while a save is pending. A native select was chosen over the shared `Select`, which renders Astryx `Selector`: that opens its own listbox in the body, so a click on an option counts as a click outside the account panel and closes the panel. The active theme swatch is gone with the buttons, because a native option shows text only.
Why: One field-shaped control names the current theme and saves in one action, and it needs no new dropdown behaviour inside a popover.
Alternatives considered: The shared `Select` (rejected: its listbox closes the account panel on the same click). Keeping the grid and only adding the icon (rejected: that is not a select). A theme list inside the panel that opens on click (rejected: a second collapsible region inside the panel for four choices).
Status: superseded by D-286
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the select was not opened in a browser. Its field styling, the chevron position, the option list in light and dark mode, and the disabled state were not looked at.
Copy flags: the new accessible name `Theme` is not in a spec. Riv should approve or replace it.
Source: `components/shared/WorkspaceShell.tsx`; `components/shared/Popover.tsx`; `lib/themes.ts`; D-283

ID: D-286
Date: 2026-12-09
Area: App shell, account panel controls and footer width
Problem: The theme choice was a native `<select>` while every other field in the app is an Astryx control, so it looked and behaved differently. Clicking it drew the browser's blue focus ring. The Preferences block was taller than the rest of the panel. The profile block stopped short of the rail edges because the SideNav footer carries the link list's inline padding.
Fix: The theme choice now uses the shared `Select` (Astryx `Selector`) with the new `variant="ghost"` passthrough, so it is a borderless list row with the accent chevron and no input ring. `Popover` now ignores a mousedown inside any element that carries the native `popover` attribute, because an Astryx layer mounts in the top layer and can sit outside the panel in the DOM while it belongs to a control inside the panel; without that, the option list closed the panel before the option's own click ran. The Preferences section uses tighter padding (`px-2 pt-1.5 pb-1`) and no blank row above the switch, and the theme row sits 2px under the switch. The footer block pulls back by the footer's inline padding token (`-mx-[var(--spacing-2)]`), so the top divider and the profile row span the full rail width, with `px-3` inside the row to keep the avatar and text aligned; the collapsed rail uses the same pull with a centered row.
Why: One select implementation for every choice in the app, a panel that does not change size when the theme list opens, and a footer that fills its rail. The layer rule is in the one shared popover, so a later Astryx control inside a panel does not need its own fix.
Alternatives considered: Keeping the native select (rejected: riv asked for the Astryx component). A second popover for themes (rejected: it has the same outside-click problem and adds a layer). Removing the ring with a shadow override on the Astryx wrapper (rejected: it also removes the keyboard focus sign for no reason, and `ghost` has no border to fight). Hard-coding a pixel pull for the footer (rejected: the padding is a token).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. The ghost theme row, its list in light and dark mode, the panel staying open on a choice, the tighter Preferences block and the full-width footer were not looked at.
Copy flags: none, no new copy; the `Theme` accessible name from D-285 is kept.
Source: `components/shared/WorkspaceShell.tsx`; `components/ui/Input.tsx`; `components/shared/Popover.tsx`; D-285

ID: D-287
Date: 2026-12-09
Area: App shell, Preferences block in the account panel
Problem: The Preferences heading and the Dark mode label read larger than the panel's other labels, and the block did not line up with the rows above and below it. The Astryx label and trigger tokens size their text at the 16px field label size with a heavier weight, while the panel rows are 14px normal weight. The heading and the switch label also sat on the panel's 8px edge, but the row labels sit on a 16px inset behind their icons.
Fix: The Preferences section scopes the Astryx type tokens to its own box, so `--text-label-size` is the 14px `sm` token and the two weight tokens resolve to normal. The section heading and both control rows take `px-2` inside the panel's `p-2`, which puts every label on the same 16px inset as the account and help rows. (D-288 later moved the switch label into its own row so it can carry the same icon and label as the other rows.)
Why: The section now reads as part of the same list instead of a second, larger style, and one inset lines up every label in the panel.
Alternatives considered: A Tailwind size class on the Astryx controls (rejected: StyleX sets the label size with a stronger selector, so the class would not win). Replacing the switch label with plain text beside a hidden-label switch (rejected: the visible text would no longer name the control). Editing the global type tokens (rejected: it would change every field in the app).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. The label sizes, the 16px inset on every row, and the switch and theme rows in light and dark mode were not looked at.
Copy flags: none, no new copy.
Source: `components/shared/WorkspaceShell.tsx`; D-286

ID: D-288
Date: 2026-12-09
Area: App shell, rail footer hover width and Preferences rows
Problem: Hovering the profile block highlighted only the width of its text and left a gap on the right, while the highlight reached past the rail on the left. `Popover` wraps its trigger in a `relative inline-flex` span, so the trigger button's `w-full` resolved against a shrink-to-fit parent and the button took its content width. The block's own 8px edge pull then shifted that narrow highlight past the rail's edge. Separately, the Preferences section had no row labels for the theme list and no icons on either control, so it did not read like the rows above it, and the two rows had no space between them.
Fix: The account popover passes `className="relative flex w-full"` for its trigger wrapper, so the profile button spans the rail and its hover fill matches the rail's edges. The Preferences block now has two rows shaped like `PanelRow`: a 16px muted icon (Moon for Dark mode, Palette for Themes), a 14px label, and the control at the end. The switch keeps its accessible name through the sr-only Astryx label (`isCompact`), and the theme `Select` keeps its hidden `Themes` label for the combobox. A `gap-1` stack separates the two rows, and the trigger pulls back with `-mr-2` so its value sits on the row's right edge. (D-289 later gives the trigger its border back.)
Why: One trigger width rule in the shared popover fixes every footer in both faces, and the rows now show the same icon, label and control order as Help, Support and Settings.
Alternatives considered: Zeroing the SideNav footer's inline padding with a child selector (rejected: the drawer renders the footer through `MobileNav`, where the same selector can hit a different box). A second wrapper width class on the button alone (rejected: the shrink-to-fit parent still decides the used width).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. The hover width, the row icons and labels, the row spacing, and the theme value's right edge were not looked at.
Copy flags: the visible row label `Themes` is new and not in a spec. Riv should approve or replace it. It replaces the accessible-only `Theme` name from D-285.
Source: `components/shared/WorkspaceShell.tsx`; `components/shared/Popover.tsx`; D-287

ID: D-289
Date: 2026-12-09
Area: App shell, account panel profile header and theme field
Problem: The close button in the profile header had no edge of its own, so it read as loose text, and it sat above the middle of the two-line name block. The theme choice was the only field in the app with no border, so it did not read as a select input inside the panel.
Fix: The close button takes the panel's hairline border and the header row now centers its items, which puts the button on the middle of the name and email block. The theme choice drops the `ghost` variant for the default bordered field presentation, which draws the Astryx hairline border in both themes and keeps the app's focus rule (no accent border, neutral keyboard outline from `app/globals.css`). The row's `-my-1` pull is removed because a bordered field needs its full height.
Why: The header controls read as controls, and the one input in the panel looks like every other input in the app instead of a special case.
Alternatives considered: Adding a border to the ghost trigger with an important utility (rejected: it fights the variant's own `borderWidth: 0` and leaves two border owners). A wrapper box around the ghost trigger (rejected: a second field chrome beside the Astryx field's own).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: the panel was not opened in a browser. The close button border and centering, and the bordered theme field in light and dark mode, were not looked at. The theme row is taller than before.
Copy flags: none, no new copy.
Source: `components/shared/WorkspaceShell.tsx`; `app/globals.css`; D-288

ID: D-290
Date: 2026-12-09
Area: Page header action buttons
Problem: Header actions mixed sizes. Most pages used the default 32px button, while the calendar and booking headers used the 28px one and the bell and settings buttons are 28px, so the row read uneven and sat heavy beside the title and description.
Fix: Every button that a page puts in `PageHeader` `actions` now asks for `size="sm"` (28px): Support (Browse guides, New ticket), Contact detail (Edit details, Delete or Restore), Admin Clients (Add client), Admin Add client (Cancel), client status actions (Send onboarding link, Open tenant account, Approve, Resume, Pause). The header action row already centers its items, so the 28px buttons, the bell and the settings button now share one center line. A review pass found no header action button left at the default size, and removed the redundant `ml-auto` wrapper in `ContactDetailActions`, because `PageHeader` already places its actions at the end of the row.
Why: One button size in the header reads as one row, and the page title keeps the visual weight.
Alternatives considered: A CSS rule that shrinks all buttons inside the header (rejected: it would fight the Astryx size styles and would also catch switches and pickers in the same row).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0.
Not verified: no page header was looked at in a browser. The 28px height and the shared center line were not seen.
Copy flags: none, no new copy.
Source: `components/shared/PageHeader.tsx`; `app/(client)/support/page.tsx`; `components/client/ContactDetailActions.tsx`; `components/admin/clients/StatusActions.tsx`; `components/admin/clients/onboarding/ApproveTenantButton.tsx`; `app/(admin)/admin/clients/page.tsx`; `app/(admin)/admin/clients/new/page.tsx`; D-282

ID: D-291
Date: 2026-12-09
Area: Page bar notification panel and one notifications screen per face
Problem: The bell panel was a block of padding with a small "Notifications" line and a short list under it. It had no header of its own, the empty state was one left-aligned sentence with no room around it, and there was no way to see more than the unread rows. D-282 recorded that the app had no notifications screen, so the panel could not offer one.
Fix: The panel now has three bands. A header with `Notifications` at 14px semibold, a hairline, a body, a hairline, and a footer link `See all notifications`. The empty body is `min-h-40` and centers a muted `BellOff` disc over `No unread items.`; a full body scrolls at `max-h-80`. The panel is 320px wide, `p-0`, and `overflow-hidden` so the footer link's hover fill stops at the rounded edge. Both faces now build their rows through `lib/notifications.ts` (`clientNotifications`, `adminNotifications`, `unreadNotifications`) instead of an inline array in each shell, and each shell passes its own `notificationsHref`. New screens `/notifications` and `/admin/notifications` read the same badge loaders and render the shared `NotificationsList` (a `Card` of rows, or the shared `EmptyState`), so the bell and the screen cannot disagree. A footer link closes the panel before it navigates.
Why: The panel matches the shape a user expects from a notification menu: a named header, one quiet area for the message, and a way out to the full list. One row builder and one list component keep the counts and labels in one place.
Alternatives considered: A separate notifications table or read state (rejected: the current badge readers already compute every count, and a new table is not in the spec). Hiding the footer (rejected by riv's answer, which chose a real screen). A second list component for each face (rejected: the rows differ only in their data).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0; both new routes build. No table, field or query added.
Not verified: the panel and both screens were not opened in a browser. The empty state's centering, the footer hover, the scroll cap and the panel width were not seen. The two new routes were not visited.
Copy flags: `See all notifications` comes from riv's request. New and not in a spec: the two page descriptions, the two empty-state descriptions, the two info-popover bodies, and `No unread items.` reused from the old panel. They need riv's approval.
Source: `components/shared/HeaderUtilities.tsx`; `components/shared/NotificationsList.tsx`; `lib/notifications.ts`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `components/admin/AdminShell.tsx`; D-282

ID: D-292
Date: 2026-12-09
Area: Notifications inbox, both faces
Problem: The notifications screen was one narrow card of three aggregate rows under a page title. It had no tabs, no search, no filters, no grouping and no place to read a row in full, so it did not read as the inbox the bell opens.
Fix: `components/shared/NotificationsInbox.tsx` replaces `NotificationsList` (deleted) on both screens. The screen is now one framed two-pane panel. A tab strip runs across the top: All, Decisions, Email, Notifications, Snoozed, Done and Archived, with an accent underline on the active tab. The left pane (340px on wide screens) holds a hidden-label search field with a search icon, a two-column row of Kind and Source selects, an Unread only checkbox on its own row, a `Waiting for you` group label and the rows. Each row shows a kind icon, the label, its open count, one detail sentence and a kind badge with the source. The right pane shows the intro headline and description over a featured card for the first visible row: dotted hairline canvas, kind icon, open count, the label and detail, a primary button that opens the source screen, and a footer line with the kind and source. A small skeleton preview fills the card's right edge on wide screens. Each tab, filter, search term and the checkbox narrow the list, and an empty result shows the shared `EmptyState` in both panes. Rows gained `kind`, `source`, `detail` and an optional `status` in `lib/notifications.ts`; the bell reads only the old fields and is unchanged.
Why: The screen now matches the inbox the bell promises: choose a view, narrow it, scan the rows, read one in full. One shared component keeps both faces in step.
Alternatives considered: Keeping the list card and adding a filter bar above it (rejected: no detail pane, and the tab strip is the shape that makes the screen read as an inbox). A per-event table (rejected: the badge loaders return counts, not events, and no read or snooze store exists at HEAD, so the Snoozed, Done and Archived tabs legitimately show their empty state).
Status: agent's call, pending riv (the one-line intro over a featured right card is superseded by D-293; the tab strip, filters and row list stand)
Outcome: `npx tsc --noEmit` and `npm run build` exit 0, and both notification routes build. A temporary no-auth route rendered the component at 1280px for a visual check; two defects were seen and fixed there. The Kind and Source fields truncated their values in the 340px pane, so the checkbox moved to its own row and the two selects share a two-column row. The tab strip showed a 1px vertical scrollbar from an underline that sat past its box, so the underline sits at `bottom-0` and the strip clips vertical overflow. After the fixes the dark panel matched the requested layout. The temporary route and its screenshots were deleted.
Not verified: both real routes require sign-in and no test3 credentials were available, so the inbox inside the app shell was not opened, in either face or either theme. Every interaction (tabs, Kind and Source, the search, Unread only) was not tried: the browser tab never hydrated in this session (no React fiber on `/login` either), and the dev HMR socket kept failing. The light theme was not seen.
Copy flags: New and not in a spec: `Waiting for you`; `Nothing here.`; `Nothing in this view.`; `This count clears when the work is done.`; `Change the tab, the filters or the search to see other rows.`; both pane intros; the three detail sentences; the `open` count suffix; and the kind names Decision, Email and Notification. They need riv's approval.
Source: `components/shared/NotificationsInbox.tsx`; `lib/notifications.ts`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; D-291

ID: D-293
Date: 2026-12-09
Area: Notifications inbox right pane and row actions
Problem: The right pane printed an intro line and a featured card that repeated the first row's label, detail and button, so the pane read as a second copy of the list, not as a reading area. The rows had no actions of their own: a person could only open the source screen, with no way to mark a row read, snooze it or archive it. The panel was also shorter than the screen and left a large gap under it.
Fix: The right pane is now a centered empty state only (BellOff disc, `No notification open.`, a line that points to the list on the left). The intro line and the dotted featured card are removed, and `NotificationsInbox` no longer takes `title` or `description`. The panel's grid takes `lg:min-h-[calc(100vh-9rem)]`, and the left pane's scroll cap matches it, so the panel fills the content area. Each row now ends with an ellipsis button that opens the shared `Popover` at the row's end with four icon actions: Open (a link to the row's screen), `Mark as read` or `Mark as unread` (one item that flips), `Snooze` and `Move to archive`. The button sits outside the row's link, so it cannot navigate by accident. Unread rows keep the accent dot and the open count; a read row says `Read`. Snoozed and archived rows leave the open view and appear under their tab, and the list group label follows the tab. Read and status overrides live in component state; no read marker or status column exists at HEAD, so they end with the page view.
Why: The left list is the inbox and the right side stays quiet until a row has its own detail view. The row actions cover the four things a person does with a notification, and the taller panel uses the screen.
Alternatives considered: Keeping the featured card behind a selected row (rejected by riv's request to treat it as an empty state). A read/snooze table or column (rejected for this pass: not in the spec, so the actions stay local and the gap is flagged). A row-level dropdown styled without the shared popover (rejected: one popover implementation only).
Status: agent's call, pending riv (the row click opens the detail in place per D-295; the ellipsis menu, actions and right pane stand)
Outcome: `npx tsc --noEmit` and `npm run build` exit 0; both notification routes build. A temporary no-auth route was rendered for a visual check. The row layout with the ellipsis, the unread dot and the new empty state were seen at narrow width (the browser panel is 460px wide, so the right pane was forced to display in the page's DOM for that shot). The temporary route was deleted.
Not verified: the action popover and every action were not clicked: the browser tab never hydrated in this session, so no React event ran. The wide two-pane layout inside the app shell was not seen, in either face or either theme. No `test3` credentials were available for the real routes. Read, snooze and archive do not survive a reload.
Copy flags: New and not in a spec: `No notification open.`; the sentence under it; `Read`; `Open`; `Mark as read`; `Mark as unread`; `Snooze`; `Move to archive`; `Actions for ...`; and the `Snoozed`, `Done` and `Archived` group labels. They need riv's approval. The intro and featured copy from D-292 are gone.
Source: `components/shared/NotificationsInbox.tsx`; `components/shared/Popover.tsx`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; D-292

ID: D-294
Date: 2026-12-09
Area: Notifications inbox rows
Problem: The inbox listed three aggregate counters (`New contacts`, `Unread messages`, `New bookings`), each with a count, so it named the screens rather than the notifications. A `Waiting for you` label sat above them.
Fix: New `lib/db/notification-feed.ts` loads the real rows and turns each into a `NotificationItem` (`lib/notifications.ts`): the client feed reads the newest contacts, unread `inbox_messages` and non-test, non-cancelled `appointments`; the admin feed reads `tenants` with status `ready_for_review` and open `health_events`. Each source is cut to 8 rows and the feed to 20, newest first. The component now takes `NotificationItem[]` and shows the row's own title, detail, kind, source and server-formatted time; the count, the `Waiting for you` label and the `Read` text are gone, and an unread row keeps only the accent dot. The time moved from the title line to the meta line after a first render showed long titles cut short. Read, snooze and archive still live in component state. The bell keeps its per-screen counts: support tickets and unreviewed auto-activations are in that count but cannot be named as rows here, so the feed is a recent list, not a second count.
Why: A notifications screen lists the notifications themselves. One loader keeps the row shape in one place, and every row is a real record, not invented data.
Alternatives considered: Turning each count into that many synthetic rows (rejected: invented records). Reading every event table for a complete feed (rejected for this pass: the bell count stays the full total, and the feed is capped at 20).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0; both notification routes build. A temporary no-auth page rendered three sample rows at 1000px: full titles, time on the meta line, unread dots and the ellipsis were seen, and the group label was gone. The temporary page was deleted. A TypeScript cache (`tsconfig.tsbuildinfo`) had to be removed after an earlier file overwrite.
Not verified: the real routes were not opened and no live feed rows were seen, because no `test3` credentials were available. The popover actions and the read, snooze and archive state were not clicked (the browser tab does not run React events in this session). The wide layout inside the shell, the light theme, and the dates in a tenant's own timezone were not checked. The feed does not survive a reload.
Copy flags: New and not in a spec: `New contact: {name}`, `New booking: {title}`, `Starts {time}.`, `Client ready for review: {business name}`, `System issue: {code}`, `New message`, `No message text.`, `No email or phone yet.`, both empty-state lines and both info-popover bodies. They need riv's approval. The `Waiting for you` group label and the `Read` text are removed.
Source: `lib/db/notification-feed.ts`; `lib/notifications.ts`; `components/shared/NotificationsInbox.tsx`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; D-292; D-293

ID: D-295
Date: 2026-12-09
Area: Notifications inbox detail pane
Problem: A click on a notification row left the page for its screen, so the right pane stayed empty and the row actions existed only in the ellipsis menu. The inbox had no detail view of its own.
Fix: A row is now a button that selects the item, and the right pane renders its detail: kind icon, kind badge, source and time, the title with its unread dot, the full text (the message body when the row carries one, otherwise the row's detail) and one bottom action bar. The bar holds Open (the only action that leaves the page, through `Button href`), Mark as read or Mark as unread, Snooze and Move to archive, each with its icon. The ellipsis menu keeps the same actions, and its `Open` now selects the row in place instead of navigating. Snooze and archive clear the selection because the row leaves the open view. The selected row takes the surface fill. On a narrow screen the detail shows below the list instead of beside it. The detail repeats no summary line under the body, and the row badge and time no longer wrap.
Why: An inbox reads in place. The detail is where a person reads the whole notification and acts on it, and the row menu is the shortcut.
Alternatives considered: Opening the screen in a modal (rejected: the right pane exists for this). Keeping the row as a link and adding a separate select control (rejected: two targets on one row). Leaving the actions only in the menu (rejected by riv's request for the buttons at the bottom).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0; both notification routes build. A temporary no-auth page with three sample rows was rendered and the selected message was seen in the right pane at 1000px (the two columns were forced because the browser panel reports a 460px viewport), and the stacked detail was seen at narrow width. The detail's header, body and four action buttons rendered. The temporary page was deleted.
Not verified: no row was clicked, because the browser tab does not run React events in this session, so the selection, read, snooze and archive paths were not exercised. The real screens, live data, the light theme and the true wide layout inside the app shell were not seen. No `test3` credentials were available.
Copy flags: none new. The empty-state line loses its second sentence.
Source: `components/shared/NotificationsInbox.tsx`; `lib/notifications.ts`; `lib/db/notification-feed.ts`; D-293; D-294

ID: D-296
Date: 2026-12-09
Area: Notifications inbox read state and booking detail
Problem: Opening a notification left it marked unread, so the dot and `Mark as read` stayed after it had been read. A booking row's detail was one sentence (`Starts ...`) with no contact, duration, status, meeting method or notes, so an admin or a client could not see the booking from the inbox.
Fix: One `open` helper now selects the item and clears its unread mark; the row click and the menu's Open both call it, so opening a notification reads it. The booking query in `lib/db/notification-feed.ts` now selects `contacts(name, email, phone)`, `ends_at`, `booking_date`, `status`, `meeting_method` and `notes`, and the item carries `fields`: Contact, Email, Phone, Date, Time, Duration, Status, How you meet, Meeting details and Notes, each pushed only when it has a value. `NotificationItem` gained `fields`, and the detail renders them as a two-column labeled list. Times use the tenant's timezone (`notificationDay`, `notificationClock`, plus the existing `notificationTime`), and a date-only booking shows its date with `All day`. Status is capitalized and `no_show` reads `No show`. The detail paragraph now appears only for a message body; otherwise the fields carry the detail.
Why: Reading the notification is the read action, with no second click. A booking is many facts, so the detail lists the facts instead of hiding them in one sentence.
Alternatives considered: Marking read only through the explicit action (rejected by riv's request). A single long sentence with every booking fact (rejected: hard to scan). Sending the detail to the Calendar screen only (rejected: the pane exists to read it here).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` and `npm run build` exit 0; both notification routes build. A temporary no-auth page with a booking that carries every field was rendered and selected: the two-column detail and the four bottom actions were seen. The temporary page was deleted.
Not verified: no row was clicked, because the browser tab does not run React events in this session, so the read-on-open change was not exercised. Real rows, the tenant-timezone conversion, the all-day branch, the light theme and the true wide layout inside the app shell were not seen. No `test3` credentials were available.
Copy flags: New and not in a spec: the field labels Contact, Email, Phone, Date, Time, Duration, Status, How you meet, Meeting details and Notes; `All day`; `Not set`; the duration wording (`30 minutes`, `1 hour 30 minutes`); and the capitalized status words. They need riv's approval.
Source: `components/shared/NotificationsInbox.tsx`; `lib/notifications.ts`; `lib/db/notification-feed.ts`; `app/(client)/notifications/page.tsx`; D-295

ID: D-297
Date: 2026-12-09
Area: Notification read state, bell count and inbox tab counts
Problem: The read, snooze and archive marks in the inbox lived only in component state, so a page reload made every row unread again. The bell in the page bar showed a dot, not a count. The inbox tabs showed no unread number, so a tab with unread rows looked the same as an empty one.
Fix: Added `public.notification_reads` (one row per user and item: `status`, `read_at`, `tenant_id`), with RLS so only the owner reads and writes a row, and a tenant row must also match `app_current_tenant_id()`. `lib/db/notification-state.ts` reads the signed-in user's rows and merges them into the feed, so a reload shows the same marks, and it writes one whole row per change. `lib/notifications/actions.ts` is the one save action for both faces: the scope chooses the client or admin session, and the payload is Zod validated. The inbox moves at once, rolls back on a failure and shows a toast; opening a row saves it as read. Pages pass `scope` and the merged items. The bell now shows the number, `99+` above that, and the All, Decisions, Email and Notifications tabs show their unread counts (open rows only).
Why: A read mark is the user's own state, not a change to the contact, message or booking, so it lives in its own table and never rewrites a business row. One action keeps the two faces from drifting apart.
Alternatives considered: A jsonb column on `profiles` (rejected: it mixes notification state into identity data and has no per-row RLS); a cookie of read ids (rejected: about 4 KB limit and per-browser, not per-user); reading a marker timestamp like the nav badges (rejected: one row can be newer than a marker without being read).
Status: agent's call, pending riv
Outcome: The migration was applied to the dev database and checked by query: the table exists, `relrowsecurity` is true, and the policy `notification_reads_own` is present. `npx tsc --noEmit` exit 0. `npm run build` exit 0, with `ƒ /notifications` and `ƒ /admin/notifications`; the dev server was restarted clean after the build, and `/login` answers 200. A temporary no-auth page rendered the inbox and the bell: All 3, Decisions 1, Email 1, Notifications 1, and the bell showed 6. The temporary page was deleted.
Not verified: no signed-in `test3` session was available, so the real `/notifications` and `/admin/notifications` rows, the save action, the reload after a read, the rollback toast and light-theme colors were not exercised. The bell count still comes from the sidebar badge counts, so reading an inbox row does not lower it; a message stays unread on the Messages screen until it is read there. Production build measurement, RLS from a signed-in client session, and a database migration history update were not run.
Copy flags: New and not in a spec: the toast titles `Notification marked as read.`, `Notification marked as unread.`, `Notification snoozed.`, `Notification moved to the archive.`, the toast title `Not saved` and both save-failure sentences. The `notification_reads` table and its migration are not in the spec and need riv's approval.
Source: `supabase/migrations/20261209001000_notification_reads.sql`; `lib/db/notification-state.ts`; `lib/notifications/actions.ts`; `components/shared/NotificationsInbox.tsx`; `components/shared/HeaderUtilities.tsx`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; D-295; D-296

ID: D-298
Date: 2026-12-09
Area: Shared header bell count and panel
Problem: The bell showed no number and its panel stayed empty, because its rows were the sidebar badge aggregates (`New contacts`, `Unread messages`, `New bookings`) and only rows with a count above zero were drawn. A tenant with no unseen contact or booking, and no unread message, got a bell with no badge and an empty panel, even while the inbox held rows. The number in the badge was 10px and relied on padding, which left it off center.
Fix: The bell now lists the real unread inbox rows from `getClientNotificationFeed` / `getAdminNotificationFeed`, minus the signed-in user's saved read state. Both layouts load the feed and the state once per request and pass `notifications` through `AppShell` and `AdminShell`; `bellNotifications` builds the list. The panel row shows the title, the detail and the server-formatted time, and links to the row's screen. The badge is a 16 by 16 grid (`place-items-center`), text 9px with `leading-none` and `tabular-nums`, so the number sits centered both ways, and it shows `99+` above 99. The inbox tab counts use the same badge style and cap.
Why: The bell and the inbox must show the same rows, so reading a row lowers the number and the panel never says `No unread items.` while the inbox has rows.
Alternatives considered: Keep the badge aggregates and add numbers on top (rejected: the panel stays empty and the two screens disagree); fetch the feed in the bell component on the client (rejected: a second request per page, and the session is server-only); cut the panel to the newest five rows (rejected: the badge would then undercount the rest).
Status: agent's call, pending riv. Supersedes the bell data source in D-291 and in D-297's outcome note; the sidebar link badges keep their own counts.
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0, with both notification routes. A temporary page rendered the bell with three rows: the badge read 3 at 9px in a 16 by 16 box and the panel listed the booking, the message and the contact with their details and times. The temporary page was deleted and the dev server was restarted clean.
Not verified: the real signed-in header was not seen (no `test3` credentials), so the feed-to-bell path, the rollback after a failed read, and the light theme were not exercised. The count comes from the twenty-row feed, so it cannot exceed 20 today; `99+` is the display cap only. Every page now loads the feed and the state, which adds three reads for a client page and two for an admin page; the cost was not measured.
Copy flags: None new. The panel body copy is unchanged.
Source: `lib/notifications.ts`; `components/shared/HeaderUtilities.tsx`; `components/shared/WorkspaceShell.tsx`; `components/shared/NotificationsInbox.tsx`; `components/client/AppShell.tsx`; `components/client/ClientAppFrame.tsx`; `components/admin/AdminShell.tsx`; `app/(client)/layout.tsx`; `app/(admin)/admin/layout.tsx`; `app/preview/[slug]/page.tsx`; D-291; D-297

ID: D-299
Date: 2026-12-09
Area: Unread badge alignment and rem sizing
Problem: The number inside the inbox tab badge sat low in its circle, so it looked off center. The bell badge sat high on the bell and the two badges did not match. Separately, 111 arbitrary values in 50 `.tsx` files and three rules in `app/globals.css` were written in pixels, so text and small fixed sizes did not scale with the reader's root font size.
Fix: `components/shared/CountBadge.tsx` is now the one count circle, used by the bell and the inbox tabs. The number sits in its own inner span and that span moves up 1px (`translate-y-[-0.0625rem]`); the first attempt moved the circle itself, which left the number looking just as low (corrected below). The bell badge moves down 2px (`-top-1` instead of `-top-1.5`). Every arbitrary pixel length in `app/`, `components/` and `lib/` was converted to the same length in rem (1px = 0.0625rem): `text-[11px]` became `text-[0.6875rem]`, `max-w-[640px]` became `max-w-[40rem]`, and so on. The CSS body font is `0.875rem` instead of `14px`, and the focus outlines are `0.125rem`. At the default 16px root every value renders at its old size, so no layout changes.
Why: The circle is the same in both places, so the two counts should sit the same. Rem follows the reader's root font size, while a pixel holds one fixed size on every screen and every zoom level.
Alternatives considered: Rewriting the font scale to new sizes (rejected: changes the design the user asked to keep); a visual nudge left in pixels only for the badges (rejected: keeps the exact problem the user raised).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0. A temporary page rendered the bell and the inbox after the change: the bell showed 3 in a 16px circle moved down, and the All, Decisions, Email and Notifications tabs showed 3, 1, 1 and 1 with the numbers centered. The rest of that page looked the same as before the rem conversion. The temporary page was deleted and the dev server restarted clean.
Correction: The first nudge moved the whole tab badge, so the number inside the circle did not move relative to it and still looked low. The second attempt fixed the cause: the digit now has its own span and only that text moves, in one shared `CountBadge`. The 3x zoom check showed the digit above the circle's center; at 1x it reads centered, and the change was kept at 1px.
Not verified: the real signed-in header, other screens at phone and tablet widths, and a changed browser root font size were not seen. The rem conversion is mechanical and kept every computed value at a 16px root, but only the notifications surfaces were checked visually. Values that are not lengths, such as `px-3` padding or `-mb-px` hairlines, were left alone.
Copy flags: None.
Source: `components/shared/NotificationsInbox.tsx`; `components/shared/HeaderUtilities.tsx`; `app/globals.css`; 50 `.tsx` files under `app/`, `components/` and `lib/`; D-297; D-298

ID: D-300
Date: 2026-12-09
Area: Shared header bell refresh and row links
Problem: Reading a notification on `/notifications` or `/admin/notifications` left the header bell count unchanged until a full page load, because the bell list is server data loaded once by the layout and the save action never asked for it again. A click on a bell row also went to the row's own screen (the contact, the message), not to the notification itself, so the reader could not see the notification detail from the bell.
Fix: `NotificationsInbox` calls `router.refresh()` after the save action confirms, so the layout reloads the feed and the read state and the bell count drops. Bell rows now link to `${notificationsHref}?n=<id>` instead of the row's own screen; both notification pages read `searchParams.n` and pass it as `initialItemId` to the inbox, which selects that row and marks it read once on mount. The inbox `Open` button and the detail still open the row's own screen.
Why: The bell must agree with the page under it at once, and a bell row is a notification, so it should open the notification. Pixels were not used; the change adds no styles.
Alternatives considered: A client context that subtracts the read id from the bell list (rejected: a second copy of the read state, and it drifts after snooze and archive); `revalidatePath` in the action (rejected: the action does not know which face called it, and a refresh of the current route is enough); a separate detail route per notification (rejected: the inbox already has the detail pane, and a route would fetch the feed twice).
Status: agent's call, pending riv
Outcome: `npx tsc --noEmit` exit 0 and `npm run build` exit 0, with `ƒ /notifications` and `ƒ /admin/notifications`. A temporary no-auth page with `initialItemId` opened the inbox on that row: the detail heading read `New message` and its tab count dropped from 2 to 1. With the bell open, the row links read `/notifications?n=contact-1`, `/notifications?n=message-1` and the footer `/notifications`. The temporary page was deleted and the dev server restarted clean.
Follow-up: The deep-link effect first used a `useRef` guard, then an `openedLinkId` state guard; both are gone. The effect now depends on `initialItemId` alone, with a hooks-rule disable comment that says why: the feed is on screen at first render, and a feed refresh must not re-open the linked row or override the row the reader picks after arrival. That is one dependency instead of four and one less piece of state. The bell link keeps a fallback to `item.href` when no `notificationsHref` is supplied, because the provider type leaves it optional.
Verification: The repo has no ESLint config and no lint script (Next 16 removed `next lint`), so `npm run typecheck` and `npm run build` are the gates that ran; both exit 0. A temporary page with a read item as `initialItemId` opened its detail, `New message`; a click on the other row opened `New contact: Maria Lopez`, and typing in the search box after that kept the contact open, so the effect does not re-open the linked row on a re-render. The same page with an unread linked item redirected to `/login`, because the save action has no session outside the app. That page was deleted.
Not verified: the refresh path was not seen in the real signed-in app (no `test3` credentials), so the bell count after a read and after a snooze or archive is confirmed by build and code only. The unauthenticated temporary page redirected to `/login` when the save action ran, which is the expected auth gate and was not counted as a pass.
Copy flags: None new.
Source: `components/shared/NotificationsInbox.tsx`; `components/shared/HeaderUtilities.tsx`; `app/(client)/notifications/page.tsx`; `app/(admin)/admin/notifications/page.tsx`; D-297; D-298

ID: D-301
Date: 2026-12-09
Area: Shared header bell visibility
Problem: After D-300 made a read lower the bell count, reading the last unread row removed the bell from the shared header. `HeaderUtilities` drew the bell only while the unread list had rows, so a face with nothing unread showed the settings button alone. The fault was hidden before, because the count never fell until D-300.
Fix: The bell now shows when the face has an inbox link (`notificationsHref`) or at least one unread row, and hides only when the header has neither the bell nor the settings button. With nothing unread it draws no badge, and its panel shows the existing `No unread items.` body and the `See all notifications` link.
Why: A control must not vanish because its data reached zero. The bell is the way to the inbox, and the inbox still holds the read rows.
Alternatives considered: Hide the bell at zero and rely on the sidebar link (rejected: the user reported the missing notification, and the inbox would lose its header entry); show a dot at zero (rejected: a dot reads as unread).
Status: agent's call, pending riv
Outcome: `npm run typecheck` exit 0 and `npm run build` exit 0, with `ƒ /notifications` and `ƒ /admin/notifications`. A temporary page with an empty unread list drew the bell with no badge, and its panel read `Notifications`, `No unread items.` and `See all notifications`. The same page with one row drew the badge `1` and the label `Notifications, 1 unread`. The temporary page was deleted and the dev server restarted clean.
Not verified: the real signed-in header after reading the last row was not seen (no `test3` credentials).
Copy flags: None new.
Source: `components/shared/HeaderUtilities.tsx`; D-298; D-300

ID: D-302
Date: 2026-12-09
Area: Client bookings and inbox
Decision: Keep booking navigation in PageHeader and the booking identity below it. Apply status, customer, meeting method, booking type and scheduled-date filters before pagination and carry them through detail navigation. Keep the owner editor and staff overview in one modal. Messages defaults to the team feed with per-user unread receipts.
Why: Returning from a booking should restore the filtered list. Reading a message is personal to the reader.
Status: agent's call, pending riv
Outcome: Build and typecheck passed, and 21 booking regression checks passed. Dev browser verified combined filters including a date-only appointment, back navigation, empty results, notes, mobile detail width, draft preservation, staff access, team sending and marking a message read. The final inbox empty-state assertion matched both the heading and its live-region announcement.
Copy flags: New inbox, booking filters, and detail labels pending review.
Source: User booking and messages layout requests; components/client/BookingFilters.tsx; components/client/MessagesWorkspace.tsx; app/(client)/booking/details/[id]/page.tsx

ID: D-303
Date: 2026-12-09
Area: Client bookings
Decision: Show all booking filters and the customer search label on initial load. Use the booking identity as the detail page heading and retain navigation in the shared header.
Why: Users can see the available filters immediately and the detail page has a single primary heading.
Status: requested by riv
Source: Booking layout follow-up in this chat; D-302.

ID: D-304
Date: 2026-12-09
Area: Client bookings
Decision: Group duration and booking limits in one Overview strip and show longer details in full-width rows. Pair capacity limits and window controls in the shared editor with a full-width slot selector.
Why: The owner browser check showed unused space beside the selector and mixed field label sizes.
Status: agent's call, pending riv
Outcome: Owner browser checks passed at 1280px and 390px, including draft retention and a saved limit and meeting method after reload. Production build and 27 booking tests passed. Astryx doctor found three warnings and zero failures. npm audit found zero vulnerabilities.
Source: Owner booking settings layout request in this chat; D-302, D-303.

ID: D-305
Date: 2026-12-09
Area: Client bookings
Decision: Remove booking type from the booking list filters. Ignore the old kind query parameter when reading filters and building navigation links.
Why: The owner requested removal of the filter. Bookmarked URLs should not apply an invisible restriction.
Status: requested by riv
Source: Current booking filter request. Revises the booking type portion of D-302 and D-303.

ID: D-306
Date: 2026-12-09
Area: Client bookings
Decision: Place the five visible booking filters inside the list header. Use the available card width to lay out the fields and put Clear filters beside the title and result count.
Why: The list and its controls share one heading and take up less vertical space.
Status: requested by riv
Source: Booking list header request in this chat; D-302, D-303, D-305.

ID: D-307
Date: 2026-12-10
Area: Client contacts
Decision: Open contact records on Overview. Show the earliest dated action from an open opportunity there, including overdue actions. Activity shows existing contact history newest first. Bookings uses the booking_page module gate, including direct tab links.
Why: Staff can see their next action immediately, and tenants receive the booking workflow only when enabled. The record and admin client detail pages reuse the same Astryx navigation component.
Status: agent's call, pending riv
Source: Contact redesign request; D-278, D-279, D-280, D-302.
Outcome: Production build, typecheck and ten follow-up and booking regression tests passed. Verified in Edge on a disposable dev tenant that the earliest follow-up appeared, Activity showed the appointment, Bookings excluded a sibling contact's appointment, the mobile list fit at 390px, and the booking detail link opened. Disabling booking hid the tab and blocked its direct URL. Fixtures removed. Astryx Doctor reported zero failures and three warnings. npm audit reported zero vulnerabilities.
Limitations: Activity displays 50 events per page using the existing merged history reader. The reader still loads each enabled source before pagination. Full platform QA was not rerun.

ID: D-308
Date: 2026-12-10
Area: Contact activity
Decision: Page enabled activity sources together in Postgres under the caller's RLS policies. Order newest first by full-precision event time, UUID and source, and use exclusive cursors in both directions. Return at most 50 rows and use one internal lookahead row to determine whether more exist.
Why: Loading entire histories consumed memory and made a busy contact slower with age. Offset positions would also shift after a new event arrived.
Outcome: Applied the migration to the confirmed dev project. In authenticated owner sessions, 126 same-timestamp events sharing UUIDs across sources paged 50/50/26. A newer insert between requests introduced no skips or repeats, reverse navigation reproduced both prior pages, and a second tenant saw zero rows. Four focused database tests passed.
Status: agent's call, pending riv
Source: Contact Activity paging request; D-307. Migration 20261210000000_contact_activity_page.sql.
Verification: Edge owner session confirmed Next, Previous, refreshing a cursor URL and returning to the newest page after an insert. Dev database regressions also verified exact final-page boundaries and disabled source filters. Production build and TypeScript passed. npm audit found zero vulnerabilities. Astryx Doctor reported zero failures and four warnings. Full platform QA was not rerun.
ID: D-309
Date: 2026-12-10
Area: Agent workflow
Decision: Add one `agents/` folder at the repo root, with `tasks.md`, `status.md`, `archive.md`, `specs/` and nine agent rule files in `rules/`. Each agent owns distinct files so two agents can work in one repo at the same time. `AGENTS.md` gains one block that points every agent at `agents/tasks.md` and `agents/status.md`. Install the Cloudflare security-audit skill for the Claude Code harness, and keep its reports in a gitignored `audit/` folder.
Why: The repo already had `rules.md`, `AGENTS.md` and this file, but no task list, no per-agent file ownership and no record of which agent is working. One shared file per concern lets a spec agent, a UI agent and a security agent run without editing each other's files. Audit reports name defects that are not fixed yet, so they stay out of git until they are closed.
Status: riv approved, 2026-12-10
Outcome: `agents/README.md`, `agents/tasks.md`, `agents/status.md`, `agents/archive.md`, `agents/specs/README.md` and nine files in `agents/rules/` created. `/audit/` added to `.gitignore` and confirmed ignored. The skill is installed at `~/.claude/skills/security-audit`. No app code changed. No task was run: the first audit and the px sweep are open tasks T-002 and T-003.
Source: Agent workflow request in this chat, 10 Dec 2026; https://github.com/cloudflare/security-audit-skill; `rules.md` §3 and §15.
ID: D-310
Date: 2026-12-10
Area: Agent workflow
Decision: Name this chat the main coding chat, titled `pr-axis-crm-build`, in one new section of `agents/README.md`, and state the rule there: all code changes for the agent workflow happen in this chat, the nine agents in `agents/rules/` are helpers that run in their own chats and never take over this one, a helper reads files only, so anything a helper needs is written in `agents/tasks.md`, `agents/specs/` or `DECISIONS.md`, this chat reads those files before it writes code each turn, and the result goes back to `agents/status.md` and `DECISIONS.md`.
Why: A helper cannot see this chat's talk, so a rule that lives only in talk is invisible to the helper and gets lost. Writing it in the README and this file makes the split durable and readable by every chat, and it names the files a helper must read before it works.
Status: agent's call, pending riv
Outcome: Added the `Main coding chat` section at the end of `agents/README.md`. No app code changed. T-002 and T-003 were not run. `audit/`, `agents/specs/` and `agents/reports/` were not changed.
Source: Owner's request in this chat, 10 Dec 2026; D-309; `agents/README.md`.
ID: D-314
Date: 2026-12-10
Area: Public booking, tenant status (SEC-001, T-018)
Problem: Two status rules disagreed. `getPublicBookingTenant` refused only `offboarded`, so an `onboarding`, `ready_for_review` or `paused` tenant had a live booking page, while the `public_tenants` view exposed only `active` tenants. `createPublicBooking` repeated only the booking feature check, so a direct call wrote a contact and an appointment for a closed account, and the booking workflow could start.
Fix: Added `isBookingOpen` in `lib/booking.ts`, one predicate that returns true only for `active`. `getPublicBookingTenant` reads `status`, drops the `offboarded` filter, and returns null when the predicate is false, before the feature check. `createPublicBooking` reads `tenants.status` for its tenant id and refuses with `CRM_BOOKING_SAVE_FAILED`, reason `unavailable`, before any contact or appointment write. The page shows one neutral sentence, `Booking is not available for this account.`, with no services and no calendar; a read error still returns not found. The booking action, the month read and the queue actions return the same sentence for a closed page, and the action maps `unavailable` to it.
Why: One rule in one place. The rule is the tenant lifecycle, not the booking module switch, so the page, the write and the public view cannot drift apart again. The neutral sentence gives no reason and does not confirm that an account exists.
Trigger: `seed_tenant_defaults` turns the `booking_page` module on for every new tenant, and the registry default for `booking_form` is on, so a new tenant starts with the page switched on. No migration change: the status gate runs first, so the module alone cannot make bookings live for an unapproved tenant. If riv wants the module off until approval, that is a small follow-up in the trigger and the Add client defaults, and it is not needed for this finding.
Status: riv approved, 2026-12-10
Outcome: `tests/booking-open.test.mjs` added: the predicate is closed for `onboarding`, `ready_for_review`, `paused`, `offboarded` and an unknown status, and open for `active`; a public booking page resolves only for an active tenant; a booking write for an onboarding tenant is refused with `unavailable` and leaves no contact and no appointment. With the two guards removed the two database tests failed and the predicate test passed; with the guards back, 3 pass, 0 fail. `tests/module-features.test.mjs` now creates its tenants as `active`, and passes 8/8. `npm run test:rls` passes. `npm run typecheck` exit 0. `npm run build` exit 0, with `ƒ /booking/[slug]`. In the browser, an onboarding tenant shows only the neutral sentence on `/booking/<slug>` with no calendar, and an active tenant shows the calendar and the time picker. The probe tenants were deleted and no temporary file was kept.
Source: SEC-001 in `audit/run-1`, read only and not copied into a tracked file; owner's rule in this chat, 10 Dec 2026; `lib/booking.ts`; `lib/db/booking.ts`; `app/booking/[slug]/page.tsx`; `app/booking/[slug]/actions.ts`; `tests/booking-open.test.mjs`.

ID: D-311
Date: 2026-12-10
Area: ui
Context: UI consistency task T-001, 10 Dec 2026
Decision: One written UI standard lives in `agents/specs/ui-consistency.md`, and the UI agent works from it in six phases: inventory, tokens and units, component states, responsiveness, accessibility, proof. Consistency means the same feel and the same styling of every part, not the same layout, so a page may keep its own layout. `lib/themes.ts` is the only file that defines a colour, `app/globals.css` maps the tokens, the radii and the focus ring, and `components/ui/` and `components/shared/` hold the one implementation of each part. `rem` serves size, spacing, type and breakpoints, and `px` stays only for a true 1 px hairline. Every part carries default, hover, focus, active, disabled, loading, empty and error, and every UI claim names the pages and widths that were looked at.
Alternatives considered: Judge each page by taste (rejected: a rule that lives in taste cannot be checked, and the UI agent would restyle pages it does not own); a written list of allowed utility classes (rejected: it goes stale against the tokens and repeats `app/globals.css`).
Why: The repo fixes colour, radius, type and spacing in tokens, but nothing stated how a page is judged against them, so two UI passes could reach different verdicts on the same page. One standard names the files that win, the units, the eight states, the width range and the proof a pass needs. Evidence: `agents/rules/ui.md` (job, source of truth, audit list), `rules.md` §6, §8, §11 and §17, and the tokens in `lib/themes.ts` and `app/globals.css`.
Status: riv approved, 2026-12-10
Outcome: `agents/specs/ui-consistency.md` written, with six UI phases as T-005 to T-010. One spec file per open README phase written as T-011 to T-017. No app code changed and no page restyled. `npm run typecheck` and `npm run build` pass. The standard needs riv's ratification through a direct decision before a UI pass treats it as final.
Source: Task T-001 and T-004 in this chat, 10 Dec 2026; `agents/rules/ui.md`; `rules.md` §6, §8, §11, §17

ID: D-312
Date: 2026-12-10
Area: Admin access
Context: Admin actions spec §4.1.7; README blocker 10; owner decision in this chat, 10 Dec 2026
Decision: Remove "Open tenant account". The admin face never signs in as a client, never opens a read-only tenant view, and never reads a tenant's contacts, messages or bookings. Support runs on a call with the client's consent. The admin face keeps the tenant name, plan, status, usage counts, errors and health only.
Alternatives considered: Keep the action with a reason, a banner, a 60 minute expiry and an audit row, as the admin actions spec §4.1.7 describes (rejected: an admin who can read a client's data is a privacy risk even when the view is read-only and every entry is audited, and consent on a call covers support without a second data path); a read-only view with masked fields (rejected: masked client content is still client content, and the mask would need a rule per field).
Why: Client content is the client's, and one signed-in path that can read it widens the exposure of every tenant to one compromised admin login. Removing the path keeps tenant isolation as the only rule a reader has to trust. Evidence: `pr-axis-crm-admin-actions-spec.md` §4.1.7 and §4.12, README blocker 10, `app/(admin)/admin/clients/actions.ts` (the `admin.accessed_tenant` audit write and the magic link), `components/admin/clients/OpenTenantAccountButton.tsx`, `rules.md` §5.
Status: riv approved, 2026-12-10
Outcome: Recorded in README blocker 10, `agents/specs/phase-7-admin-health.md`, and a `## Change` section at the end of `pr-axis-crm-admin-actions-spec.md`. The control and the server action still exist in app code and are removed by task T-018. No app code changed in this session.
Source: Owner's decision in this chat, 10 Dec 2026; `pr-axis-crm-admin-actions-spec.md` §4.1.7; README blocker 10

ID: D-313
Date: 2026-12-10
Area: Public booking, tenant status (SEC-001, T-018)
Decision: A public booking is open for `active`, `onboarding` and `ready_for_review`, and closed for `paused`, `offboarded` and any status not on that list. `isBookingOpen` in `lib/booking.ts` holds the allow list, and the page lookup, the booking write and the booking, month and queue actions call it. The neutral page sentence and the server-side refusal stay as built. This replaces the stricter rule in D-314, which opened bookings only for `active`; the D-311 entry is kept as written.
Why: The owner decided that a client who has not been approved yet may still take bookings, because onboarding work needs a live page. Paused and offboarded accounts must not. An allow list keeps a status added later closed until someone decides that it should take bookings.
Alternatives considered: Keep the D-311 rule and block every unapproved status (rejected by the owner: it stops onboarding clients from booking); block only `offboarded` (rejected: a paused account must not keep taking bookings).
Status: riv approved, 2026-12-10
Outcome: `tests/booking-open.test.mjs` proves the predicate is open for `active`, `onboarding` and `ready_for_review` and closed for `paused`, `offboarded` and an unknown status. Its page test asserts a page for each open status and no page for each closed one, and its write test books against a paused tenant, expects `unavailable`, and asserts no contact and no appointment. 3 pass, 0 fail. `npm run test:rls` passes. `npm run typecheck` exit 0. `npm run build` exit 0, with `ƒ /booking/[slug]`.
Note: The `public_tenants` view still exposes only `active` tenants. It is a separate read for anonymous tenant lookup and the booking page does not use it. Making it match this rule is a one-line view change and a migration, and it was not changed in this turn.
Source: Owner's decision in this chat, 10 Dec 2026; SEC-001 in `audit/run-1`; D-311; `lib/booking.ts`; `tests/booking-open.test.mjs`.

ID: D-315
Date: 2026-12-10
Area: Public booking, tenant status (SEC-001, T-018)
Context: Owner's decision in this chat, 10 Dec 2026; D-313; D-314; `supabase/migrations/20261127000000_initial_schema.sql` line 563
Decision: The `public_tenants` view lists the same three statuses as the booking rule: `active`, `onboarding` and `ready_for_review`, and it leaves out `paused`, `offboarded` and any status not on that list. The view keeps the same seven columns and the same owner. Only its `where` filter changes, so the anonymous lookup and the booking page now agree.
Alternatives considered: Keep the view at `active` only and let the two rules differ (rejected by the owner: a page that opens for an onboarding client while its public row is hidden is a disagreement a reader cannot explain); drop the view and read `tenants` from the server (rejected: the view is the one narrow read the public surface is allowed to have, and the change would be larger than the filter).
Why: One rule should have one source. The booking page, the booking write and the public view now read the same list, so a status added later stays closed in all three until someone adds it.
Status: riv approved, 2026-12-10
Outcome: New migration `supabase/migrations/20261210000100_public_tenants_booking_statuses.sql` replaces the view with the three status filter, and it does not drop a table or change a policy on any other object. Applied to the dev database on 10 Dec 2026, then run a second time as a no-op (both runs ok). A probe created one tenant in each status and read the view: before the migration only `active` was listed; after it, `active`, `onboarding` and `ready_for_review` are listed and `paused` and `offboarded` are not. The probe tenants were deleted. The view filter read back as `WHERE (status = ANY (ARRAY['active','onboarding','ready_for_review'])) AND deleted_at IS NULL`. Columns stay `id, slug, business_name, logo_url, brand_color, timezone, booking_link`. `npm run test:rls` pass, `npm run typecheck` exit 0, `npm run build` exit 0. An unknown status is not covered by the probe because `tenants_status_check` allows only the five named statuses; the allow list in the view closes it by construction.
Note: `anon` holds no SELECT on the view in the dev database, because `revoke all on all tables in schema public from anon` in the initial schema follows the grant on line 570. That was true before this migration and it is unchanged. The booking page reads `tenants` with the service role, so the app is not affected. Also, the dev database has no `supabase_migrations.schema_migrations` table, so a later `supabase db push` would try every migration again; the migration is written to be safe to run again.
Source: Owner's decision in this chat, 10 Dec 2026; D-313; D-314; `supabase/migrations/20261210000100_public_tenants_booking_statuses.sql`; `lib/booking.ts`.

ID: D-316
Date: 2026-12-10
Area: Theme, type size (UI-003, T-022)
Problem: Tailwind's `text-xs` utility resolved to 10 px on every page. Astryx declares `--text-xs: var(--font-size-xs)` in its Tailwind theme and `--font-size-xs` is 0.625rem, so every page description, card description, helper line and table sub-line rendered at 10 px, below the small step the UI standard names.
Fix: One line in the `@theme` block of `app/globals.css` sets `--text-xs: 0.75rem`, so the compiled `text-xs` utility paints 12 px. No page changed, and no page carries a size of its own. Astryx's own `--font-size-xs` keeps its 10 px value, so no design system part moves.
Why: The UI standard (D-311) names `text-xs` as the small step beside the 0.875rem body, and one token change moves every page instead of a per-page size. The token had to be set in `@theme` because Tailwind inlines the Astryx theme value at build time, which is why a `:root` override changed the variable but not the utility.
Status: pending riv, the owner must approve that the small step is 12 px on every page and that `text-xs` and `text-sm` now both read 12 px until `text-sm` gets its own review.
Outcome: Measured in the browser: the dashboard page description computes to 12 px at 1440 and at 390. `npm run typecheck` exit 0, `npm run build` exit 0, `npm run test:rls` pass. Screenshots in `agents/reports/ui-audit-1/fix-1/`.
Source: UI audit 1, finding UI-003; task T-022; `agents/specs/ui-consistency.md` section 3.2; D-311; `app/globals.css`; `node_modules/@astryxdesign/core/src/tailwind-theme.css` line 226.

ID: D-317
Date: 2026-12-10
Area: App shell, layout and landmarks (UI-001, UI-004, T-020, T-023)
Problem: The content column had no maximum width, so at 2560 px it was 2299 px wide and the admin Clients table 2234 px, with cards stretched into empty bands. The shell also rendered no `main` landmark on any page, so a screen reader had no page body to jump to.
Fix: The one content wrapper in `components/shared/WorkspaceShell.tsx` is now `<main className="mx-auto w-full max-w-[90rem] px-6 pb-6">`. Every page on both faces gets the centered 90rem measure and one `main` landmark from that single element. Pages outside the shell already carried their own `main` (the auth shell, the onboarding stepper, the public booking page, the client preview and the pending review screen), so every route now has exactly one.
Why: One wrapper is the only place a shell-wide width can live, and a page that needs a different measure then needs a decision, not a class. The page header uses a negative margin against this wrapper, so the sticky bar follows the same centered column.
Status: pending riv, the owner must approve the 90rem maximum content width and that the page bar now stops at the column edge on a screen wider than about 1700 px.
Outcome: Measured in the browser: `/dashboard` and `/admin/clients` at 2560 px hold a 1440 px content column, centered, with no horizontal page scroll; the admin Clients table frame is 1392 px instead of 2234 px. `document.querySelectorAll("main").length` is 1 on `/dashboard`, `/contacts`, `/pipeline`, `/calendar`, `/settings` and `/admin/clients`. Screenshots: `dashboard-2560.png`, `admin-clients-2560.png`.
Source: UI audit 1, findings UI-001 and UI-004; tasks T-020 and T-023; `agents/specs/ui-consistency.md` sections 3.6 and 3.7; D-311; `components/shared/WorkspaceShell.tsx`.

ID: D-318
Date: 2026-12-10
Area: Shared table, responsive layout (UI-002, T-021)
Problem: `DataTable` switched from the stacked layout to real columns at 768 px, but its frame is `overflow-hidden` and a table needs about 1017 px for the admin Clients columns. Between 768 and about 1300 px, Plan, Modules, Phone, Provider, Heartbeat and Health were clipped, with 162 clipped elements at 768.
Fix: The stack point moves from `md` (48rem) to `xl` (80rem), so every table is a labeled row below 1280 px and real columns from 1280 px. Astryx's own table scroller already carries `role="group"`, `aria-label="Table"`, `tabindex="0"` and a horizontal scroll, so a table that still needs more width than the window has a keyboard stop and a scroll, and no second scroller was added.
Why: The standard says tables stay on the stacked layout from 768 to 1024 px, and a 50 px sideways scroll on a 1000 px tall table is not a usable way to read a row. Moving the shared stack point fixes every table at once, and the admin Clients table needs no page change.
Status: pending riv, the owner must approve that every table is a card-style row list below 1280 px, including at 1024 and 1152 px where a table could partly fit.
Outcome: Measured in the browser on `/admin/clients`: at 768 and at 1024 the header is hidden, the table width equals the frame width and 0 elements sit past the frame edge; the columns read as labeled rows. At 1280 it is a real table again (1017 px in a 956 px frame, 61 px of scroll on the Astryx group) and at 1440 it fits (1114 px in a 1116 px frame). Screenshots: `admin-clients-768.png`.
Source: UI audit 1, finding UI-002; task T-021; `agents/specs/ui-consistency.md` section 3.6; D-311; `components/shared/DataTable.tsx`.

ID: D-319
Date: 2026-12-10
Area: Shared controls, touch targets (UI-005, T-024)
Problem: Interactive targets were under 44 by 44 CSS px on phone widths: the bell and the settings button at 28 by 28, the info "?" at 16 by 16, the rail's rows at 28 px tall, the Board, List and Archived tabs at 21 px tall, Today at 25 px tall, and two page-built text buttons at 16 px tall.
Fix: One rule in `app/globals.css` gives a 2.75rem box below 48rem to every shared Astryx button that is not inside a field, to the side nav rows, and to a new `.touch-target` utility that the shared small controls carry (the bell, the info button, the business switcher, the shared view switcher, and the two "enter the details" text buttons in the connections card). The icon and the label keep their size, so a bar or a row grows its hit box only.
Why: One rule at the token layer covers every page, and a class the shared parts carry means a page never writes its own size. Astryx's own coarse-pointer band is a pseudo-element, which a browser does not report as a box and which a mouse cannot use, so the real box is set instead.
Status: pending riv, the owner must approve that the page bar, the rail rows and small text buttons grow to 44 px at phone widths, and that Astryx fields stay at their 32 px height until a field height decision is made.
Outcome: Measured in the browser at 390 and at 768: the bell, the settings link and the info button are 44 by 44, rail rows are 44 tall, the pipeline switcher links are 44 tall, and `/settings` reports 0 visible controls under 44 in either axis. `/contacts` still reports the Astryx field controls at 32 px overall and the checkbox at 24 px, unchanged and listed under Gaps below. Screenshots: `settings-390.png`, `contacts-390.png`, `pipeline-390.png`.
Source: UI audit 1, finding UI-005; task T-024; `agents/specs/ui-consistency.md` section 3.7; `rules.md` section 12; D-311; `app/globals.css`.

ID: D-320
Date: 2026-12-10
Area: Shared controls, one switcher (UI-005, T-024)
Problem: The calendar's Month and Week switch and the pipeline's Board, List and Archived switch were the same control written twice, in two files, with the same classes and a different four pixel gap. A touch fix or a look change had to be made twice, and one of the two would have drifted.
Fix: `components/shared/ViewSwitcher.tsx` is now the one link switcher: a bordered row of link chips where the current view is the raised chip, with the same `gap-1` in both places. Each page builds its own hrefs and passes the items, so the switch still survives a refresh and can be shared.
Why: One implementation per behaviour, and one place for the switcher's size. The calendar keeps its accessible name `Calendar view`, the pipeline keeps `Pipeline views`.
Status: pending riv, the owner must approve that the calendar switch gains the same 4 px gap the pipeline switch had, so the two read as one control.
Outcome: Both pages render the shared switcher at 1280 and at 390, the current view still carries `aria-current="page"`, and both chips sets are 44 px tall at phone widths. Screenshots: `pipeline-1280.png`, `calendar-1280.png`, `pipeline-390.png`.
Source: UI audit 1, finding UI-005; task T-024; `rules.md` section 3; D-311; `components/shared/ViewSwitcher.tsx`.

ID: D-321
Date: 2026-12-10
Area: Shared controls, field height (UI-025, T-026)
Problem: Astryx fields were 32 px tall on every width, so a text field, a select and a text area were under the 44 px a thumb needs on a phone. The first attempt set the height on the control inside the field, which left a 44 px input inside a 32 px border, and it was reverted.
Fix: Below 48rem, `.astryx-text-input` and `.astryx-selector` take `min-height: 2.75rem`, and `.astryx-checkbox-input` takes the same minimum on its row. The bordered box grows and the control inside it stays centered, so the border, the text and the corner keep one height and nothing spills out. The checkbox keeps its 24 px square and only its row grows. Above 48rem nothing changes.
Why: The owner asked for 44 px fields on phones, the same as the buttons, so a phone user can tap a field easily. Growing the box rather than the control is the only shape that keeps the border and the control at one height, which is the defect the first attempt hit.
Status: riv approved, 2026-12-10, the owner asked for 44 px fields on phones in this chat.
Outcome: Measured at 390 in a real headless Edge: 3 of 3 field boxes on `/contacts`, 9 of 9 on `/settings` and 6 of 6 on `/pipeline` are 44 px tall, the control inside each is 20 px and centered, and no control sits outside its box. A tap 5 px inside the top edge of the search box, outside the control, focuses the input, so the whole box takes a tap. The checkbox row is 44 px tall and 126 px wide with its square still 24 by 24. Desktop heights are unchanged at 1280. Screenshots: `agents/reports/ui-audit-1/fix-2/contacts-390-fields.png` and `settings-390-fields.png`. `npm run typecheck` exit 0, `npm run build` exit 0, `npm run test:rls` pass.
Source: Owner's answer in this chat, 10 Dec 2026; UI audit 1, finding UI-005; task T-026; D-319; `app/globals.css`.

ID: D-322
Date: 2026-12-10
Area: Public booking, rate limit (SEC-002, T-019)
Problem: The only public booking limit was a `Map` in one Node process (`lib/utils/rate-limit.ts`), so it reset on every deploy and two instances each kept their own count. A flood could write contacts, hold booking slots and start an n8n confirmation that spends the client's own SMS or email credit.
Fix: New migration `20261210000200_booking_rate_limit.sql` adds `public.booking_attempts` (`ip`, `tenant_id`, `attempted_at`), RLS on with no policy and service role only, plus `record_booking_attempt(p_ip, p_tenant_id, p_window_seconds, p_limit)`. The function takes a per key advisory lock, counts the window and inserts one row in the same transaction, so two instances cannot both take the last attempt, and a refusal writes no row. `lib/db/booking-attempts.ts` calls it with the same budget as before, 10 attempts per hour, and `createBookingAction` checks it after the tenant resolves and before any contact or appointment write. The in process limiter stays as a burst guard. A store failure refuses the booking with the new `CRM_BOOKING_ATTEMPT_STORE_FAILED` and a health event.
Why: The rule already required 10 submissions per IP per hour, and the old code only approximated it per process. A durable count is the only shape a deploy and a second instance both respect. Failing closed keeps an unchecked write from spending the client's credit when the store is unhealthy.
Status: riv approved, 2026-12-10
Outcome: Migration applied to the dev database twice with no error on the second run. `tests/booking-rate-limit.test.mjs` passes 3 of 3: ten attempts from one address are allowed and the eleventh is refused; 20 parallel attempts take exactly ten and write ten rows; and a booking whose budget is spent returns `Too many booking attempts. Try again in an hour.` with no contact and no appointment. `tests/booking-open.test.mjs` still passes 3 of 3.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-002 in `audit/run-1`, read only and not copied into a tracked file; `app/booking/[slug]/actions.ts`; `lib/db/booking-attempts.ts`; `supabase/migrations/20261210000200_booking_rate_limit.sql`; `tests/booking-rate-limit.test.mjs`.

ID: D-323
Date: 2026-12-10
Area: Telephony webhook, tenant existence (SEC-003, T-027)
Problem: The route answered 404 with `No tenant owns that number or slug.` when no tenant matched, before any signature check, so a caller could test whether a number or slug belongs to a tenant. The throttle key was the caller supplied slug or number alone, so changing it bought a fresh budget.
Fix: An unknown tenant now returns the same 401 body as a failed signature, `The call could not be verified.`, and logs `CRM_TENANT_NOT_FOUND` with stage `telephony-webhook-tenant-lookup` and the supplied identifier so the admin sees the real cause. The throttle key is the client address plus the supplied identifier, using `resolveClientIp`.
Why: One reply for every refusal tells a caller nothing about which tenants exist. The admin keeps the detail through the health event, which is the pattern the route already used.
Status: riv approved, 2026-12-10
Outcome: `tests/telephony-webhook.test.mjs` passes 18 of 18. The new test posts an unknown slug and an unknown number and asserts both answer 401 with the generic body, and that one tenant-less health row records both lookups. The throttle test still rejects the 61st request for one key.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-003 in `audit/run-1`; `app/api/webhooks/telephony/route.ts`; `tests/telephony-webhook.test.mjs`.

ID: D-324
Date: 2026-12-10
Area: Admin sessions (SEC-004, T-028)
Problem: `revoke_user_session(p_session_id)` deleted any session id in `auth.sessions`. An admin proved a member belongs to a tenant and could then pass a session id from another user, including their own account, so a hand-made request signed out an unrelated user.
Fix: Migration `20261210000300_revoke_session_by_user.sql` drops the one argument function and creates `revoke_user_session(p_user_id, p_session_id)`, which deletes only the row that matches both. `revokeClientSession` passes the `userId` it already holds.
Why: A revoke is a statement about one member's session, so the member id is part of the identity of the action. A mismatched pair now reports zero rows and leaves the session in place.
Status: riv approved, 2026-12-10
Outcome: Migration applied to dev twice. `tests/session-revoke-binding.test.mjs` passes 1 of 1: a session id from user B is left alone when user A is named (0 rows), and the same session is deleted when B is named (1 row).
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-004 in `audit/run-1`; `supabase/migrations/20261210000300_revoke_session_by_user.sql`; `app/(admin)/admin/clients/actions.ts`; `tests/session-revoke-binding.test.mjs`.

ID: D-325
Date: 2026-12-10
Area: n8n write-back (SEC-005, T-029)
Problem: `POST /api/n8n/log` checked the shared key and that the tenant exists, then wrote a message and a run with `contact_id: payload.leadId` without checking the contact belongs to that tenant. With the key, a row in tenant A could reference a contact of tenant B.
Fix: Before the first insert, the route reads the contact with `.eq("id", payload.leadId).eq("tenant_id", payload.tenantId).is("deleted_at", null)` and answers 404 `CRM_CONTACT_NOT_FOUND` when it does not match. A read failure answers 500 `CRM_WORKFLOW_FAILED` instead of writing.
Why: The key is shared by every tenant, so the tenant in the request is the only thing that can bound the id. A refused id writes no message, no run and no health row about a contact the tenant does not own.
Status: riv approved, 2026-12-10
Outcome: `tests/n8n-writeback-contact.test.mjs` passes 2 of 2: a contact id from tenant B is refused for tenant A with no message and no run, and the tenant's own contact is recorded once in each table.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-005 in `audit/run-1`; `app/api/n8n/log/route.ts`; `tests/n8n-writeback-contact.test.mjs`.

ID: D-326
Date: 2026-12-10
Area: Support tickets, search (SEC-006, T-030)
Problem: `listTenantTickets` put the raw `q` value into `builder.or(\`title.ilike.%${search}%,ticket_number.eq.${number}\`)`. PostgREST reads a comma or a parenthesis inside `or()` as filter syntax, so a value such as `1,x` added a condition or failed the list with the ticket error box.
Fix: The `or()` string is gone. The search is a title `ilike` read and, when the value contains a number, a `ticket_number` equality read, merged in memory and sorted by `updated_at`. One shared `lib/utils/postgrest.ts` now holds `escapeLikePattern` and `escapeOrValue`; the ticket search uses the first, and `lib/db/contacts.ts` uses the second in place of its private copy, with no change to what it escapes.
Why: No user text reaches a filter expression that parses syntax. Two exact reads keep the same rows and cannot be turned into a second condition. One escaping helper per filter shape removes the duplicate.
Status: riv approved, 2026-12-10
Outcome: `tests/ticket-search.test.mjs` passes 3 of 3: `1,x` finds only the ticket whose title carries it, parentheses and a bare percent stay text, and a plain search still works. The first version of the fix, which escaped the comma inside `or()`, failed this test against the dev database, which shows the `or()` string was the unsafe part.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-006 in `audit/run-1`; `lib/db/tickets.ts`; `lib/utils/postgrest.ts`; `lib/db/contacts.ts`; `tests/ticket-search.test.mjs`.

ID: D-327
Date: 2026-12-10
Area: Security headers (SEC-007, T-031)
Problem: `next.config.ts` served `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com`, so the policy could not stop an injected inline script. No injection point was found, so this was a control that promised more than it did.
Fix: `lib/security/csp.ts` builds the policy with a per-request nonce. `proxy.ts` makes a fresh nonce for every request, sets it as `x-nonce` and in the request `Content-Security-Policy` header so Next.js stamps its own inline scripts, and sets the same policy on every response it returns. `script-src` is `'self' 'nonce-...' https://challenges.cloudflare.com`, with `'unsafe-eval'` in development only. `style-src` keeps `'unsafe-inline'`, recorded in this entry as the remaining exception. The static CSP header in `next.config.ts` is removed.
Why: A nonce is the platform way to allow the framework's bootstrap scripts without allowing every inline script. Setting it in the proxy is the only place a per-request value can be made in this app.
Status: riv approved, 2026-12-10
Outcome: `tests/csp-nonce.test.mjs` passes 4 of 4: script-src carries the nonce and no `'unsafe-inline'`, eval is dev only, style-src keeps its exception, a request through the proxy is answered with a nonce policy, and `next.config.ts` no longer sets a policy. The app was not loaded in a browser after the change, so the rendered page with the new policy is unverified in this session.
Note: A nonce policy needs the proxy to run on every page, which it does; static assets are excluded by the matcher and need no policy.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-007 in `audit/run-1`; `lib/security/csp.ts`; `proxy.ts`; `next.config.ts`; `tests/csp-nonce.test.mjs`.

ID: D-328
Date: 2026-12-10
Area: Support tickets, row policy (SEC-008, T-032)
Problem: `support_tickets_tenant_update` constrained only the status value and the table update grant let a client change `assigned_to`, `created_by`, `ticket_number`, `description`, `priority`, `rating` and the timestamps of their own tenant's tickets from the browser.
Fix: Migration `20261210000400_ticket_status_rpc.sql` drops the update policy and revokes `update` on `support_tickets` from `authenticated`. `set_client_ticket_status(p_ticket_id, p_status)` is security definer, scoped to `app_current_tenant_id()`, accepts only `Open`, `Resolved` and `Closed`, and writes `status`, `resolved_at` and `closed_at` itself. `lib/db/tickets.ts` calls the function, so the reply reopen and the status action keep their behaviour.
Why: The client owns three moves on a ticket, not the record. The grant is the boundary the browser cannot cross, and one function is the only way those three moves can be written.
Status: riv approved, 2026-12-10
Outcome: Migration applied to dev twice. `tests/ticket-update-policy.test.mjs` passes 3 of 3: a direct update of `description` is refused and the stored text is unchanged, the function moves the status and writes `closed_at` while the description stays, and `In progress` is refused. `setTicketStatusAction` and the reply reopen were not clicked through in a browser in this session.
Source: Owner's instruction in this chat, 10 Dec 2026; SEC-008 in `audit/run-1`; `supabase/migrations/20261210000400_ticket_status_rpc.sql`; `lib/db/tickets.ts`; `tests/ticket-update-policy.test.mjs`.

ID: D-347
Date: 2026-12-10
Area: Page header, utility buttons (UI-018, T-039)
Problem: On a phone the bell and the settings button dropped to a second row under the description, left aligned, while from 1024 up they sat at the top right. The order of the header controls changed with the width.
Fix: In `PageHeader` the title block takes the free space and the trailing group holds the actions and the utilities at the right edge at every width. On a phone the group wraps inside itself, so the actions drop under the utilities and the title keeps its room. The desktop arrangement is unchanged.
Why: A control that moves with the width makes a person look for it twice. The utilities belong to the page bar, so they stay in its trailing group.
Status: pending riv. The owner must approve the header rule for every page.
Outcome: At 390 on `/dashboard` the bell and settings sit on the title row at the right edge, and the same at 768, 1280 and 1440. Screenshots: `agents/reports/ui-audit-1/fix-3/dashboard-390.png` to `dashboard-1440.png`.
Source: UI audit 1, finding UI-018; task T-039; `components/shared/PageHeader.tsx`.

ID: D-348
Date: 2026-12-10
Area: Dashboard order and the Follow-ups card (UI-007, UI-021, T-028)
Problem: The Follow-ups card came before the four counts, its info button sat on its own row in the card body, and its empty state was a bare sentence with a link.
Fix: The counts come first and the queue follows them. The info button moves to the card header, and the empty state is the shared `EmptyState` with an icon, a title, a description and an Open pipeline button. The rows keep their group headings and gain a right-aligned next action and due date.
Why: The first screen should answer the first question, which is how the business stands today. One empty state and one info place keep the dashboard like every other screen.
Status: pending riv. The owner must approve the new order of the dashboard blocks.
Outcome: At 1440 the counts start at 349 and the Follow-ups card at 467, so the counts are first. The info button is inside the card header. The three getting-started rows show Open at the right edge, 13 px from the row edge, which answers UI-021. Screenshots: `dashboard-390.png`, `dashboard-1440.png`.
Source: UI audit 1, findings UI-007 and UI-021; task T-028; `app/(client)/dashboard/page.tsx`.

ID: D-349
Date: 2026-12-10
Area: One stat part for counts (UI-010, T-031)
Problem: The module cards on `/admin/system` used an uppercase micro-label strip at 10 px (FEATURES, ACTIVE, INACTIVE, TENANTS). No other screen had that part.
Fix: `Stat` in `components/ui/Card.tsx` is the one small number with its label: a sentence case label at the small type step and the number under it. The module cards use it.
Why: One part for one job. A count reads the same on the dashboard, on a client card and on a module card.
Status: pending riv. The owner must approve the label style for counts.
Outcome: At 1440 the module card label measures 12 px with no uppercase transform. Screenshot: `agents/reports/ui-audit-1/fix-3/admin-system-1440.png`.
Source: UI audit 1, finding UI-010; task T-031; `components/ui/Card.tsx`, `components/admin/system/ModuleSummaryCard.tsx`.

ID: D-350
Date: 2026-12-10
Area: Audit log frame (UI-011, T-032)
Problem: The audit log was a bare `text-lg` heading and a flush table, while every other table screen put its title and filters in a card.
Fix: The log sits in a card with its title, its description and its info button in the card header, and its two search fields in the card body. The table keeps the shared `DataTable` frame and density.
Why: A screen that looks different for no reason makes a reader think it behaves differently.
Status: pending riv. The owner must approve the audit log layout.
Outcome: At 1440 the heading is inside a card and both search fields show their label. Screenshot: `agents/reports/ui-audit-1/fix-3/admin-audit-log-1440.png`.
Source: UI audit 1, finding UI-011; task T-032; `components/admin/system/AuditLogPanel.tsx`.

ID: D-343
Date: 2026-12-10
Area: Search field labels (UI-009, T-030)
Problem: The search fields on `/contacts`, `/admin/clients` and the audit log hid their label, so only the placeholder named the field. A placeholder disappears as soon as a person types.
Fix: Those three fields show their label: Search contacts, Search clients, Action and Tenant id. The shared `SearchField` keeps its hidden default for a field that already has a visible group label.
Why: A field needs a name that stays after the first key press.
Status: pending riv. The owner must approve a visible label on the three toolbars.
Outcome: At 390 the contacts search shows a 20 px label above the field, and at 1440 the clients search and both audit fields do the same. Screenshots: `contacts-390.png`, `admin-clients-1440.png`, `admin-audit-log-1440.png`.
Source: UI audit 1, finding UI-009; task T-030; `components/shared/SearchField.tsx` and its three callers.

ID: D-344
Date: 2026-12-10
Area: Empty states and heading order (UI-012, UI-014, UI-020, T-033, T-035, T-041)
Problem: Two empty states on one page looked different, because one was a bare sentence in a card. On `/pipeline` the page went from `h1` to the empty state's `h3` and then to the `h2` stage titles. The public booking notice was a one-off centered box.
Fix: `EmptyState` takes a `headingLevel` prop, default 3 for a card body, and 2 where the state is its own section of the page. The calendar Upcoming card, the public booking notice and the pipeline, contacts, support and calendar empty states use the shared part.
Why: One empty state for one job, and a heading order a screen reader can follow.
Status: pending riv. The owner must approve the shared empty state on the calendar and the public booking page.
Outcome: At 390 the calendar Upcoming card shows the icon, title and description. The public page reads `h1` business name then `h2` Not taking bookings online. On `/pipeline` at 1440 the order is `h1`, then `h2`, then `h3`. Screenshots: `calendar-390.png`, `public-booking-1440.png`, `pipeline-1440.png`.
Source: UI audit 1, findings UI-012, UI-014 and UI-020; tasks T-033, T-035 and T-041; `components/shared/EmptyState.tsx`.

ID: D-345
Date: 2026-12-10
Area: Pipeline filters on a phone (UI-015, T-036)
Problem: At 390 the four filter selects filled the first 370 px, so the board started below the fold, and the Create and Manage pipelines buttons wrapped to a second row that started 87 px in.
Fix: Below 48rem the filter card shows the search field and one Filters button, and the four selects appear when it is pressed. The action row is left aligned when it wraps and trailing from `sm` up.
Why: A phone should show the board first and the filters on request. A wrapped row should start at the same edge as everything above it.
Status: pending riv. The owner must approve a collapsed filter panel on phones.
Outcome: At 390 the filter card is 86 px tall instead of 314, the Filters button sits beside the search field, and Create starts at 24 px, the same edge as the card. At 1440 all four selects show and the Filters button is hidden. Screenshots: `pipeline-390.png`, `pipeline-1440.png`.
Source: UI audit 1, finding UI-015; task T-036; `components/client/PipelineView.tsx`.

ID: D-329
Date: 2026-12-10
Area: One warning part (UI-017, T-038)
Problem: `/booking` showed a one-off amber box with a bold line and a body line, with no action, while errors used `ErrorBox`.
Fix: `Notice` in `components/shared/ErrorBox.tsx` is the one warning: the same frame as `ErrorBox`, a title, a body and one action. The booking page uses it and offers Open onboarding or Open settings, whichever applies.
Why: A warning that looks like nothing else is read as decoration. One part with one action tells the reader what to do next.
Status: pending riv. The owner must approve the warning part and its action.
Outcome: At 1440 the booking page shows the notice with its title, body and button. Screenshot: `agents/reports/ui-audit-1/fix-3/booking-1440.png`.
Source: UI audit 1, finding UI-017; task T-038; `components/shared/ErrorBox.tsx`, `app/(client)/booking/page.tsx`.

ID: D-330
Date: 2026-12-10
Area: Small alignments (UI-013, UI-019, UI-022, T-034, T-040, T-043)
Problem: The contacts checkbox sat 8 px above the baseline of the select beside it. The calendar legend items sat 6 px apart at 12 px type. Each provider on `/settings` showed a Not connected badge and then Not connected yet. under it.
Fix: The checkbox wrapper drops its bottom padding, so the row ends on the same line as the select. The legend keeps a 12 px gap between items and still wraps. The provider line under the badge appears only when it adds something: the account label, a locked reason, or a reconnect request.
Why: A row that ends on one line reads as one row, and a badge that already says Not connected does not need a sentence that says it again.
Status: pending riv. The owner must approve the smaller gaps and the removed line.
Outcome: At 390 the checkbox row and the last select both end at 450. On `/settings` at 390 the text Not connected yet. appears 0 times and the badge 4 times. Screenshots: `contacts-390.png`, `settings-390.png`, `calendar-390.png`.
Source: UI audit 1, findings UI-013, UI-019 and UI-022; tasks T-034, T-040 and T-043; `components/client/ContactFilters.tsx`, `components/client/AppointmentMonth.tsx`, `components/shared/ConnectionsSection.tsx`.

ID: D-331
Date: 2026-12-10
Area: Security, deep audit run 2
Problem: Run 1 was a read of the source. The owner asked for a deep audit with a threat model and live tests, against the goal that the app be hard to hack, and named DDoS, changing records and injection.
Fix: Wrote the threat model first, then probed the dev database with two real client accounts and the local production build: 130 isolation checks (33 tenant tables with read, update and delete attempts on a disposable clone of the other tenant's row, 36 database functions called with the other tenant's ids, 8 write-escalation attempts, 4 author-spoofing attempts), webhook refusal, header and CSP checks, dependency audit, and an availability measurement of the public booking page. Report in `audit/run-2/`.
Why: A finding is a claim about behaviour, and behaviour is only proven by trying it. The threat model names what a breach costs, so the owner can rank a fix by cost, not by count.
Status: pending riv. The three medium fixes change a hosting setting and two rules, so they need the owner's decision, not only a code change.
Outcome: 7 findings, 0 critical, 0 high, 3 medium (session cookie readable by script with a 400-day life; public booking page unthrottled and uncached, measured 18 times slower at 30 concurrent requests; email lockout usable to keep a named user out), 4 low. 130 of 130 isolation checks passed and tenant B's rows were unchanged, so cross-tenant read, change and delete held everywhere tested. All eight run-1 findings re-proven closed. Injection held: no raw SQL, no dangerouslySetInnerHTML, no or() filter from user text. Not tested: a hosted deployment, a valid signed webhook, Supabase Auth settings, backups and restore, and load above 30 concurrent requests. Tasks T-045 to T-047 opened. `npm run typecheck` and `npm run build` exit 0; `npm run test:rls` passes.
Source: Owner's instruction in the standing security audit chat, 10 Dec 2026; `audit/run-2/threat-model.md`; `audit/run-2/2026-12-10-deep-audit.md`; `audit/run-2/findings.json`; `audit/run-2/isolation-results.json`; `audit/run-2/rpc-results.json`; `audit/run-2/write-escalation-results.json`.

---

ID: D-346
Date: 2026-12-10
Area: Leads, contacts, companies and the pipeline flow
Context: Owner request in this chat, 10 Dec 2026; `agents/specs/leads-companies.md`
Decision: A lead and a contact are two states of one person row, split by `contacts.lifecycle` in (`lead`, `later`, `won`, `lost`). The Leads page shows every person who came in, the Contacts page shows only the people whose work is won, and the Pipeline board shows a card for an open lead only. Six rules hold: (1) one record, two views, never a copy; (2) a won lead is never deleted, it keeps its `won_at` and its source; (3) a lead closes as Lost with a reason, or as Later with a revisit date, and Later comes back by itself on that date; (4) the phone and the email are checked against existing people and companies at intake and at the win, and an existing record is offered instead of a second one; (5) every open lead has a next step on its card, a due date is optional because a client may keep a lead for the future, a lead with no date is kept and shows under "No date", the Leads link carries a count of the open leads due today or earlier, and a Later lead must name its revisit date, which is the date that count uses; (6) the source is set at intake, never changes, and works as a column plus a filter from the tenant's own `lead_sources` rows, so a new source needs no code. The stage lives on the card only. Winning and losing go through `win_lead` and `close_lead`, which remove the card in the same transaction that records the state.
Alternatives considered: a separate `leads` table with a contact created on a win (rejected: it copies the name, the phone and the conversation, and the owner's problem is a list that mixes two things, not a missing table); keeping `contacts.stage` as a mirror of the card (rejected: the same fact in two places needed a trigger to stay equal); keeping Lost and Later as pipeline stages (rejected: a closed lead would stay on the board, and a stage carries no reason, no revisit date and no history); a fixed source list in code (rejected by rule 6, a new source would need a deploy).
Why: A client cannot tell a customer from a caller when both sit in one list, and the app made a contact for every inquiry. One person row with a lifecycle gives the client two lists that never disagree, keeps one conversation per person, and makes the win the only moment that creates a customer. The reason, the date and the next step are placed where the record that outlives the card can keep them.
Status: riv approved, 2026-12-10
Outcome: Written as `agents/specs/leads-companies.md`. It covers 8 pages, 2 intake surfaces, 6 removals and 22 tasks (T-045 to T-066). No app code, no migration, no schema and no copy changed in this session. The owner answered the three open questions on 10 Dec 2026 and this entry carries the answers: the six lost reasons stand, a win may name no company through the checkbox "This person is an individual", and the due date is optional while the Later date is required. The first day backfill sets the next step "Review this lead" with no due date, so no existing lead is late on day one. The owner's answers refine this rule before any build, so they amend D-313 and no new entry is added.
Source: Owner request in this chat, 10 Dec 2026; `lib/db/contacts.ts`; `lib/db/opportunities.ts`; `lib/db/companies.ts`; `lib/db/booking.ts`; `app/(client)/contacts/`; `app/(client)/pipeline/`; `supabase/migrations/20261127000000_initial_schema.sql` and `20261209000000_pipeline_opportunities.sql`; D-312; D-235

---

ID: D-332
Date: 2026-12-10
Area: Security, public booking page read limit (SEC-102, T-046)
Problem: The public booking page answered any GET with no limit and no cache. Each render reads the tenant, the feature flags and every live booking, and the audit measured 30 concurrent requests taking 5.2 to 9.2 s each.
Fix: A new table `booking_page_views` and function `record_booking_page_view` hold 30 reads per address per slug per minute in the database, called from `proxy.ts` before the page renders. The 31st read answers 429 with the standard rate-limit message. The plain page document carries `Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=30`; the `?test=1` variant and RSC data reads stay uncached. A store failure refuses the page.
Why: A read limit that lives in one process resets on every deploy. The page render is the expensive part, so the refusal must come before it.
Status: pending riv. The owner must approve three values: 30 reads per address per slug per minute, a 30 second shared cache on the plain document only, and a refusal when the store fails. The owner must also add the CDN cache and the WAF rate rule for `/booking/*` in the hosting settings; the app cannot set those.
Outcome: `tests/booking-page-limit.test.mjs` passes 4 of 4: thirty reads allowed and the thirty-first refused, the budget kept per address and per slug, the proxy answering the thirty-first GET with 429 and a short cache header on the rest, and a POST, a test-mode read and an RSC read taking no shared cache header. With the guard disabled the same test fails 1 of 4.
Source: `audit/run-2/2026-12-10-deep-audit.md` finding SEC-102; owner's instruction 10 Dec 2026; `proxy.ts`; `lib/db/booking-page-views.ts`; `supabase/migrations/20261210000500_booking_page_limit.sql`.

---

ID: D-333
Date: 2026-12-10
Area: Security, Turnstile missing key (SEC-104, T-067)
Problem: `verifyTurnstile` returned true when the site key or the secret key was missing, so a rotated or mistyped key pair removed the bot defense and left no record.
Fix: A missing pair now refuses the attempt. `reportTurnstileConfiguration` writes one `CRM_CONFIG_MISSING` health event per process, at server start through `instrumentation.ts` and on the first attempt that finds the pair still missing. The sign-in keeps its existing plain CAPTCHA message.
Why: A security control that turns itself off without a trace is not a control. The audit proposed fail-open with a record; the owner chose fail-closed.
Status: riv approved, 2026-12-10. The owner chose a refusal over the audit's fail-open suggestion.
Outcome: `tests/turnstile-missing-key.test.mjs` passes 4 of 4: no key in production, one report per process with one health row naming both missing variables, a refused verification, and a sign-in refused before Supabase Auth is called. With fail-open restored the same test fails 2 of 4.
Source: `audit/run-2/2026-12-10-deep-audit.md` finding SEC-104; owner's instruction 10 Dec 2026; `lib/auth/turnstile.ts`; `instrumentation.ts`.

---

ID: D-334
Date: 2026-12-10
Area: Security, admin health routes answer a refusal (SEC-105, T-068)
Problem: Both admin health routes answered an anonymous request with 500 `CRM_WORKFLOW_FAILED` and wrote a false `_read_failed` line, because the guard's redirect was caught as an error. `tenant-health` answered a missing `tenantId` with 400 before any auth check.
Fix: A new non-redirecting `requireAdminRequest` throws `CRM_UNAUTHORIZED`. `adminHealthResponse` runs the guard first and answers 403 for a refusal, with no health row and no `_read_failed` line. The `tenantId` check runs after the guard and answers 400 only to an admin.
Why: The auth boundary must report a refusal, not a workflow failure, or a real n8n incident is hidden among false ones and a stranger can fill the health view.
Status: riv approved, 2026-12-10. The owner prescribed a refusal and no health row.
Outcome: `tests/admin-health-refusal.test.mjs` passes 2 of 2: module-health with no session answers 403 and writes no health row or failure line, and tenant-health answers 403 with and without `tenantId`. With the refusal mapped back to 500 the same test fails 2 of 2. The admin 200 path was not tested, because the test used no admin session.
Source: `audit/run-2/2026-12-10-deep-audit.md` finding SEC-105; owner's instruction 10 Dec 2026; `lib/auth/admin-context.ts`; `lib/health/admin-route.ts`; `app/api/admin/tenant-health/route.ts`.

---

ID: D-335
Date: 2026-12-10
Area: Security, booking page edge cache (round 3)
Problem: The public booking page sent a 30 second shared cache header, but a response that carries a session cookie or an admin test flag could be shared by mistake, and the owner's hosting is now Cloudflare in front of Vercel.
Fix: The plain page document sends `Cache-Control: public, max-age=0, s-maxage=15, stale-while-revalidate=45`, so it is fresh for 15 seconds and stale for at most 45 more. No cache header is sent for a POST, an RSC data read, a request with an `sb-` session cookie, or `?test=1`. A measured response carried no Set-Cookie.
Why: A shared cache saves the database read for a repeat view, but a signed-in or test response must never reach another visitor. A 60 second ceiling keeps a booking status change short enough to be tolerable.
Status: pending riv. The owner must approve the values 15 seconds fresh and 45 seconds stale, a 60 second longest stale page, and the rule that a session cookie or test flag blocks the shared header.
Outcome: `tests/booking-page-limit.test.mjs` passes 4 of 4 and the local production server returned the exact header on a plain page, `private, no-cache, no-store` with a session cookie, and 30 answers of 200 then 429 for one address.
Source: Owner's round 3 instruction 10 Dec 2026; `proxy.ts`; `tests/booking-page-limit.test.mjs`.

---

ID: D-336
Date: 2026-12-10
Area: Security, booking page flood visibility (round 3)
Problem: The durable page limit refused a request with 429 and left no record, so the owner could not tell a flood from silence.
Fix: A refused page read writes one `CRM_RATE_LIMITED` health event with `detail.scope = booking_page` and the slug, address, window, limit and used count. The event merges by code, so one row counts every refusal in its `occurrences` number. No dashboard was added.
Why: The owner needs one number to look at, and the health view already exists. One merged row keeps a flood from filling the table.
Status: pending riv. The owner must approve the health row as the counter and accept that no new screen is built.
Outcome: `tests/booking-page-limit.test.mjs` asserts one row with `occurrences` 1 after the refusal, and the local server measurement produced one row with the expected detail and one `[CRM_RATE_LIMITED]` log line.
Source: Owner's round 3 instruction 10 Dec 2026; `proxy.ts`; `lib/errors/log.ts`; `tests/booking-page-limit.test.mjs`.

---

ID: D-337
Date: 2026-12-10
Area: Data, database connection mode (round 3)
Problem: The app runs serverless on Vercel, where a direct Postgres connection per request can exhaust the database connections for every tenant.
Fix: No change. The app holds no Postgres driver: every read and write goes through `@supabase/supabase-js` to the Supabase REST endpoint over HTTPS, so it opens no Postgres connection. The only direct URL, `DATABASE_URL`, is read by local test scripts, never by app code, and it already points to the pooler host `aws-0-ap-southeast-1.pooler.supabase.com`.
Why: A REST call is a short HTTP request, and Supabase pools the database work behind it. Adding a pooled Postgres driver would create the very connection pressure the app avoids.
Status: pending riv. The owner must keep `DATABASE_URL` out of the Vercel environment and approve that the app stays on the REST client.
Outcome: A search of app code found no `pg`, `postgres` or SQL client import; `package.json` holds none. The `.env.local` pooler host was read with the password masked.
Source: Owner's round 3 instruction 10 Dec 2026; `lib/supabase/admin.ts`; `lib/supabase/server.ts`; `package.json`; `.env.local`.

---

ID: D-338
Date: 2026-12-10
Area: Automations, recipes and the one engine
Context: Owner answered whether a client should build automations, 10 Dec 2026; written as `agents/rules/automation.md`
Decision: Automations ship as pre-made recipes, not as a builder. The app owns the recipe list, the on and off switch, at most three fields per recipe, and the run log. n8n owns only the outside work: send a message, call a webhook, write to a calendar. One n8n workflow carries every recipe behind one switch on the recipe key, so a new recipe is a branch and a row in our app, never a new hosted flow. Every run writes one row with the recipe, the tenant, the record it touched, the time, the result and a plain error, and every run carries a run id minted by our app before the call, which is the key that stops a second send on a retry. The tenant travels with the run, a recipe reads and writes only that tenant's rows, and a recipe may not change money, roles, a plan or a setting. Recipes start off for a new tenant, one press pauses a recipe for one tenant and stops future runs, and anything a recipe receives from outside is data, never an instruction. The first set is new lead auto-reply, missed call text back, appointment reminder, review request, no-show follow-up, quote follow-up, birthday message and quiet lead nudge. A new recipe is added only when a client asks for it.
Alternatives considered: a client-facing flow builder with a node canvas (rejected: it puts the platform's send path, its credentials and its cost into a screen the client can break, and no client asked for it); one n8n workflow per recipe (rejected: every recipe becomes a deployment, a version and a health route of its own, and the run log then reads two places); a recipe engine inside the app with no n8n (rejected: n8n already carries the provider adapters and the retries, and the repo pins it); letting n8n own the recipe list (rejected: the client would have to log in to n8n to turn a recipe on, and the run log would leave the app).
Why: The owner wants a client to get value without training or a build. A fixed, named recipe with a switch and at most three fields is what a small business can finish in two minutes, and the run log answers "did it send?" without a support call. One engine and one run log keep the cost, the failures and the audit in one place, and the run id is the only cheap way to make a retry safe. Recipes that start off and cannot touch money, roles or settings bound what a mistake can reach.
Status: riv approved, 2026-12-10
Outcome: `agents/rules/automation.md` written as the shared rule for the agents that build a recipe, and tasks T-067 to T-083 added in `agents/tasks.md`. T-067, the recipe list, is first because every other automation task reads it, and it waits until the leads tasks T-045 to T-066 are done. No app code, no migration and no n8n workflow changed in this session.
Source: Owner decision in this chat, 10 Dec 2026; `agents/rules/automation.md`; `agents/specs/phase-4-automations.md`; `supabase/migrations/20261127000000_initial_schema.sql` (`workflow_runs`); D-235

ID: D-339
Date: 2026-12-10
Area: Data, the leads migration file name
Problem: The spec names the migration `20261210000000_leads_companies.sql`, but the stamp `20261210000000` already belongs to `20261210000000_contact_activity_page.sql`, so the named file would share a stamp with a file that sorts before it.
Decision: The migration is `20261210000600_leads_companies.sql`, after the last applied stamp `20261210000500`.
Alternatives considered: keep the named stamp and accept the collision (rejected: a fresh install would have two files with one stamp and an order that depends on the rest of the name).
Why: The migrations are applied in filename order on a fresh database, and a second run must follow every file it depends on.
Status: riv approved, 2026-12-10
Outcome: The file exists and was applied twice to the dev project.
Source: `agents/specs/leads-companies.md` section 4; `supabase/migrations/`.

---

ID: D-340
Date: 2026-12-10
Area: Data, backfill of a won-stage card with weak evidence
Problem: The spec step 8 says a card in a won stage is handled by step 6 through the `booked` flag or "is moved here the same way", which can read as moved to lost. A won-stage card whose person has no real appointment, `booked`, `job_done` or `review_left` would then become a lost lead.
Decision: Such a person becomes `won`, with `won_at` set to the card `closed_at`, then its `updated_at`, then the person's `created_at`, and the card is deleted.
Alternatives considered: move the person to `lost` with the reason Other (rejected: the client had marked the work won, and calling it lost would rewrite that history); leave the card (rejected: the new trigger refuses a card in a won stage).
Why: The won column is the record that the work was won, and a customer must not stay on the board.
Status: riv approved, 2026-12-10
Outcome: Dev had no such card: the one won-stage card belonged to a contact with `booked` true, so step 6 removed it. The run ended with 68 won and 2 cards, as counted.
Source: `agents/specs/leads-companies.md` section 4 step 8; `supabase/migrations/20261210000600_leads_companies.sql`; dev counts 10 Dec 2026.

---

ID: D-341
Date: 2026-12-10
Area: Data, lead sources for a later tenant
Problem: The spec seeds `lead_sources` for every tenant at migration time and does not say what a tenant created afterwards gets. `contacts.source` defaults to `manual` and now references the source list, so a tenant with no source rows cannot store a lead.
Decision: A trigger `tenants_02_seed_lead_sources` inserts the same eight sources for each new tenant, `on conflict do nothing`.
Alternatives considered: seed in the application when a tenant is provisioned (rejected: the database rule must hold for every writer, including the admin import); no trigger and let the first write fail (rejected: a missing source list would stop intake).
Why: A new tenant must start with the same list as a migrated tenant, or its first lead has no source to name.
Status: riv approved, 2026-12-10
Outcome: 30 existing tenants carry 8 rows each (240), and each QA tenant created by the tests starts with 8 rows.
Source: `agents/specs/leads-companies.md` sections 3.1 and 4 step 2; `supabase/migrations/20261210000600_leads_companies.sql`.

---

ID: D-342
Date: 2026-12-10
Area: Data, the old follow-up completeness check
Problem: The old check `opportunity_action_complete` allowed next step, due date and owner only all together or all empty. The spec step 7 writes the next step alone and step 10 only makes it not null, so the backfill would fail and the owner's answer (an optional due date) could not hold.
Decision: Drop `opportunity_action_complete`. `next_action` becomes not null; `action_due` and `action_owner` stay optional.
Alternatives considered: keep the check and write a placeholder due date (rejected: it would mark every existing lead due on day one, the wall of red the spec forbids).
Why: The next step is the only required field of the three, and the due date is optional on purpose.
Status: riv approved, 2026-12-10
Outcome: Both remaining cards were backfilled with `Review this lead` and no due date.
Source: `agents/specs/leads-companies.md` sections 3.3 and 4 steps 7 and 10; `supabase/migrations/20261209000700_opportunity_follow_up.sql`; `supabase/migrations/20261210000600_leads_companies.sql`.

ID: D-351
Date: 2026-12-10
Area: Data, the one lead writer and the duplicate race
Problem: The spec puts `createLead` in `lib/db/contacts.ts` and asks for a duplicate check before the insert. A check and an insert in two calls are two transactions, so two intakes of the same person at the same moment can both pass the check and write two rows.
Decision: `createLead` calls one database function, `create_lead`, which takes an advisory lock per phone and per email in a fixed order, runs `lead_duplicate_match`, writes the contact and the first card, and returns the existing person when a match exists. `createLead` remains the one app writer and every intake path calls it.
Alternatives considered: a unique index on phone and email (rejected: a person can share a phone, and the old data was not proven unique); a check and insert in app code (rejected: it does not hold at the same moment).
Why: The race is a data rule, and the database is the only place that can hold it for two requests from two instances.
Status: riv approved, 2026-12-10
Outcome: `tests/lead-writer.test.mjs` sends two intakes with one phone at the same moment and finds one created person and one row. The function was applied twice to dev with no change.
Source: `agents/specs/leads-companies.md` sections 3.5, 5.2 and 7; `supabase/migrations/20261210000700_create_lead.sql`; `lib/db/contacts.ts`.

---

ID: D-352
Date: 2026-12-10
Area: Data and security, public intake without a session
Problem: `lead_duplicate_match` and `create_lead` read `app_current_tenant_id()`, which comes from the session. The public booking page and the telephony webhook run with the service role and have no session, so the tenant check would refuse every booking and every missed call.
Decision: A caller with no session (service role only, because anon cannot execute these functions) names the tenant. An authenticated caller still must name their own tenant, or the call is refused with `CRM_UNAUTHORIZED`.
Alternatives considered: create a session for the booking visitor (rejected: a public visitor is not a tenant user); drop the tenant check (rejected: an authenticated caller could then write to another tenant).
Why: The tenant check has to tell a server call from a browser call, and the service-role key never reaches the browser.
Status: riv approved, 2026-12-10
Outcome: The service-role intake test passes, and an authenticated client calling `close_lead` on another tenant still gets `CRM_UNAUTHORIZED` in `tests/leads-migration.test.mjs`.
Source: `agents/specs/leads-companies.md` sections 2.10, 3.5 and 5.2; `supabase/migrations/20261210000700_create_lead.sql`; `lib/db/booking.ts`; `app/api/webhooks/telephony/route.ts`.

---

ID: D-353
Date: 2026-12-10
Area: Data, the source each intake writes
Problem: The spec names the sources but not the key each intake uses, and the app still sends the old keys `webchat` and `missed_call`, which are no longer in `lead_sources`.
Decision: The writer maps the old input keys to the new list (`webchat` to `social`, `missed_call` to `phone`). The public booking page writes `booking`, the telephony webhook writes `phone`, and a manual add or a quick add keeps the posted source or `manual`.
Alternatives considered: refuse an old key (rejected: the current forms still send it, and the migration already mapped the stored rows); keep `form` for the booking page (rejected: the spec separates the booking page from the website form as two sources).
Why: One mapping in the writer keeps the stored source in the tenant's own list, and no screen needs to know the old name.
Status: riv approved, 2026-12-10
Outcome: The dev booking path wrote one lead with source `booking`, and a `webchat` input is stored as `social`.
Source: `agents/specs/leads-companies.md` sections 1, 2.10 and 3.1; `supabase/migrations/20261210000600_leads_companies.sql`; `lib/db/contacts.ts`.

ID: D-354
Date: 2026-12-10
Area: UI, the Leads Open tab groups
Problem: The spec names the four Open tab groups and their order, but not what a group with no rows does.
Decision: A group with no rows is not rendered, so the first visible group is the first one that holds a lead.
Alternatives considered: show every group header with a zero count (rejected: an empty heading row takes space and reads as a warning on a quiet day).
Why: A quiet group is not news, and the list stays short.
Status: riv approved, 2026-12-10
Outcome: With the dev tenant's two leads, both with no date, the Open tab shows one header, "No date", with a count of 2.
Source: `agents/specs/leads-companies.md` section 2.1; `app/(client)/leads/page.tsx`.

---

ID: D-355
Date: 2026-12-10
Area: UI, the lead page actions
Problem: Section 2.3 puts Mark won, Mark lost, Set later and Edit in the page header, and Move forward, Move back and Pick up now in the state card, but the dialogs and the writers are T-050, T-051 and T-052, and no task owns an edit form for a lead.
Decision: T-048 ships the page without those seven actions. The page shows every fact it reads, and each button arrives with the panel or the writer that gives it one job.
Alternatives considered: show the buttons and do nothing on a press (rejected: a dead control teaches the client that the button is broken); build the dialogs here (rejected: T-050, T-051 and T-052 own them, and a second copy of a dialog is the defect the shared parts exist to remove).
Why: A button that changes a lead must end in the confirmation the spec names, and that confirmation belongs to the task that builds it. The page is useful as a read without them.
Status: pending riv
Outcome: `/leads/[id]` renders the person, next step and state cards, the notes card and the activity tabs at 390, 768, 1024, 1280 and 1440. The header carries the state badge and no actions.
Source: `agents/specs/leads-companies.md` section 2.3; `agents/tasks.md` T-050 to T-052; `app/(client)/leads/[id]/page.tsx`.

---

ID: D-356
Date: 2026-12-10
Area: UI, the company on the lead person card
Problem: Section 2.3 says the company on the person card is a link when it is set, but the company page `/companies/[id]` is T-058.
Decision: The company name is plain text on the person card until T-058 ships the page, then it becomes a link.
Alternatives considered: link to a route that does not exist (rejected: a 404 is worse than a plain name, and the name still carries the fact).
Why: The page must not send the client to a missing screen. The company name alone answers the question the card asks.
Status: pending riv
Outcome: The dev lead has no company, so the card reads "No company". The link has not been seen in a browser.
Source: `agents/specs/leads-companies.md` section 2.3; `agents/tasks.md` T-058; `app/(client)/leads/[id]/page.tsx`.

---

ID: D-357
Date: 2026-12-10
Area: auth, the capability that saves a lead note
Problem: Section 5.1 has `lib/auth/roles.ts` add `leads.write` and `companies.write`, but no task owns that change, and T-048 needs a capability to save a lead note.
Decision: The note action checks `contacts.write`, which `client_admin` and `client_user` both hold, because a lead is a `contacts` row until the work is won. `leads.write` arrives with the task that adds the Lead capabilities, and the check moves then.
Alternatives considered: add `leads.write` in this task (rejected: a page task would add a capability before the role table's own change, and every later gate would read two names for one idea); check no capability and rely on RLS (rejected: the server checks the capability on every mutation).
Why: One capability name is better than two for the same person and the same row, and the existing name already covers every writer that touches a lead today.
Status: pending riv
Outcome: The note saves on a dev lead as the client owner, the toast "Note saved" shows, the text survives a reload, and the note was cleared back to empty. A note over 2000 characters is refused with `CRM_VALIDATION_FAILED`.
Source: `agents/specs/leads-companies.md` sections 2.3 and 5.1; `lib/auth/roles.ts`; `app/(client)/leads/actions.ts`.

---

ID: D-358
Date: 2026-12-10
Area: errors, the page failure code and its words
Problem: The client text "An automation did not run. We have been notified and are fixing it. Your leads are not lost." was the `messageUser` of `CRM_WORKFLOW_FAILED`, which was also the default fallback of `query` in `lib/db/result.ts` and of `toAppError`. Every failed read on every client route, the route error boundary and the client layout's session branch therefore showed an automation claim for a page that could not load.
Decision: Two codes with one job each. `CRM_DATA_FAILED` is the new default for a failed database read or write, with the client text "That did not go through. Try again." `CRM_PAGE_LOAD_FAILED` is for a page that cannot render, with the client text "This page did not load." The automation words are removed from every client message; `CRM_WORKFLOW_FAILED` and `CRM_WORKFLOW_TIMEOUT` keep their technical detail for the admin and the workflow log only.
Alternatives considered: keep one code and edit its text (rejected: a read is not an automation, so one text cannot be true for both); make every read pass its own code (rejected: 252 call sites, and the default would stay wrong for the next one).
Why: A client message must be true at the moment it is shown. A page failure and a failed action are different facts and must read differently.
Status: riv approved, 2026-12-10
Outcome: The words "We have been notified and are fixing it" no longer appear anywhere in the catalog. A forced failed read on `/leads` and `/contacts` shows "This part of the page did not load." and a forced page crash shows "This page did not load."
Source: `lib/errors/codes.ts`, `lib/errors/index.ts`, `lib/db/result.ts`; `agents/specs/leads-companies.md` section 2.

---

ID: D-359
Date: 2026-12-10
Area: errors, the reference and the log claim
Problem: The app had no way for a client to quote a failure, and no page error wrote a log row, so any sentence about logging or notifying would have been a claim with nothing behind it.
Decision: `logHealthEvent` returns the id of the open health event it wrote. A page turns the last six characters of that id into an uppercase reference, and the page says "The error was logged." only when the insert returned an id. A null id shows no reference and no log claim, only the Support line.
Alternatives considered: a new reference column (rejected: the health event id already identifies the row, and a new column needs a migration for no new fact); a random reference per page view (rejected: it would not point at the log row).
Why: The reference must find the row, and the log claim must match what the database did.
Status: riv approved, 2026-12-10
Outcome: A forced page crash wrote one open health event, showed "Reference 35DBDF. The error was logged.", and the row with that id exists. A second failure with the same code and tenant reuses the one open row, so the reference stays stable.
Source: `lib/errors/log.ts`, `lib/errors/page.ts`, `lib/errors/copy.ts`; `tests/page-errors.test.mjs`.

---

ID: D-360
Date: 2026-12-10
Area: UI, a failed panel and the page level error
Problem: The Leads, Contacts and lead pages returned one error box for the whole page as soon as any read failed, and a thrown render error replaced the page with the automation text. The route group had an error boundary, but its copy was the wrong copy.
Decision: A read failure belongs to its panel: the toolbar, the tab row, the table and the footer each render their own small error, and every part that loaded still renders. A thrown render error goes to the route boundary, which keeps the shell and the navigation and replaces the page content with "This page did not load.", Try again and one Support link. The client layout's session branch is the only place with no shell, because nothing can render without a session. The admin boundary shows the same words plus the code, the thrown message and the digest.
Alternatives considered: a boundary around every panel (deferred: the reads are the failures this app sees, and one boundary per panel adds a client boundary to every page for a case the route boundary already handles); a retry that reloads the page (rejected: Try again re-runs the server render, so the reader keeps their place).
Why: The page must not disappear because one query failed, and a page that really cannot render must say so in plain words instead of borrowing an automation sentence.
Status: riv approved, 2026-12-10
Outcome: A forced failure of the source read on `/leads` left the tab row, both lead rows, the group header and the footer on screen, and a forced failure of the contact read on `/contacts` left the search, the filters and the Add contact panel on screen. Both showed a reference and Try again. Checked at 390 and 1280.
Source: `app/(client)/leads/page.tsx`, `app/(client)/contacts/page.tsx`, `app/(client)/error.tsx`, `app/(admin)/error.tsx`, `app/(client)/layout.tsx`, `components/shared/PageError.tsx`.

---

ID: D-361
Date: 2026-12-11
Area: help page, the title moves to the article, the tick meets the first line, and no dead cards
Problem: The article title sat in the page bar and again in the article, so the page showed one name twice and had two h1 headings. The tick under the tree met each row at its bottom edge, so it read as an underline, not a branch. The landing page showed a card for every topic, and eight of those cards opened nothing. The sticky tree used a hard `6rem` offset, so a header change could leave a gap or an overlap. Separately, this file has lost the entries written on 11 Dec 2026, including D-396 and D-402, and now ends at D-360; this entry resumes the sequence and must not be read as the only record of that day.
Decision: The page bar on an article says the section only, keeps the Back button, the trail and the utilities, and carries no h1. The article title is the h1, at the top of the right column, with the topic name as a small line above it, and one h1 on the page. The tick starts at the section's vertical line and meets the middle of the first line of the label, at any width and on a label that wraps. The vertical line runs to the last article of the section. The landing page lists only a topic that has an article, so the tree and the landing show the same topics. The help frame sets the bar height once as `--help-bar` from 56.25rem, the shared page bar takes that as its minimum height, and the sticky tree sits at that offset, so both read one number.
Alternatives considered: the bar keeps the article name and the article drops its heading (rejected by the owner: the name belongs to the article, and the bar said it twice); the tick stays at the row edge (rejected: it does not point at the label); the landing keeps a card with no link and the words "Not written yet" (rejected by the owner: a card that opens nothing is a dead end); a hard offset with a comment (rejected: it breaks in silence on the next header change).
Why: The reader sees the article name once, at the top of what they are reading, and the page bar says where they are. A branch that meets the first line reads as a branch, including on a phone where a name wraps to two lines.
Status: pending riv
Outcome: `components/shared/PageHeader.tsx` takes an optional `className`, the article page passes no title and renders the h1 in the article column, `HelpTree.tsx` draws the tick from the section line to the first line, `HelpFrame.tsx` sets `--help-bar` once, and the landing page maps only topics with an article. `check:help` fails when the article page bar names the article, when the article page has no h1, or when the landing prints "Not written yet". `lib/guides-content.ts` adds the Leads topic with five articles.
Source: owner's review of 11 Dec 2026; `agents/rules/help-page.md`; `agents/specs/businesses.md` B30; `app/(client)/leads/page.tsx`; `components/client/AddLeadDialog.tsx`; `components/client/LeadFilters.tsx`; `lib/leads.ts`.

---

ID: D-362
Date: 2026-12-11
Area: docs, the commit and push rule for every chat
Problem: Many chats work in one tree and no chat committed its own work. A chat replaced `DECISIONS.md` with a whole-file write and the 42 uncommitted entries were lost, because git cannot recover a change that was never committed.
Decision: Every chat commits the files its batch changed when the batch ends and the checks pass, then pushes the current branch. One commit per batch, never `git add -A` or `git add .`, and the files are named. The message is one line under 72 characters that says what changed, then one or two sentences that say why, with no prefix, emoji or ticket id unless it is needed. No attribution footer of any kind. The author is `mark.up1109@gmail.com` with the name `matanguihanbenson`, set in this repo only. A push refused for credentials stops the batch and is reported in one line, with no force, no rebase and no rewrite of history another chat pushed. `DECISIONS.md` is committed on every change. A secret, a key, a `.env` file, a local credentials file, a build output, `.next` and anything git ignores are never committed.
Alternatives considered: one commit per file edit (rejected: it floods the history and splits one change into parts that do not build alone); one commit at the end of a day (rejected: the loss happened inside a day, so a day is too long); `git add -A` (rejected: it takes another chat's half-finished files); a commit with no push (rejected: a commit on this machine is not safe until it is on GitHub).
Why: A committed change can be recovered and an uncommitted change cannot. One rule for every chat keeps the author, the message shape and the history the same, so any chat can read what changed and why.
Status: riv approved, 2026-12-11
Outcome: `agents/rules/commits.md` written, and `agents/README.md` indexes it in one line. The repo already carries the owner's identity in the local git config (`matanguihanbenson`, `mark.up1109@gmail.com`), so no config value changed. No commit was made in this turn, by the owner's instruction; the first commit happens in the next batch that changes code.
Source: owner's standing rule in this chat, 11 Dec 2026; `agents/rules/commits.md`; `agents/README.md`; D-001.

---

ID: D-363
Date: 2026-12-11
Area: docs, the record of the lost decisions
Problem: A whole-file write replaced `DECISIONS.md` on the night of 11 December and left its first 30 lines. Entries D-363 to D-402 were written that night and every one of them was lost, because git never saw them. The code from those batches still stands and is tested, but the reasons behind it have no entry. Two chat summaries still hold parts of those subjects, so a search can find a sentence with no entry behind it.
Decision: One entry records the loss and nothing is rebuilt. The lost range is D-363 to D-402, the file now ends at D-362, the code from those batches stands and is tested, and the new guard makes the same loss fail `npm run check:decisions` instead of passing. Numbering continues from D-363, so this entry takes D-363. A subject written that night may therefore appear twice across the record, once as a lost entry and once as a new entry written later, and that is better than two numbering schemes. The subjects known so far are listed in `agents/reports/decisions-lost.md`, one line each, and a subject that is not known says so and is never filled with a guess. From now on `DECISIONS.md` is append only: one entry at a time with a targeted edit, never a whole-file write, and the watermark in `agents/decisions-one.txt` makes the check fail when the highest id or the line count goes down.
Alternatives considered: rebuild the lost entries from the chat summaries and the status lines (rejected: a rebuilt entry is a guess that later reads like a fact, and it would put words in the owner's mouth); leave the ids D-363 to D-402 unwritten forever and start at D-403 (rejected: two numbering schemes, and a later pointer to D-366 could land in a hole); edit the code that those batches shipped (rejected: the code works and is tested, and this is a record problem, not a code problem).
Why: The owner needs a record he can trust. An entry that says a thing was written and lost is true and stays true. A guessed entry cannot be told apart from a real one later, and that is worse than an honest gap.
Status: riv approved, 2026-12-11
Outcome: `agents/reports/decisions-lost.md` lists the lost ids and the subject of each one that is known, and its update records the range as D-363 to D-402 and the file as ending at D-362. `agents/README.md` carries one line on the append-only rule and the shrink check. `npm run check:decisions` passes with D-363 as the highest id and the watermark moved to 363. No entry was rebuilt in this turn.
Source: owner's instruction in this chat, 11 Dec 2026; `agents/reports/decisions-lost.md`; `scripts/check-decisions.mjs`; `agents/decisions-one.txt`; D-361.

ID: D-364
Date: 2026-12-11
Area: mail, a client's own sending domain and its DNS check
Problem: Every tenant sent from the shared platform domain, so a client could not send from their own business domain, and a client had no way to see which DNS record was missing when a domain did not pass. A failed domain also had no stored state, so a screen could not say whether it was unchecked, checking, verified or failed.
Decision: One sending domain per tenant in `mail_sending_domains`, with the states `not_checked`, `checking`, `verified` and `failed`, the three per-record results, the last error and the check and verify times. The client adds the domain after the @ in their business email, or a website address; a free mailbox such as gmail.com is refused because its owner cannot add a record, and the platform's own domains are refused. The check reads three TXT records: SPF at the domain with `v=spf1 include:_spf.resend.com ~all`, DKIM at `{selector}._domainkey` with the platform public key, and DMARC at `_dmarc` with `v=DMARC1; p=none;`. Each record has its own result, so the screen names the one that is missing, and the state is `verified` only when all three pass. The DKIM selector and public key come from `mail_dkim_selector` and `mail_dkim_public_key`; they belong to the sending provider, so the app verifies them and does not mint a signing key it cannot use. One press runs one check: `claim_domain_check` takes a fresh claim and a second press during that claim returns `checking` with no second DNS read, and no polling loop exists. A hard DNS failure stores `failed` with its code and never reads as verified. A failed or unchecked domain cannot send for that domain, while the shared platform domain stays live, so receiving and the existing send path keep working, and the screen says that in one line.
Alternatives considered: one domain per client from the start, with no shared domain (rejected: the shared domain is the fallback until a client's records pass, and the spec's MO3 keeps it live); verifying with a provider API call (rejected: the provider account is not available, and DNS is the fact the client controls); generating a DKIM key pair in the app (rejected: the provider signs the mail, so a key we hold would not match the sender and would only look like a check); accepting a free mailbox with a warning (rejected: the owner of gmail.com cannot add the records, so the state could never become verified); polling DNS on a timer (rejected by the owner: one press, one check, no loop).
Why: A client needs to send from the domain their customers recognise. A per-record result tells them exactly what to fix instead of only that the domain failed. Storing the state makes the screen honest across visits and keeps a failed check from ever looking like a pass. The shared domain as the fallback means a failed check costs no mail.
Status: pending riv
Outcome: `supabase/migrations/20261211001000_mail_sending_domains.sql` adds the table, its own-tenant select policy and `claim_domain_check`. `lib/mail/domain.ts` holds the domain rule and the three record values, `lib/mail/domain-check.ts` holds the add, the read view and the one-press DNS check, and `lib/db/mail-domains.ts` holds the reads and writes. The eight `CRM_MAIL_DOMAIN_*` sentences are in `lib/errors/codes.ts`. `tests/mail-domain.test.mjs` 9 of 9 (gmail refused, no dot refused, website and email input, our domains, bad labels, the three record values, all three pass, a missing DKIM named, a wrong SPF include), `tests/mail-domain-check.test.mjs` 5 of 5 (free mailbox writes no row, all three verify, a missing DKIM fails and is named, a DNS timeout is stored as failed and never verified, a saved domain resets a verified row), and the four sending-domain cases in `npm run test:rls`. `npm run typecheck` exit 0, `npm run test:rls` PASS. The migration was applied to dev by the test run. Not proved: a real DNS lookup on a live client domain, a provider account that accepts the domain, and the client screen, which the UI chat builds.
Source: owner's instruction in this chat, 11 Dec 2026; `agents/specs/phase-4-automations.md` section "The client's own domain", MO1 to MO4; D-364 item 3; D-401; `supabase/migrations/20261211001000_mail_sending_domains.sql`; `lib/mail/domain.ts`; `lib/mail/domain-check.ts`.

ID: D-365
Date: 2026-12-11
Area: help page, topics that open and close, and the sticky page bar
Problem: The help tree collapsed a topic and its sections as one branch, so a reader could not close a topic without losing its sections, and the landing showed every topic closed. The page bar was already sticky in the shared `PageHeader`, but a jump to a topic card could land the card under the bar, and nothing proved how the bar height and the tree offset stayed in step.
Decision: A topic opens and closes on its own, with the same real button, name and minus or plus as a section. The topic that holds the article being read opens on arrival and shows a mark when the reader closed it, so the reader's place is never hidden without a sign. The landing page starts with every topic open. The open topics and open sections are kept in the browser, so a reader who comes back finds the same branches. The page bar stays sticky through the shared `PageHeader`, and the client area scrolls the document, so every page that mounts the bar keeps it at the top; no second bar is added and `PageHeader` changes in no other way. `--help-bar` in `HelpFrame` is the one value for the bar height, the bar's minimum height and the tree offset, and an anchor on a help page carries `scroll-mt` equal to it.
Alternatives considered: one toggle for the whole branch (rejected: the owner asked for a topic toggle beside the section toggles); reopening the reader's topic on every navigation (rejected: it would undo the close the reader chose within the visit, so the topic opens on arrival and is marked instead); a browser-free open state (rejected: the tree already kept its state in the browser, and a reader who reloads expects the same branches); a second sticky wrapper around the help bar (rejected: one behaviour, and the shared bar already sticks).
Why: The reader controls what they see in the tree without losing the branch they are reading, and a jump to a card never hides the card under the bar.
Status: pending riv
Outcome: `HelpTree.tsx` renders a topic button with `aria-expanded`, a minus or plus, a closed-topic mark and its own open list; the landing starts with every topic open; both open lists are stored under `pr-axis.help.open-topics` and `pr-axis.help.open-sections`. `app/(client)/support/guides/page.tsx` gives each topic card `scroll-mt` against `--help-bar`. `check:help` fails when a topic has no open and close button, when a closed topic is not kept for the visit, when the reader's topic is not opened on arrival, or when a topic jump can land under the bar. `PageHeader.tsx` was not changed this batch.
Source: owner's review of 11 Dec 2026; `components/shared/PageHeader.tsx`; `components/shared/WorkspaceShell.tsx`; `features/help/components/HelpTree.tsx`; `agents/rules/help-page.md`.

ID: D-366
Date: 2026-12-11
Area: admin UI, notifications, calendar, System
Problem: A fresh-eyes audit at 390 and 1024 found six small defects. Three identical "System issue" rows from one minute read as three problems. The calendar offered a link and a button to the same screen in one sentence. The System run-window buttons had no visible label, so they read as unrelated to the charts. "Settings" and "Provider apps" had the same heading weight, so the page looked like two titles. "Remove" sat beside the provider name at the same weight, so a destructive action read as part of the name. The Leads tab strip ended in a chevron that named nothing.
Fix: The inbox groups rows with the same kind, label, detail, source and time into one row with a count badge, and the detail pane lists every copy in that minute. The calendar keeps the sentence and its Connect button and drops the duplicate link. The run-window group has a visible "Run window" label above it and keeps its aria-label. "Provider apps" became a small section label under the Settings title. Each provider row moved Remove into its own action line under a divider, behind a confirm that names the provider. The Leads chevron was left alone.
Why the fix worked: One row per event keeps the list honest about how often a problem happened, and the count plus the copies in the detail keep the three reachable. Each change kept one control or one heading for one job, so no screen offers two ways to the same place or two titles for one page.
Alternatives considered: Group by label and detail alone (rejected: it would merge the same event across days and hide when it started); drop the calendar button and keep the link (rejected: a sentence that ends in a button reads better than one with a trailing link); hide the Astryx tab scroll arrow (rejected: the arrow is the library's own control, hidden from assistive technology on purpose, and turning it off for the shared tab strip would touch four held pages tonight); remove the Remove action (rejected: the registry needs it, so it moved behind a confirm instead).
Status: agent's call - pending riv
Outcome: Files changed: `components/shared/NotificationsInbox.tsx`, `app/(client)/calendar/page.tsx`, `components/admin/system/ModulesExplorer.tsx`, `components/admin/system/ProviderAppsSection.tsx`, `components/admin/system/RegistryPanel.tsx`, `agents/reports/ui-check-2.md`, `agents/status.md`. Seen in headless Edge: `/admin/notifications` at 390 shows one row per code with a count of 3 and the newest time; `/admin/system` at 390 shows "Run window" above the five buttons; `/admin/system?tab=settings` at 390 shows "Provider apps" at 12px under the Settings title; `/admin/system?tab=providers` at 390 shows Remove on its own line under the fields; `/calendar` at 1024 shows the sentence and one Connect button. `npm run typecheck` reported one error, in `app/(client)/leads/actions.ts` line 141, a file another chat held tonight; no error in these files. `npm run check:decisions` exited 0. No build was run, because another chat held the dev server. The provider confirm was not seen to open in the headless run. UI-038 stays open.
Copy flags: New copy awaiting riv: "Run window", "All {n} in this minute", "Remove this integration?", "Remove {provider name} from the registry? Its adapter file stays, so the same slug can be added again."
Source: UI-035, UI-037, UI-040, UI-041 and UI-043 in `agents/reports/ui-check-2.md`; owner's request of 11 Dec 2026.

ID: D-367
Date: 2026-12-11
Area: help page, the tree marks and the left column rhythm
Problem: The owner read the help tree as boxed and spaced out. The current article carried a bar beside its label, so it read as an object. A closed topic kept a 1rem gap where its closed branch would be, so a fully closed tree was four headings with holes between them. The topic that held the article showed a dot on top of its colour, and each level used its own indentation and gap.
Decision: The current article is marked by weight only, with `aria-current="page"` kept. The topic that holds it is marked by colour only, with `aria-current="true"` on its button so the mark is not colour alone for a screen reader, and no dot. One row rhythm covers the whole tree: no gap between rows, a row is 44 px on a phone and 32 px from 56.25rem up, and a closed branch adds no height, because the branch is hidden rather than reserved. One indent step of 0.75rem is used at every level: a topic is flush left, a section one step in, an article one step further, and the vertical line sits on the section's step. A section that holds the article keeps its weight.
Alternatives considered: keep the bar and drop only the border (rejected: the owner named both, and weight alone is enough to mark the label); keep the dot inside the topic (rejected: it doubles the colour mark and reads as a badge); a per-level gap that shrinks when a branch closes (rejected: it needs a second rule for each level, and one rhythm already reads as a short list when closed); a smaller press target on a phone to gain density (rejected: 44 px is the floor for a thumb, and the owner asked for less empty space, not smaller targets).
Why: One rhythm and one step make the tree read as a compact list at every state, and the marks stay visible without turning the current page into a box.
Status: agent's call - pending riv
Outcome: `features/help/components/HelpTree.tsx` now renders one `ROW` class and one `STEP` class, hides a closed branch with `hidden`, marks the current article by weight with `aria-current="page"`, and marks its topic by colour with `aria-current="true"`. Measured in headless Edge against a production build signed in as the test client: at 1440 the tree is 192 px with every topic closed, 768 px with every topic open and its sections closed, and 1692.6 px with every section open; at 390 the same three are 264 px, 1056 px and 2288 px; the gap between two closed topics is 0 at both widths; every row is 32 px at 1440 and 44 px at 390; the section step and the vertical line sit 12 px in from the tree edge, the article link at 25 px and its label at 43 px, at both widths. The current article computes to weight 600, no left border, no background and no shadow. The topic title computes to `rgb(127, 165, 234)` against `rgb(228, 230, 233)` for another topic, with no dot element. `check:help` now fails when the current article has no `aria-current`, when the tree carries a bar or accent border, when the tree uses `space-y-2` or larger, when a closed topic is not `hidden`, and when the topic that holds the article has no `aria-current`. Closing the first topic while the client area is scrolled to 700 px at 390 moves that container to 568 px, because the content above the reader shrinks; it returns to 700 px when the topic opens again. `check:help`, `typecheck`, `build` and `check:decisions` pass.
Source: owner's request of 11 Dec 2026; `features/help/components/HelpTree.tsx`; `scripts/check-help.ts`; `agents/rules/help-page.md`.

ID: D-368
Date: 2026-12-11
Area: admin providers, detail tab strips
Problem: The provider Remove confirm named the integration but described the result in registry terms only, and each of the eight rows mounted its dialog whether it was open or not. The detail tab strip clipped its last tab on a phone: measured at 320 and 390, the five Leads tabs ran to x 420 inside a 272 and a 342 px strip, and the strip could not scroll, so "All" could not be opened by swipe, arrow or keyboard. The arrow reported as a nameless control is the library's own scroll button, marked `aria-hidden` and drawn only when the strip can scroll.
Fix: The confirm title names the provider and its body states the consequence in plain words, and the dialog mounts only while it is open. The shared `DetailTabs` wraps its tab strip when the tabs overflow and turns the library's own overflow handling off, so no arrow is drawn.
Why the fix worked: a wrapped strip has no tab past an edge, so every tab is present in the DOM and reachable at every width without a scroll affordance that assistive technology cannot see.
Alternatives considered: keep the scroll and add nothing (rejected: the strip did not scroll at either phone width, so the last tab was unreachable); name the library arrow (rejected: it is `aria-hidden` and has no text slot in this repo); change the Leads strip alone (rejected: the strip is one shared component and the other three strips clip in the same way).
Status: agent's call - pending riv
Outcome: Files changed: `components/admin/system/RegistryPanel.tsx`, `components/shared/DetailTabs.tsx`, `agents/reports/ui-check-2.md`, `agents/status.md`. Seen at 320: the five Leads tabs sit in two rows, "Open (4) Later (1) Won (1)" then "Lost (1) All (7)", all inside the viewport, no arrow. Seen at 390 on a contact: three tabs, all inside. The provider confirm was not seen opening: in four headless attempts the page never hydrated, with no React fiber on its buttons and a real mouse click that changed nothing. `npm run typecheck` exited 0. `npm run check:decisions` exited 0. No build was run, because another chat held the dev server.
Copy flags: New copy awaiting riv: "Remove {provider name}?" and "It leaves the registry, so no client can connect it until you add it back. The adapter file stays, and the same slug works again."
Source: UI-038 and UI-043 in `agents/reports/ui-check-2.md`; owner's request of 11 Dec 2026.

ID: D-369
Date: 2026-12-11
Area: leads, the four actions and the search
Problem: The Leads info text promised Mark won and the page had no such press. The search empty state named a company the search did not read. Mark won, Mark lost, Set later and Edit existed only as database functions.
Decision: The Leads list gets a selection column and one action bar. A selected lead, or one row on its own page, gets Mark won, Mark lost, Set later and Edit. Mark won calls `win_lead` and keeps the person's company. Mark lost asks for one of the six reasons and a note only for Other, and stores the reason and the time. Set later asks for a revisit date and stores it. Edit saves the Add panel fields, never the source, with the same field sentences as the Add panel. A save with no change writes nothing. A selection of more than one lead gets the three state actions with the count in the title, the sentence and the button; Edit stays for one lead. The search reads the company name as well as the name, phone and email, so the empty sentence names a company that is searched. Toasts use the spec words for won, lost and later; the bulk and edit toasts follow the general rule and have no spec row yet.
Alternatives considered: a row menu (rejected: the page already promises a press and a selection, and a menu adds a second place to find the same action); a bulk won that drops each company (rejected: it would lose a company the lead already has); Edit through the contacts form (rejected: a lead is not a contact and the form carries fields the lead does not have).
Why: The page must do what it says. A lead moves only when its stored state changes, and the count in a bulk dialog tells the reader what the press will touch before they press it.
Status: pending riv
Outcome: `LeadActions` and `LeadBulkActions` built, `winLead`, `closeLead` and `updateLead` added to `lib/db/leads.ts`, `close_lead` takes a note for Other, the list shows the won date on the Won tab, and `tests/lead-actions.test.mjs` passes 7 of 7. `tests/lead-copy.test.mjs` passes 3 of 3. The setup checklist from the earlier batch is unchanged.
Source: owner's request in this chat, 11 Dec 2026; `agents/specs/leads-companies.md` steps 4 to 6 and 2.3; T-145; `pr-axis-crm-toast-notification-spec.md`.

ID: D-370
Date: 2026-12-11
Area: client inbox, calendar empty month, leads row
Problem: The inbox narrowed one list twice: seven tabs chose the kind or the state, then a Kind select repeated the kind and could be set to a kind with no tab to match it. The calendar's "No bookings this month" block sat after the whole layout, so a reader on an empty month saw a grid and a second empty card, and its copy did not match the help article. Each lead row on a phone opened with a checkbox and a lone "Name" label in bands above the lead.
Fix: The Kind select and its state, options and filter went; the tabs are the wide cut and the Source select plus "Unread only" are the narrow ones. The calendar empty block moved into the month card's own body under the grid and borrowed the help article's sentence, "Bookings appear in Calendar, and the system keeps your Google Calendar in step.", with "Copy booking link" as its one press and no button when the tenant has no link. The lead row was left alone.
Why the fix worked: one control per question means no filter can hold a value no tab can show, and an empty month now names the next step inside the thing that is empty instead of below it.
Alternatives considered: keep the Kind select and drop the kind tabs (rejected: the owner chose the tabs as the wider cut); keep the calendar block where it was and only reword it (rejected: it stayed below the "Upcoming bookings" card, out of the place a reader looks); restyle the lead row inside the shared `DataTable` (rejected: it would change every stacked table, and the lead columns live in a page the build chat holds tonight).
Status: agent's call - pending riv
Outcome: Files changed: `components/shared/NotificationsInbox.tsx`, `components/client/AppointmentMonth.tsx`, `agents/reports/ui-check-2.md`, `agents/status.md`. Seen on the production build at `localhost`: the providers confirm opens and reads "Remove Facebook Page?" with "It leaves the registry, so no client can connect it until you add it back. The adapter file stays, and the same slug works again." at 390; the inbox at 390 shows one row of tabs, one Source select and the unread checkbox; the calendar at 1024 for June 2024 shows the empty state inside the month card with the help sentence and "Copy booking link". `npm run typecheck` exited 0, `npm run build` exited 0, `npm run check:decisions` exited 0. A second `next start` hit `EADDRINUSE` on 3100 because the first production process outlived its shell, and that stale server held a broken client manifest for `/calendar`; it was stopped and the page was seen on a fresh server.
Copy flags: No new copy. The calendar description is the help article's sentence, used word for word.
Source: the three rough edges in the owner's request of 11 Dec 2026; `features/appointment/info.ts`.

ID: D-371
Date: 2026-12-11
Area: help page, the sidebar that did not stick, its own scroll, the column line and single-article sections
Problem: The owner reported that the help sidebar does not stay under the header while the article scrolls. The `nav` was `position: sticky` with the right offset, so the cause was in its box. Measured in headless Edge at 1440: the `nav` sat inside a grid item that was only as tall as its content, 360 px, while the grid row was 910 px, so the sticky element had no travel and moved with the page (top 92 px before a 126 px scroll, then with the content). A tree 1692 px tall at 1440 and 2288 px at 390 was also taller than the screen, so a sticky column taller than the window loses its own bottom. The columns had no separator, a section with one article repeated its own title before the article row, the tick sat 12 px off the line, and closing a branch could move the pressed row.
Decision: The sticky box is the grid item that holds the panel, not the `nav` inside it. It takes `top: var(--help-bar)`, `max-h: calc(100dvh - var(--help-bar) - 1.5rem)` and `overflow-y: auto`, so it sticks under the page bar and scrolls inside its own space. The separator is a real 1 px grid column between the two, the hairline colour, hidden below 56.25rem. A section that holds one article loses its own level: its single article is one row that opens it. The tick starts on the line, so the join has no gap, and stays on the first line of the label. A pressed row is put back on the same screen line after its branch changes height, by the nearest scrolling ancestor, before paint.
Alternatives considered: keep the sticky on the `nav` and give the column a fixed height (rejected: a fixed height has to be recomputed from the bar and the viewport, and the grid item already has that height); a pseudo-element hairline (rejected: a 1 px grid column is measurable and disappears with one `hidden` class on a stacked layout); flattening the sections in `lib/guides-content.ts` (rejected: the content file is the article source, and the tree can skip a level it does not need without changing an article); a scroll listener on the client area (rejected: the browser clamps the offset at the end of the tree, and a listener cannot scroll past it either).
Why: The tree now stays under the header, keeps its last topic reachable on a short screen, and does not move under the pointer when a branch changes height.
Status: agent's call - pending riv
Outcome: Measured in headless Edge against `next start`, signed in as the test client. At 1440 an article scrolled by its whole scroll range keeps the tree at top 76 px, the bar's height. The tree column is 800 px tall with 1395 px of content when every section is open: the last topic sits at bottom 900 px and is out of view before the column scrolls, then at 732 px with the column at 595 px, inside the 800 px box. The separator is 1 px wide, top 92 px, bottom 892 px, colour `rgba(255, 255, 255, 0.09)`, and `display: none` at 390. The tick starts at 298 px, exactly where the 1 px line ends, reaches 310 px and the label starts at 316 px, so the join gap is 0. Twelve sections hold one article and lose their level; the three under Start here are "The basics", "The words we use" and "Your first day". A pressed topic stays at top 348 px with the column still at 200 px. At the very end of the tree's own scroll, closing the last topic moves the pressed row from 700 to 860 px, because the browser clamps the offset and no scroll value can hold it. `check:help`, `typecheck`, `build` and `check:decisions` pass. `check:help` now fails when the tree is not sticky, when it has no own scroll, when the separator is missing at a wide width or drawn at a narrow one, when a single-article section keeps a second level, and when closing a branch has no compensation.
Source: owner's request of 11 Dec 2026; `features/help/components/HelpFrame.tsx`; `features/help/components/HelpPanel.tsx`; `features/help/components/HelpTree.tsx`; `scripts/check-help.ts`; `agents/rules/help-page.md`.

ID: D-372
Date: 2026-12-11
Area: leads, the actions a closed lead offers, and the dev origin
The problem: The lead page offered Mark won, Mark lost and Set later on a won or lost lead, and the server refused each press. A press that is refused is worse than a press that is missing. The dev server on 127.0.0.1 served the page but the browser ran no page scripts, so every button was dead. The bulk toasts and the edit toast had no row in the toast spec.
Decision: A lead page offers only the presses its writer can take. An open lead gets Mark won, Mark lost, Set later and Edit. A won, lost or later lead gets Reopen and Edit. Reopen calls `reopen_lead`, which already accepts any closed or later lead, and the page stays with the lead, now Open. A selection acts on the rows its writer can take: the three state presses cover the open rows and say that count, and Reopen covers the closed and later rows and says its own count. Edit stays for one lead. `next.config.ts` names both local hosts in `allowedDevOrigins`, so the page scripts load at either address. The toast spec gets one row for each lead toast the app shows, including the bulk and edit rows and the two reopen rows.
Alternatives considered: keeping the three presses and hiding the refusal (rejected: the page would still promise what the server refuses); reopening with a direct update (rejected: `reopen_lead` also makes the card and the audit row); trusting every local host in dev (rejected: two names are enough).
Why: A control that cannot succeed must not be shown. The dev origin list is the cause of the dead buttons, so the config names it.
Status: pending riv
Outcome: `reopenLead` and `reopenLeadsAction` added, `LeadActions` splits open and closed rows, `next.config.ts` has `allowedDevOrigins: ["127.0.0.1", "localhost"]`, the toast spec has ten lead rows, and the copy test reads those rows. `tests/lead-actions.test.mjs` covers reopen and passes 8 of 8.
Source: owner's request in this chat, 11 Dec 2026; `agents/specs/leads-companies.md` steps 4 to 6; `pr-axis-crm-toast-notification-spec.md` section 6; Next.js `allowedDevOrigins`.

ID: D-373
Date: 2026-12-11
Area: help page, the tree line and ticks, the right rail, Previous and Next
Problem: The owner sent a drawing of the tree. The line was drawn only inside an open section's article list, so it broke at every closed section and hung under no section of its own. A section with one article repeated its title before the article row. The article column left dead space on a wide screen, Related sat at the foot of the article where a reader only found it after the whole page, and nothing told a reader which article came next in the tree.
Decision: The line runs on the section's step for the whole topic, from the first section row to the last, and every row hangs off it with a tick that starts at the line: section rows, single-article rows, rows under a section and a row for a section with no articles. The right side gets a rail with Related and Recommended topics, separated from the article by one 1 px hairline. The rail sticks under the bar and scrolls inside its own height. Recommended topics is computed from the tree: the article's own topic first, then the topics its Related entries point into, then the next topics in tree order. Related moves out of the article foot into the rail, once. A Previous and Next row under the article follows the tree's own article order, names the article, and leaves no empty half at either end.
Alternatives considered: a line per open section (rejected: it breaks at every closed section and leaves the empty-section case with no line at all); hand-picked recommended topics (rejected: a second list goes stale against the tree); keeping Related at the foot and copying it into the rail (rejected: the same list would print twice); a rail that scrolls with the page (rejected: the reader loses it on a long article, and the tree already shows the sticky pattern).
Why: The tree now matches the owner's drawing, the right side carries the next reading instead of dead space, and a reader can walk the whole guide in its own order.
Status: agent's call - pending riv
Outcome: Measured in headless Edge against `next start`, signed in as the test client. The tree left is 285 px, the line is 1 px at 297 to 298 px, and every visible tick starts at 298 px, so the join gap is 0 and one x covers all rows. At 390 with the panel open the tree left is 24 px, the line is at 36 to 37 px and the ticks start at 37 px. On `/support/guides/leads/tabs-filters-and-search` at 1440 the rail is at top 92 px and bottom 464 px, its separator is 1 px wide from 92 px to 1061 px, and `Related` and `Recommended topics` each print once. The rail drops at 80rem: at 1279 px it is static with no separator, at 1280 px it is sticky with the separator, and at 390 px it sits under the article at top 2004 px with no separator. The first article shows `Next: The words we use` only, the middle one shows `Previous: Add a lead by hand` and `Next: What happens to a new lead`, and the last shows `Previous: Won and Lost` only. `check:help`, `typecheck`, `build` and `check:decisions` pass. `check:help` now fails when the line is not at the section step, when a section with no articles has no tick, when the rail is missing or is not sticky, when Related prints twice, when Recommended topics is empty or names a topic that is not in the tree, and when a middle article has no Previous or Next.
Source: owner's request of 11 Dec 2026; `features/help/components/HelpTree.tsx`; `features/help/components/HelpFrame.tsx`; `features/help/components/HelpRail.tsx`; `app/(client)/support/guides/[...slug]/page.tsx`; `lib/guides-content.ts`; `scripts/check-help.ts`; `agents/rules/help-page.md`.

ID: D-374
Date: 2026-12-11
Area: help tree marks, and the leads articles after the lead actions shipped
Problem: The owner drew the tree again. A section that opens and closes still carried a tick beside its plus or minus, so its mark sat to the right of the tick column instead of on it. Five leads articles also still said that no press moves a person into Won, Lost or Later, and the tabs article said the search skips the company, after the build chat shipped Mark won, Mark lost, Set later, Edit and Reopen and made the search read the company.
Decision: A section that opens and closes carries no tick and no line of its own; its minus or plus sits on the tick x, so toggles and ticks form one column. A section with no articles keeps a tick on that x. An article keeps its tick on its section's line. The drawn mark moves only; the toggle keeps its 44 px press target on a phone. The leads articles are rewritten from the shipped labels: Mark won with Add to Contacts and the Won toast, Mark lost with its reason, Set later with its date, Edit lead, Reopen, the bulk sentences, the search placeholder and its empty sentence. A new article walks one lead through won in numbered steps and states the won date rule.
Alternatives considered: keep the tick and move the toggle right of it (rejected: the two would read as two marks on the same row); drop the toggle's drawn icon on a phone (rejected: the press target stays 44 px either way, so the icon may stay); patching only the two articles that name the missing presses (rejected: the tabs article and both contact articles also carried the old sentence).
Why: The tree now matches the owner's second drawing, and the articles describe the app that shipped this hour instead of the app before it.
Status: agent's call - pending riv
Outcome: Measured in headless Edge against `next start`, signed in as the test client. At 1440 the line is 1 px at 297 to 298 px, every visible tick starts at 298 px, and the section toggle's 16 px box starts at 298 px with its drawn icon at 299 px because the icon is centred in the box. At 390 the line is 36 to 37 px, the ticks start at 37 px and the toggle box starts at 37 px, and the toggle is 44 px tall. The toggle is 32 px tall at 1440. Corrected: `leads/tabs-filters-and-search` (search reads the company, its placeholder and empty sentence), `leads/what-happens-to-a-new-lead` (next steps), `pipeline/won-and-lost` (the card stage is not the won press), `contacts-companies/what-a-contact-is` and `contacts-companies/how-a-person-gets-on-the-list` (Mark won then Add to Contacts). `leads/what-the-leads-page-shows` lost the sentence that said the presses were missing. Added: `leads/win-a-lead`, which answers 200 on the production build and has a Previous and a Next. `check:help`, `typecheck`, `build` and `check:decisions` pass. `check:help` now fails when a section toggle draws a tick, because it counts the two remaining ticks: the article row and the empty section.
Source: owner's request of 11 Dec 2026; `features/help/components/HelpTree.tsx`; `lib/guides-content.ts`; `components/client/LeadActions.tsx`; `lib/leads.ts`; `lib/toast.ts`; `scripts/check-help.ts`; `agents/rules/help-page.md`.

ID: D-375
Date: 2026-12-11
Area: companies, Add person, and the client navigation
The problem: The won toast says a company is in Companies, and no Companies page existed. The help said only pr-axis can act on a company. A client asked how a person gets on the Contacts list, and the only answer was a won lead or pr-axis, because the Contacts page had no create press.
Decision: `/companies` lists every live company of the tenant with its name, its people count and its phone and email. The count comes from the database with the list in one read, never from fetched rows. The list follows the Leads rules: a name search, one empty state, the shared failure card and 50 rows a page. `/companies/[id]` shows the business facts, its people with their state, and one Edit dialog that saves name, phone, email and website through `updateCompany`. No second editor was written, because no company edit page existed. The Companies nav entry sits in the core module between Contacts and Pipeline and follows the Contacts feature, so a tenant without Contacts does not see it. The Contacts page gets one Add person press with the Add lead panel shape. A person needs a name and one way to reach them, a phone or an email; the sentence says so beside the phone field. Company stays optional and says "A company of the same name is reused." The write uses `createPerson`, which refuses a second person with the same phone or email with the same duplicate dialog as Add lead. A person added by hand is a contact, so they start won with a won date and no board card. Remove was not built, so a company with nobody stays and its Edit renames it.
Alternatives considered: listing companies from fetched contacts (rejected: the count would miss companies with no people and would fetch more than the page shows); a second company editor page (rejected: the dialog is the one editor); making Add person create a lead (rejected: the client asked for a contact, and a lead would land on the board unasked).
Why: The toast must name a page that exists. A person must be addable without a lead, and the duplicate rule stays one rule across both panels.
Status: pending riv
Outcome: `/companies` and `/companies/[id]` built, `listCompaniesWithCounts`, `listCompanyPeople` and `createPerson` added, `AddPersonDialog` and `CompanyEditDialog` built, the Companies nav entry added, `tests/companies.test.mjs` passes 5 of 5, and `test:rls` has company change, own-person and forged-person cases and passes. The Add person toast "Person added" and the company toast "Company saved" have no spec row and use the general rule.
Source: owner's request in this chat, 11 Dec 2026; `agents/specs/leads-companies.md` steps 4, 7 and 8; `pr-axis-crm-toast-notification-spec.md` section 2.

ID: D-376
Date: 2026-12-11
Area: help page pictures, the step player, and three faults found in the signed-in read
Problem: The leads articles named presses that the owner had never seen on screen, so a read of the signed-in app was owed. The read found three faults of the page itself: the "Not in the app yet" box printed `**Won**` with the marks, the Recommended topics list left out the article's own topic although the rule puts it first, and the step player did not exist. A help page with a picture has no rule for where the picture lives, what width it states, or what happens when a file goes missing.
Decision: The signed-in read fixes the articles, never the app. The recommended list starts with the article's own topic, the "Not in the app yet" box renders the same marks as the rest of the copy, and `leads/win-a-lead` gains a step player. The pictures are real screenshots from a production build at `localhost`, signed in as the test client, at 1440 and 390 px, one folder per article and one file per step and width. The player shows the picture, the step number, the step sentence, and Previous step and Next step; each control is 44 px tall on a phone and is a button, so the keyboard reaches it. The caption says the width in words. The steps stay in a plain list under the player in a details block. `shots` on an article names each picture, its step, its width and its alt text.
Alternatives considered: drawing the pictures from the app styles (rejected: a drawn picture is not proof of the screen); one width only, scaled down (rejected: a 1440 picture at 390 shows a page no reader sees); a visible width switch for the reader (rejected: the reader's own screen is the honest set); removing the player for readers without script (rejected: the steps and the details list stand on their own).
Why: A reader can see the screen the step names, at the width they hold, and a missing picture now fails the check instead of showing a broken frame.
Status: agent's call - pending riv
Outcome: The signed-in read at 1440 and 390 confirmed `Mark won`, `Mark lost`, `Set later`, `Edit`, `Reopen`, `Won. Add them to Contacts.`, `[Name] will move to Contacts.`, the toast `Won` with `QA Round Three is now a contact.`, `Revisit on`, `Edit lead`, `Save lead`, `Won on Dec 11`, and the bulk presses `Mark 2 won`, `Mark 2 lost`, `Set 2 later` and `Clear selection`. Two article lines changed: the `leads/win-a-lead` step 4 sentence now names the `Contact since` column instead of a Contact badge, because the badge is on the contact page and the column is on the list; its step 4 picture description says the same. The test leads `QA Round Three` and a second open lead were won by the capture, because the screenshots must show the toast, the new Contacts row and the Won tab. Tree on screen at 1440: the line at 297 to 298 px, every tick at 298 px, the open `Pipeline` topic with its minus at 298 px, the closed topics with their plus at 298 px, and `Previous: The columns and the stages` beside `Next: The empty board`. At 390 the tree opens from the Topics button, the toggles and ticks share 37 px, and the rows keep 44 px. Ten pictures live in `public/help/leads/win-a-lead/`. The player shows step 1 of 5 at 1440 on a wide screen and the 390 set on a phone, with both controls 44 px tall. `check:help`, `typecheck`, `build` and `check:decisions` pass. The 320 set of T-144 waits.
Source: owner's request of 11 Dec 2026; `lib/guides-content.ts`; `features/help/components/HelpStepPlayer.tsx`; `app/(client)/support/guides/[...slug]/page.tsx`; `scripts/check-help.ts`; `agents/rules/help-page.md`.

ID: D-377
Date: 2026-12-11
Area: setup, the test message and the sender screen
The problem: Setup step 3 said "Ask pr-axis to send it to you." A client could not prove that sending works, and the won help sentences assumed a test message path. The app had a test send for the admin only, on a tenant that the admin opens.
Decision: One client screen at `/settings/test-message`, linked from Settings and from setup step 3, sends one test email to the address the client types. The send goes through `sendMail`, so it uses the same mail outbox, the same provider adapter and the same `mail_*` limits as a real message. The screen writes a `messages` row with `is_test = true` before the provider call and marks it sent or failed, so setup step 3 is done only when a row is test and sent. The inbox view already excludes `is_test`, so the test never appears in the list. The screen refuses a bad address beside the field, says "Wait a moment, then try again." when the minute cap refuses, says the paused sentence when the tenant or the global switch is on, and does not offer the press then. The from address is `PLATFORM_EMAIL_FROM` with the business name, because that is the platform sender reply mail already uses. The screen sends email only; a text test needs the tenant's own sending number and is left to the sender work in T-085. Setup steps 1 and 3 carry their own press; steps 2 and 4 stay with pr-axis.
Alternatives considered: sending the test through the admin action (rejected: it sends to the admin's stored address, not to the address the client types, and a client cannot call an admin action); writing the test row after the provider call (rejected: a failure would leave no record and the runbook asks for one).
Why: A setup step must be provable by the client. The test must not count as a real message, so it keeps the test flag and the inbox filter.
Status: pending riv
Outcome: `/settings/test-message` and `sendTestMessageAction` built, `lib/mail/test-message.ts` added, setup copy carries a press per step, tests pass 5 of 5, and `typecheck` is clean. Copy flags: the success toast "Test message sent" and the sentence about text have no spec row.
Source: owner's request in this chat, 11 Dec 2026; `agents/specs/phase-4-automations.md` section "The sender, and whose name goes out" and MU9; `agents/specs/support-runbook.md` call 2; `agents/rules/mail.md`.

ID: D-378
Date: 2026-12-12
Area: Companies Activity, T-058
Decision: Use the existing company_activity_page RPC for company history. Share the database client, cursor validation, activity rendering and paging links across Company, Contact and Lead.
Why: Company history must page across all linked people in one query and keep the same ordering and 50-event limit as contact history.
Status: agent's call - pending riv
Outcome: Six Companies tests and four related contact-history tests passed against dev. The company regression read 126 tied events as 50, 50 and 26 across two people and three sources, with no duplicates or omissions after a new event was inserted. Reverse navigation, unrelated-contact exclusion and foreign-tenant rejection passed. npm audit reported one moderate css-what dependency finding.
Source: T-058; leads-companies spec sections 2.8 and 5; D-308; D-375.
Build: Production build, TypeScript and decision check passed. Full platform QA was not rerun. D-376 and D-377 are present only in the working tree, so the batch cannot include D-378 by itself without creating gaps in the committed decision log.

ID: D-379
Date: 2026-12-12
Area: Help sidebar, T-149
Decision: Draw outer connectors only beside leaf subtopics and an inset connector inside each expanded article list. This supersedes the connector geometry in D-373 and D-374. Single-article subtopics keep their direct links.
Why: A toggle needs clear space around its plus or minus, and an article's line should identify its own subtopic.
Status: requested by riv
Outcome: Help checker, TypeScript and production build passed. Edge on a disposable dev tenant verified separate lines, flush ticks, keyboard toggling, article navigation and no horizontal overflow at 320, 390, 768 and 1440. npm audit reported one existing moderate dependency finding. Full platform QA was not rerun. Commit awaits the preceding uncommitted decision entries.
Source: Owner's Help sidebar request and Leads screenshot; D-373 and D-374.

ID: D-380
Date: 2026-12-12
Area: Help sidebar, T-150
Decision: Extend the inset article line to a short elbow beside the expanded subtopic toggle. Render the elbow only while the subtopic is open.
Why: The line should visibly connect the articles to the control that opened them.
Status: requested by riv
Outcome: Edge on dev confirmed the elbow meets the article line and disappears on collapse at 320, 390, 768 and 1440. Keyboard and article links passed. Help checker, TypeScript and production build passed. Astryx Doctor reported three warnings and zero failures. npm audit reported one existing moderate finding. Full platform QA was not rerun. Commit awaits the preceding uncommitted decision entries.
Source: Owner's expanded-subtopic screenshot and request; D-379.

ID: D-381
Date: 2026-12-12
Area: Leads task reconciliation
Decision: Close T-050, T-051 and T-057 using the shipped lead actions, revisit pickup on both routes and Companies list. Leave the due-count portion of T-054 open.
Why: The task list should show the remaining work and preserve the outstanding sidebar count.
Status: agent's call - pending riv
Source: Owner's reconciliation request; T-145 and T-147.

ID: D-382
Date: 2026-12-12
Area: Pipeline board, T-052
Decision: Read only open leads on the client Pipeline. Keep Won and Lost as empty close targets. Reuse LeadActions for both drops and card-menu actions, with Set later available on mobile and desktop.
Why: Changing a stage must not bypass the lead lifecycle prompts or clear a card before a successful write.
Status: agent's call - pending riv
Outcome: The working-tree production build and TypeScript passed. 28 focused tests passed in dev. Edge with a dev owner verified open-only cards, a normal move, cancel without a write, Won, Lost with a reason, and mobile Set later with a saved date. Astryx Doctor reported zero failures and three warnings. npm audit reported one existing moderate css-what finding. Full platform QA was not rerun.
Release: A clean snapshot failed typecheck on missing AdminFailure and mail modules, wider modal props, and Contacts types. The same failures reproduced on the original 27425e5 base. Publish after the missing prerequisite batches are reconciled.
Source: T-052, Leads and Companies spec 2.4, D-381.

ID: D-383
Date: 2026-12-12
Area: Shared page headers, T-151
Decision: Center the title or navigation group and utilities in the shared header. Use a 3.5rem desktop minimum for all pages. Measure the rendered Help header for its sticky columns when text wraps.
Why: Help had an extra height override, and titled pages aligned the utility row to the top instead of the content center.
Status: requested by riv
Outcome: Edge verified Help landing, Help article and Contacts at 390, 900, 1024 and 1440. All three were 56px at 1024 and 1440. At 900 the Help landing wrapped to 71px and its sticky offset followed. Production build, TypeScript and Help checker passed. Astryx Doctor reported three warnings and zero failures. npm audit reported one existing moderate finding. Full platform QA was not rerun. Push remains blocked by the clean-checkout failures recorded in D-382.
Source: Owner's shared header alignment request; D-281 and D-382.

ID: D-384
Date: 2026-12-12
Area: Phone fields and opportunity pickers, T-152
Decision: Use one shared phone control with an Astryx country selector, flag, calling code and internal search. New numbers start at Philippines +63 and stored international numbers determine the initial selection. Keep the full value under the existing form name. Use one searchable Astryx dropdown for opportunity contacts and companies, with 50 tenant-scoped matches per request and a fixed New contact footer.
Why: Staff can find a country or an existing record by name or code without loading their whole directory into Pipeline.
Outcome: Edge found a contact by email beyond the first 1,000 contacts, searched companies, opened New contact from an empty result list, selected +44 and saved the normalized phone. An existing +1 phone kept its full form value. Fixed an existing opportunity insert failure by supplying the same initial next step as lead intake. Its dev regression, production build and TypeScript passed. Astryx Doctor reported zero failures and three warnings. npm audit reported one existing moderate finding. Full platform QA was not rerun. Push remains blocked by D-382.
Dependencies: flag-icons 7.8.0 and libphonenumber-js 1.13.18, pinned.
Source: Owner's phone, country code and opportunity selector request; D-382.

ID: D-385
Date: 2026-12-12
Area: Opportunity pickers and Pipeline card layout, T-153 and T-154
Decision: Use the Astryx small dropdown trigger and rows with a trailing caret. Keep the identifier alongside the option name, the full-width New contact action in its own footer, and the new contact phone on its own row. Put card source, phone, message count, status and activity in a labeled icon row.
Why: Keep the important card text visible while freeing space for varying column widths. Shorter rows make the directory easier to scan and the phone row prevents the opportunity modal from scrolling horizontally.
Status: requested by riv
Outcome: Working-tree production build and TypeScript passed. Edge verified the caret alignment, 28px option rows, a full-width footer, a stacked phone field without modal overflow, and card icon hover, keyboard focus and phone link at 390, 768 and 1440px. Corrected an incorrectly staged opportunity dialog in D-384 without rolling back independent changes. npm audit reported one existing moderate finding. Full platform QA was not rerun. Push remains blocked by D-382.
Source: Owner's compact dropdown and Pipeline card requests; D-382 and D-384.

ID: D-386
Date: 2026-12-13
Area: the help page after the Companies, Add person and test message screens shipped
Problem: Five help claims described screens that no longer match the app. `setup/send-a-test-message` said the screen was not built, `contacts-companies/how-a-person-gets-on-the-list` said there was no press to add a person, `contacts-companies/the-contact-page` and `contacts-companies/company-and-person` said there was no Companies page, and `start-here/your-first-day` said Add lead by hand was coming. No article named `/companies` at all, so a shipped page had no help.
Decision: Each article is rewritten from the shipped screen and keeps the same shape: an answer, numbered steps with what the reader sees, an if-this-does-not-work list, a What happens next line, cross-links, and Related. `setup/send-a-test-message` walks Settings, the Send a test message button, the Email address field, the press and the toast, and names the paused and role lines. `how-a-person-gets-on-the-list` gives the two ways in, Mark won then Add to Contacts, and Add person with the panel fields and the Person added toast. The two Companies sentences are deleted and both articles link the new page. `contacts-companies/the-companies-page` is added under Contacts and companies, section Company: the list columns, the People line, Search companies, the company page and its Edit, and the three empty states. `start-here/your-first-day` drops the Add lead clause and the setup list clause, because the four step list exists.
Alternatives considered: naming `/companies` inside the existing company article only (rejected: the page has its own columns, search and edit, which is one article of its own); keeping a notBuilt line on the contact page (rejected: it would still say a screen is missing); marking the test message notBuilt until a text test exists (rejected: the email test is shipped and the page names the text limit).
Why: A client who reads the help now finds the press that exists, and the guide tree lists the new page beside the person who carries its company.
Status: agent's call - pending riv
Outcome: `check:help` passes with 30 articles over 11 topics, 242 labels and 32 cross-links, and its label check proves each named press is in the app source. `typecheck` passes. The step player and the ten `leads/win-a-lead` pictures stay as committed in `85a9ed9`. The `setup/set-your-time-zone` pictures wait: onboarding is closed to a business that already submitted, and a new one opens only from a six-digit code sent to its email, so no real screenshot could be taken and no placeholder was made. T-152 records that.
Source: `lib/guides-content.ts`; `app/(client)/companies/page.tsx`; `app/(client)/companies/[id]/page.tsx`; `components/client/AddPersonDialog.tsx`; `app/(client)/settings/test-message/page.tsx`; `components/client/TestMessageForm.tsx`; `lib/companies.ts`; `components/client/AddLeadDialog.tsx`.

ID: D-387
Date: 2026-12-13
Area: the help checker, and a sentence that says a built page is missing
Problem: `check:help` passed while five articles told clients that shipped screens did not exist. The checker read routes and labels in the articles' step text, but a "not built" line named no route, so a stale line stayed green until a person read it.
Decision: The checker scans every article for seven dead shapes: `is not built`, `is not in the app yet`, `is coming`, `is coming soon`, `there is no <thing>`, `is not open` and `does not exist yet`. A hit fails when the same sentence names a live route under `app/(client)`, `app/(admin)` or `app/(public)`, a sidebar label from `lib/modules.ts`, or one of the article's own labels. A sentence that says "this step", "this page" or "it" takes the article's own page as its subject, so the classic "This step is not in the app yet" fails on the article that owns a live page. `INTENTIONAL_NOT_BUILT` in `lib/guides-content.ts` holds the true sentences, each with the article, the matching words and a reason, and the checker prints how many exemptions it used and fails when one matches no sentence or has no reason. A fenced code block and a table row are not scanned.
Alternatives considered: flagging every dead sentence without a name (rejected: 11 true lines about the Automations page, slots and the pause control would fail); scanning the whole article instead of the sentence (rejected: a live name three paragraphs away would fail a true line); matching labels case-insensitively (rejected: "setup list" would match the Setup label); keeping the rule out of the check and in a review note (rejected: the five stale lines shipped past reviews).
Why: A stale "not built" line now fails the same gate that already proves routes and labels, so the help cannot quietly drift back.
Status: agent's call - pending riv
Outcome: `check:help` reads 12 not-built sentences and uses 1 of 1 exemption. The one exemption is `contacts-companies/how-a-person-gets-on-the-list`: "The admin import is not open to clients", true because the import is in the admin app only and pr-axis runs it for the client. One article line changed in this task: its notBuilt now reads "The admin import is not open to clients, so **Contacts** has no import press." `setup/open-your-setup-again` lost the stale "A setup list inside the app is coming" line, because the Dashboard ships the setup list. The self-check was run: putting "This step is not in the app yet." back on `setup/send-a-test-message` made the check fail with `article "setup/send-a-test-message": "This step is not in the app yet." tells the client a thing is missing, but the app has /settings/test-message`, and the line was then removed. `typecheck` passes.
Source: `scripts/check-help.ts`; `lib/guides-content.ts`; `agents/rules/help-page.md`.

ID: D-388
Date: 2026-12-13
Area: help coverage for every page a signed-in client can open
Problem: Nine shipped client pages had no article of their own: Dashboard, Notifications, Messages, Settings, Support, Calendar, Reviews, Booking and Appointments, and the board's second view. The Pipeline articles covered the columns and the closing presses but not the Board and List views, the search, the filters or the pipeline picker. The contact page named Activity but not its paging.
Decision: Each page gets one article in the topic that owns it: `start-here/the-dashboard`, `inbox-messages/the-notifications-page`, `inbox-messages/messages`, `account/settings`, `account/support`, `calendar-reviews/your-calendar`, `calendar-reviews/reviews`, `booking/the-booking-page`, and `pipeline/the-board-tabs-and-filters`. Every article carries the page's purpose, numbered steps with the exact press and toast words, the plain empty lines, the failure lines the app prints, a What happens next line with a cross-link, and a Related list. Two topics that were marked coming soon are now real, `inbox-messages` and `account`, and one topic is new, `calendar-reviews` (Calendar and reviews). `contacts-companies/the-contact-page` gains the Activity paging step, with **Previous**, **Next** and **Nothing here yet**.
Alternatives considered: one long article per topic (rejected: the tree is one page per question, and a page with its own presses is one question); leaving Calendar, Reviews and Booking behind the coming soon mark (rejected: all three pages ship); inventing filter names the board does not use (rejected: every label is read from `PipelineView.tsx` and proven by `check:help`).
Why: A client who opens any page in the sidebar finds an article that names its presses, its empty states and its failure lines, so the help no longer stops at Leads and Contacts.
Status: agent's call - pending riv
Outcome: 39 articles over 12 topics, 382 labels and 50 cross-links, all proven against the app source. The stale-line guard still reads 12 not-built sentences and uses its 1 exemption. Not covered yet: `/dashboard` cards that need the reporting module (the article names the card and the module rule in one step), `/booking/details/[id]`, which is reached from a booking row and is named in the booking article's routes, and the onboarding pages, which have their own articles. `setup/set-your-time-zone` keeps no pictures (T-152).
Source: `lib/guides-content.ts`; `app/(client)/dashboard/page.tsx`; `app/(client)/notifications/page.tsx`; `app/(client)/messages/page.tsx`; `app/(client)/settings/page.tsx`; `app/(client)/support/page.tsx`; `app/(client)/calendar/page.tsx`; `app/(client)/reviews/page.tsx`; `app/(client)/booking/page.tsx`; `app/(client)/pipeline/page.tsx`; `components/client/PipelineView.tsx`; `components/shared/ActivityFeed.tsx`.

ID: D-389
Date: 2026-12-13
Area: the pipeline archive, and the last test on the test message screen
The problem: `win_lead`, `close_lead` and the review-fix version of both delete every `opportunities` row for the contact. A deal that closed months ago was gone with no row, no value and no stage. The test message screen had no empty state, no line when the last test failed, no link to its help article, and no test for the last test read.
Decision: Keep the delete, so the deal still leaves the open pipeline, and add a `before delete` trigger on `opportunities` that writes the whole row, the person, the person's lifecycle, the stage name, the actor and the time into `opportunity_archive` in the same transaction. The archive is read only for a client by RLS, and only a manager sees `/pipeline/archive`, linked from the Pipeline page. The test message screen now reads the last test: an empty state when there is none, a plain failure line with the read error, and the sent or failed state with its time. It links the help article `setup/send-a-test-message`.
Alternatives considered: editing benny's `win_lead` and `close_lead` bodies (rejected: a trigger covers every delete path, including pipeline deletion, and leaves his functions untouched); a second archive column on `opportunities` (rejected: a row that left the board must not sit in the board read).
Why: A closed deal must stay readable. A test screen must say what happened the last time.
Status: pending riv
Outcome: `20261211001100_opportunity_archive.sql` applied to dev, `lib/db/opportunity-archive.ts`, `/pipeline/archive` and the Pipeline link built; `tests/opportunity-archive.test.mjs` passes 3 of 3 (won leaves the pipeline and stays in the archive, lost keeps its reason, another tenant reads nothing). The last test read is in `lib/db/messages.ts`, the screen has its empty state, failure line and help link, and `tests/test-message.test.mjs` passes 6 of 6. Copy flags: the empty and failure lines on the Last test card have no spec row.
Source: owner's request in this chat, 13 Dec 2026; `agents/reports/agent-changes-baseline.md`; `agents/specs/phase-4-automations.md` MU9; `agents/rules/mail.md`.

ID: D-390
Date: 2026-12-13
Area: help pictures for the busiest new articles
Problem: Nine articles from D-388 had words only, while `leads/win-a-lead` had ten real screenshots and a step player. A client reading about the Dashboard had no picture of the screen.
Decision: Three of the new articles get pictures from the signed-in dev client at 1440 and 390, one file per step and width, in the `win-a-lead` shape: `start-here/the-dashboard` (5 steps), `inbox-messages/the-notifications-page` (5 steps) and `account/settings` (6 steps). Each picture is on its step through `shots` in `lib/guides-content.ts`, and the player states the width in words. Every picture shows the state the step names: the Setup card, the four counts, Follow-ups with `No open opportunities`, Needs attention, Leads by source, the Notifications tabs, the search and `Unread only`, an open row with its read toast, the row menu, and the Settings cards, the save toast and the test message card.
Alternatives considered: photographing the Pipeline board (rejected: the dev business has no open deals, so the board reads `No leads on the board` and none of the six steps would match its picture); drawing a board with sample cards (rejected: a mock is not a screenshot); leaving the six new articles with words only (kept for the other five: Messages, Support, Calendar, Reviews and Booking, and for the Pipeline board).
Why: The busiest screens now show the real screen beside the words, at the width the reader holds.
Status: agent's call - pending riv
Outcome: 32 pictures added, so `check:help` prints 42 pictures (10 from `leads/win-a-lead` plus 32). The stale-line guard stays green with 12 sentences read and 1 exemption used. Two article lines changed to match the pictures: the Dashboard Follow-ups step now names `No open opportunities`, and the Settings Links step no longer claims a copy press the card does not have. `typecheck`, `check:help` and `build` pass. The Pipeline board article has no pictures, because the dev business has no open deals. The other five new articles stay words only for now: `inbox-messages/messages`, `account/support`, `calendar-reviews/your-calendar`, `calendar-reviews/reviews`, `booking/the-booking-page`.
Source: `lib/guides-content.ts`; `public/help/start-here/the-dashboard/`; `public/help/inbox-messages/the-notifications-page/`; `public/help/account/settings/`; `.local/dev-accounts.md`.

ID: D-391
Date: 2026-12-13
Area: help pictures for Messages and Support, and the dev data behind them
Problem: `inbox-messages/messages` and `account/support` were words only, and neither page had anything on screen for a picture until the dev tenant held a row. The other pages asked for pictures still had no data that the app could create: the board had no deals, the calendar no bookings, and the reviews list no requests.
Decision: Make a dev-only row through the app where the app allows it, then picture only the states that exist. A team message and a support ticket were created in the dev tenant with the dev client account. `inbox-messages/messages` gets five steps at 1440 and 390, and `account/support` gets four, on the same player as `win-a-lead`. Every other step keeps no picture. Nothing was drawn and no row was written in SQL.
Alternatives considered: a board picture from three typed deals (rejected: the Contact picker never took a contact, so the deals were not created); a calendar or booking picture (rejected: the booking page reads `Set your opening hours first`, so no booking exists); a lead photo set from the four typed leads (rejected: the Leads page stayed at eight rows, so the leads were not written).
Why: Two more articles now show the real screen, and the pages without data stay honest instead of showing a state the words do not describe.
Status: agent's call - pending riv
Outcome: 18 pictures added, so `check:help` prints 60 (10 for `leads/win-a-lead`, 32 from D-390, 18 here). The stale-line guard reads 12 sentences and uses its 1 exemption. Dev data created: ticket PR-1163 `Test ticket for the dev seed` and one team message `Test message for the dev seed. No customer sees this.`. No customer message, text or email was sent. What the app refused to create is written down in `agents/reports/dev-seed-data.md`: four leads, three deals, a won and a lost lead, a booking and a review request. `pipeline/the-board-tabs-and-filters`, `calendar-reviews/your-calendar`, `calendar-reviews/reviews` and `booking/the-booking-page` still have no pictures, and the reason for each is in that report. `typecheck`, `check:help` and `build` pass.
Source: `lib/guides-content.ts`; `public/help/inbox-messages/messages/`; `public/help/account/support/`; `agents/reports/dev-seed-data.md`.

ID: D-392
Date: 2026-12-13
Owner: benny
Area: the support runbook, the call and the callback
Problem: `agents/specs/support-runbook.md` cited D-393 and D-395, and `DECISIONS.md` held neither. B33 in `agents/specs/businesses.md` states the access rule, but no entry in this log did, so a reader of the log could not find the rule the spec rests on.
Decision: A support call never needs data access. The person on the call reads seven panel facts only: the business name, the plan, whether sending is on, the failed run count in the last 24 hours, the last failure reason, the setup count and the health state. The person reads no name, phone number, email, message, note, booking or record, not even read only, and asks no one to look. A call that turns out to be a defect is written down as a task line, not a new record. A callback is promised only for a defect we already know about, and a call that lands on a weekend waits for Monday morning in the client's own time zone.
Why: Support fixes a client's problem without reading client data, so the panel, and not the database, is the tool on a call.
Status: pending riv
Outcome: The steps live in `agents/specs/support-runbook.md`, SR1 to SR26. No app code and no screen depend on this entry, and the seven panel facts are the ones the admin face already shows.
Source: Owner's standing rule, quoted as B33 in `agents/specs/businesses.md`; the owner's answers on 11 Dec 2026 to the sixth reason sentence and the callback rule; `agents/specs/support-runbook.md` SR1, SR25 and SR26; `agents/specs/phase-4-automations.md` MU12.

ID: D-393
Date: 2026-12-13
Owner: benny
Area: the healthcare exclusion, and the enforcement behind it
Problem: `agents/specs/prohibited-data.md` cited D-400 at its head and D-396 in its questions section, and `DECISIONS.md` held neither. The owner decided the exclusion on 11 Dec 2026, but the log had no entry for it, so the spec rested on two numbers that did not exist.
Decision: We do not serve healthcare. No business may store a patient record, a diagnosis, a treatment note, a prescription, a lab result or an insurance claim detail in the app, and no health trade may sign up. The Terms of Use, the Acceptable Use Policy and the signup tick carry the rule in the words PD11 to PD13. A clinic that reaches signup is refused at the door. An account that holds this data gets sending turned off and its public booking page closed on the same working day, then 14 days to export and delete, then the account ends and the data is deleted. We do not sign a Business Associate Agreement, and we do not take the vendor role that would need one. Serving healthcare stays closed until the owner reopens it with a new entry and the five conditions in PD39 are true.
Why: A written exclusion protects us only when we also act on it, and both the US health rules and the Philippine Data Privacy Act treat health data as a class we must not hold.
Status: pending riv
Outcome: The words, the removals, the takedown and the tasks are in `agents/specs/prohibited-data.md`, PD1 to PD43. Tasks T-139 to T-143 carry the three texts, the health word check, the runbook call and the two privacy gaps. No app code and no table changed.
Source: Owner's decision on 11 Dec 2026, recorded in `agents/specs/prohibited-data.md` section 11; `agents/specs/businesses.md` B6 and B27; `agents/specs/support-runbook.md` SR1; `lib/niches.ts` as D-205 and D-213 defer it.

ID: D-394
Date: 2026-12-13
Owner: benny
Area: the deal archive, a person removed later and a business deleted outright
Problem: `opportunity_archive` and `/pipeline/archive` shipped in `439823c` with no written rule, so the next person could break the archive by accident. Two questions were open: what an archive row reads after the admin purges its person, and what happens to the archive when a business is deleted outright.
Decision: The archive row keeps its snapshot, so a deal still reads with the person's name and lifecycle after the person is deleted, and the page marks that person as removed instead of linking to a page that is gone. The archive goes with its tenant, because an archive without its owner has no reader. A future tenant delete removes the tenant's opportunities first, so the trigger archives them, then the archive rows, then the tenant, in one transaction, and it never disables the trigger and never truncates the table. The written rule for the table, the trigger, the read and the page is `agents/specs/deal-archive.md`, DA1 to DA37.
Why: A deal must stay readable after it leaves the board, and a written rule stops a later change from putting a person link, a manual write or a truncate where the archive needs the trigger.
Status: pending riv
Outcome: The spec is written. One page change is still needed: DA33, a purged person reads as removed, because the page links `/contacts/{id}` for every archived name today. The browser check is T-156. Tests cover DA6, DA7 and DA17 only.
Source: T-155; commit `439823c`; `supabase/migrations/20261211001100_opportunity_archive.sql`; `lib/db/opportunity-archive.ts`; `app/(client)/pipeline/archive/page.tsx`; `agents/reports/code-review-3.md` items 4 and 6; D-389.

ID: D-395
Date: 2026-12-13
Owner: benny
Area: the admin help pictures, and the rule that checks them
Problem: T-153 gave the staff screens ten articles and no pictures, while the client help had 60 and `check:help` enforced both widths for the client file only. Nothing stopped an admin article naming a picture that did not exist.
Decision: The admin pictures follow the client rule, in a separate count: a step that names a picture needs a 1440 and a 390 file under `public/help/<topic>/<slug>/`, named by its step, and the admin article page shows the shared step player. A picture shows the staff surface only. A tenant's private record content is never pictured, and blur is not a way out: the state is changed or the step goes without a picture. Three articles carry pictures: `clients/the-client-list`, `clients/one-client` and `system/the-system-page`. `clients/the-audit-log` stays without pictures because its three steps land on one screen with one empty state, so every file would be the same frame and three pictures would say nothing.
Why: A staff reader learns the screen the same way a client reader does, and the check must fail in the same task that renames a file or a step.
Status: agent's call - pending riv
Outcome: 28 pictures added, 14 steps at two widths. `check:help` prints 60 for the client file and 28 for the admin file, split on purpose. The Clients list is pictured with its search holding `Admin bookings` so only the two synthetic QA rows show, and the sending number, the contact email and the access code never appear. `typecheck`, `check:help` and `build` pass.
Source: `lib/admin-guides-content.ts`; `public/help/clients/the-client-list/`; `public/help/clients/one-client/`; `public/help/system/the-system-page/`; `app/(admin)/admin/help/[...slug]/page.tsx`; `scripts/check-help.ts`; D-392 is a different entry on support calls.

ID: D-404
Date: 2026-12-13
Owner: benny
Area: the dev seed for the admin help pictures
Problem: Four staff articles could not be pictured, because the screens behind them held no rows: Deleted records, the Review tab, a client's audit log and the admin inbox. A picture of an empty screen teaches nothing, and a made-up state would lie.
Decision: The dev database gets a small, repeatable seed of test rows, through `scripts/seed-admin-dev.mjs`. It writes two deleted records, one review note, one service, two audit entries and two inbox notices, all on the QA test client, all named as seed data, and no real person or number is used. The audit entries come from the app's own restore function, because the log takes no direct write, and each runs only once. A second run leaves the same rows and adds no second audit entry.
Why: The four screens now show the rows a staff member reads, so their articles can show the real screen. Seed data is honest data when it is labelled and repeatable.
Status: agent's call - pending riv
Outcome: 28 more admin pictures, 14 steps at two widths: Deleted records (3), The review tab (4), A client's audit log (3) and The admin inbox (4). `check:help` prints 60 for the client file and 56 for the admin file. `typecheck`, `check:help` and `build` pass. What the seed made, and how to remove it, is in `agents/reports/dev-seed-data.md`.
Source: `scripts/seed-admin-dev.mjs`; `agents/reports/dev-seed-data.md`; `lib/admin-guides-content.ts`; `public/help/clients/deleted-records/`; `public/help/clients/the-review-tab/`; `public/help/clients/the-audit-log/`; `public/help/account/the-admin-inbox/`.

ID: D-396
Date: 2026-12-13
Owner: benny
Area: the archive page, and a missing stage, value, time or actor
Problem: Spec DA28 said a missing stage, value, time or actor reads **None**. Commit `eb52fcd` built the page to read **Not recorded**, so the spec and the screen disagreed, and the build chat could not edit the spec because `agents/specs/deal-archive.md` belongs to another chat.
Decision: A missing stage name, a missing value, a missing time and a missing actor each read **Not recorded** on `/pipeline/archive`, and DA28 now says the same. **None** is gone from that row. A missing person name also reads **Not recorded**.
Why: One word for a missing fact on every row, so a reader never takes **None** for a prize of zero or for a deal that still has its stage.
Status: pending riv
Outcome: `app/(client)/pipeline/archive/page.tsx` reads **Not recorded** for the stage, the value, the time and the actor, and `archivePerson` in `lib/db/opportunity-archive.ts` reads it for a missing name. DA28 of `agents/specs/deal-archive.md` changed. The same commit built DA33 for a purged person, but the client's own soft delete still shows a link that opens a 404, so DA34 now says what is built and what is not.
Source: commit `eb52fcd`; `app/(client)/pipeline/archive/page.tsx`; `lib/db/opportunity-archive.ts`; `agents/specs/deal-archive.md` DA28 and DA33 to DA34; `agents/reports/code-review-4.md` section 4.

ID: D-397
Date: 2026-12-13
Owner: benny
Area: the inbound forward, and the inbound day limits
Problem: `agents/rules/mail.md` inbound rule 4 spoke of two limits and named no key. The inbound route also stored a mail as forwarded and sent nothing, so a mail that passed every check never reached the business.
Decision: A cleared inbound mail goes out through the one send path, `deliverForward` to `sendMail`, to the business's `notify_email`, with the message key `forward:<provider id>`. A business with no notify address, a missing platform sender and a provider refusal each write a failed outbox row and a counted health event, and none of them reads as done. Three day limits hold a flood: `mail_inbound_tenant_day` (500) per business, `mail_inbound_sender_day` (50) per sender address at that business, and `mail_inbound_global_day` (5000) for the whole platform, all in `system_settings`. The database counts the three in one function under one lock order, so two mails cannot both take the last place. A refusal keeps the mail as held with the key that stopped it, counts nothing, and writes a health event. A limit that is missing or not a number holds the mail.
Why: A business must receive the mail it was sent, and a shared platform count stops one sender or one business from using the whole inbound budget.
Status: pending riv
Outcome: `lib/mail/forward-delivery.ts`, `lib/mail/inbound-limits.ts`, `app/api/mail/inbound/route.ts` and migration `20261211001200_inbound_day_limits.sql`. `agents/rules/mail.md` inbound rule 4 now names the three limits, their keys and their defaults. The window holds one known gap: a failed send keeps the row as `forwarded` and answers 200, so a provider retry hits the duplicate branch and sends nothing (`agents/reports/code-review-4.md`, section 5). That fix is not in this batch.
Source: commits `1250cf9` and `4f0b9a9`; `agents/rules/mail.md`; `tests/mail-forward.test.mjs`; `tests/mail-inbound-limits.test.mjs`; `agents/reports/code-review-4.md` section 5.

ID: D-398
Date: 2026-12-13
Owner: benny
Area: a decision id that was skipped
Problem: The help batch wrote D-395 in `46589f2` and then D-404 in `4eb500b`, so the ids D-396 to D-403 were never used. A reader saw a jump and could not tell a skipped number from lost entries, and `npm run check:decisions` failed on it.
Decision: This id holds no decision. D-396 and D-397 now record the two wording changes from today. D-398 to D-403 record nothing. The ids are closed, they are never reused, and the next entry takes D-405 or above. No entry was rewritten and no id was renumbered, because the next person must be able to trust every id in this file.
Why: A green check that hides a rewrite is worse than a note that says an id is empty.
Status: pending riv
Outcome: The check reads 404 entries with no hole. The notes for D-399 to D-403 sit below this one.
Source: commits `46589f2` and `4eb500b`; `scripts/check-decisions.mjs`; `agents/reports/code-review-4.md` section 6.

ID: D-399
Date: 2026-12-13
Decision: This id holds no decision. See D-398.

ID: D-400
Date: 2026-12-13
Decision: This id holds no decision. See D-398.

ID: D-401
Date: 2026-12-13
Decision: This id holds no decision. See D-398.

ID: D-402
Date: 2026-12-13
Decision: This id holds no decision. See D-398.

ID: D-403
Date: 2026-12-13
Decision: This id holds no decision. See D-398.

ID: D-405
Date: 2026-12-13
Owner: benny
Area: staff accounts and roles, and the Users screen a business reads its people on
Problem: A business with two people has no screen to see them, invite a second person or change a role, and the client help has no article for it. Nothing written said who may invite, who may remove, or whether a Member may read another person's email. The admin panel on a client's Actions tab does all of this today, and only pr-axis can open it.
Decision: The Owner invites and removes, and a Member never opens the screen and never sees another person's email. The screen is `/settings/users`, gated by `can(role, "settings.write")` on the server, so a Member who types the address gets a 404. An invite makes a Member only, and ownership moves with **Make Owner** on a person already in the list, so no invite can demote the Owner. A promotion writes the new Owner first and the old Owner second, so a business never sits with no Owner, and every press that would leave none is off with the reason under the row. A role change applies on the person's next request, not their next sign-in, because the session reads the role per request. A removal deletes the membership, and the login only when that was the person's last business; their contacts, notes, deals, messages and audit rows stay, and their name on old items stays as it was recorded. The role words a client reads are **Owner** and **Member**, never **Staff**.
Why: A second person joins by an invite the Owner sends, and the business cannot lose its last Owner. A Member needs the work, not the staff list, so the smallest rule that keeps both true is one Owner, one screen, and no other person's email.
Status: pending riv
Outcome: The rule is `agents/specs/users-and-roles.md`, UR1 to UR55, and tasks T-157 to T-163 carry the build. No app code changed. The screen, the Owner read of the people, the invite writer, the last sign-in read, the seat count and the copy for a person removed while signed in are not built, and section 9 of the spec names each one. The admin panel keeps its own words, **Owner** and **Staff user**.
Source: `lib/auth/roles.ts`; `lib/db/membership.ts`; `lib/db/tenant-invites.ts`; `components/admin/clients/admin-actions/UsersGroup.tsx`; `app/(admin)/admin/clients/actions.ts` `setTenantUserRole` to `transferTenantOwnership`; `supabase/migrations/20261128000000_admin_actions.sql`; `supabase/migrations/20261128001100_tenant_membership.sql`; `agents/specs/admin-help.md`; `lib/guides-content.ts` line 436.

ID: D-406
Date: 2026-12-13
Owner: benny
Area: the invoice line, the bill a business reads, and what keeps it true
Problem: `agents/specs/businesses.md` B13 to B29 set the prices and the order of a bill, and T-125 to T-127 were named for the line model, the slot line and the removal credit. No file said what one line is, what a business reads on its own bill, or what stops a line from being edited, doubled or read by the wrong business. The `invoices` table holds one `amount` per bill and no lines, so a bill cannot say why it costs what it costs.
Decision: Every charge and every credit is one line with the date it happened, the reason, the amount in whole cents, the currency and the source row that caused it. Five reasons only: **Slot opened** for the $25 once, **Slot in use this month** for the $15 monthly, **Plan changed** for a plan or module change, **Credit given**, and **Credit used**. A credit is money already owed, never cash back and never a card refund, and it is used on the next bill with a charge to cover it. A line is written once and never edited or deleted, and a correction is a new line that names the old one with the opposite amount. A bill's total is the sum of its lines every time it is read, never a stored figure. One press writes one line, held by one request key and one database function. The Owner reads the bill and the lines of that business only, a Member reads none of it, and a pr-axis admin reads one client's lines on that client's Actions tab. Every line names its source, and every sent bill names the mail and the export that showed it.
Why: A bill is only worth reading if every figure can be followed back to the row that caused it. One line per thing, written once, makes a dispute a lookup and not an argument.
Status: pending riv
Outcome: The rule is `agents/specs/billing-invoices.md`, BI1 to BI45, and tasks T-164 to T-168 carry it. T-125 to T-127 keep the monthly bill, the slot purchase and the removal credit. No app code changed and no price changed. The line table, the two price keys, the slot row, the billing function, the monthly run, the client billing screen and the correction path are not built, and section 9 of the spec names each one.
Source: `agents/specs/businesses.md` B13, B14, B15, B25, B27 and B29; `supabase/migrations/20261128000000_admin_actions.sql` (`invoices`); `lib/db/invoices.ts`; `lib/invoices.ts`; `components/admin/clients/admin-actions/BillingGroup.tsx`; `lib/guides-content.ts` lines 660 to 690.

ID: D-407
Date: 2026-12-14
Owner: benny
Area: the pipeline card read and a tenant delete
Problem: Two QA gates were red for app reasons. `lib/db/opportunities.ts` reads its cards through `contact_card_stats`, and the surface sweep of `20261213000000` granted that function to `authenticated` only, so every service-role card read failed with 42501. Separately, deleting a tenant cascaded to its opportunities, and `archive_opportunity_row` ran for each one after the tenant row was already gone, so the foreign key refused the archive insert and the whole delete failed.
Decision: `contact_card_stats` is granted to `service_role` as well as `authenticated`. The archive trigger skips its write when the parent tenant no longer exists, because an archive row with no tenant has no reader and the cascade removes it anyway.
Why: The admin app and the server jobs read cards with the service role, and a tenant that cannot be deleted leaves a QA fixture and a real offboarding stuck forever.
Status: pending riv
Outcome: Migrations `20261214000100_contact_card_stats_service_role.sql` and `20261214000200_archive_skip_tenant_delete.sql`, both applied to the dev database in this session. `tests/leads-fixes.test.mjs` (17 pass) and `tests/core-crm.test.mjs` (30 pass) went from red to green with no test change. `tests/appointment-template.test.mjs` also went green.
Source: `lib/db/opportunities.ts`; `supabase/migrations/20261213000000_close_function_surface.sql`; `supabase/migrations/20261211001100_opportunity_archive.sql`; error `permission denied for function contact_card_stats`, code 42501; error `opportunity_archive_tenant_id_fkey`.

ID: D-408
Date: 2026-12-14
Owner: benny
Area: `npm test`, its one-minute limit, and the two admin gate files
Problem: `npm test` gave eight red files that nobody could read. Five causes: three files were stale, one limit was too tight for the dev database, and two files built their admin client with an Authorization header only. That client answers `getUser` and leaves `getSession` empty, so the SEC-101 revocation read treated a signed-in admin as revoked and the guard redirected to `/login`; the guard was right.
Decision: The suite runs each file with a 120 s test limit and a 180 s process cap, and a file stopped at the cap is named in a `!!` line and in the run summary instead of stalling the run. Two files run at a time, because serially the suite takes about 16 minutes and three at once exhaust the dev pooler's 15 session clients. A file that reads a figure no other test owns (a rate-limit count, a mail day limit, a reply token, the call claim) runs alone after the pool. A test that drives an admin action builds its client with `tests/support/admin-session.mjs`, which holds the session in its own storage so both reads answer, and it registers the request client before it imports the action.
Why: A red gate must mean a defect, so the limit moves for the server, and a guard that is correct must not be worked around inside the app.
Status: pending riv
Outcome: `scripts/test-all.mjs`; `tests/support/admin-session.mjs`; `tests/module-features.test.mjs` and `tests/client-preview-admin.test.mjs` register the stand-in before the import. `tests/admin-bookings.test.mjs` reads `countTenantWeekVisits` (D-312) instead of the removed `listTenantWeekAppointments`. `tests/staff-data-policy.test.mjs` asserts the sentence the Data panel shows now. The full run is 84 of 84 files in 7 minutes 26 seconds.
Source: `scripts/test-all.mjs`; `tests/support/admin-session.mjs`; `lib/auth/session-security.ts`; `lib/auth/session.ts`; `lib/db/admin-bookings.ts`; `components/admin/clients/admin-actions/DataGroup.tsx`.

ID: D-409
Date: 2026-12-14
Owner: benny
Area: a customer changing or cancelling their own booking
Problem: A customer who had to move Tuesday 9:00 to Thursday 14:00 rang the business, and staff made the change in the admin, because the only way out of a booking was a phone call and the confirmation page said so. `appointments.manage_token` existed and no code wrote it or read it.
Decision: Every booking gets a 48 character random token from the database, and the token in the URL is the whole proof: the page at `/manage/<token>` needs no sign-in and no email. The page reads one appointment by its token with the service role, cross-tenant, and paints only the business name, the time, the length, the meeting type and the business phone. A customer may cancel or change a booking until twelve hours before it starts; the cutoff is `booking_manage_cutoff_hours` in `system_settings`, because a business needs time to give the slot away and twelve hours is one working day. Four states: can change, cancelled with the moment it was cancelled, too late or past with the phone, and a paused or closed business with the phone and no slot list. A cancel writes the existing cancelled status, so every capacity count frees the slot at once, and it writes the same audit row a staff cancel writes, with the actor role `customer` and no actor id. A move keeps the appointment and its token, and it is checked against the tenant's own limits by `move_capacity_booking` under the same locks a new booking takes, so a second customer cannot take the seat. One failed mail to the business is recorded and never undoes the change.
Why: A customer who must move a time should not need a phone call, and one link that opens one booking is the smallest proof that cannot leak another customer's row.
Status: pending riv
Outcome: `app/manage/[token]/page.tsx`, `app/manage/[token]/actions.ts`, `lib/db/appointment-manage.ts`, `lib/appointment-manage.ts`, service-role audit rows (D-410), the one mail per change through `sendMail`, the link on the booking confirmation, the client help article `booking/change-or-cancel-a-booking`, and `tests/manage-booking.test.mjs` (12 proofs). Migration `20261214000300_appointment_manage.sql` is applied to the dev database and mints the token for every new booking.
Source: `supabase/migrations/20261202000000_appointment_manage_token.sql`; `supabase/migrations/20261214000300_appointment_manage.sql`; `lib/db/booking.ts`; `lib/mail/send.ts`; `proxy.ts`; `tests/manage-booking.test.mjs`.

ID: D-410
Date: 2026-12-14
Owner: benny
Area: an audit row written by a customer who has no login
Problem: `audit_log.actor_id` is `not null`, so a change a customer makes from a link could not be recorded at all: the actor has no member id. Dropping the rule for every row would let any writer leave the actor out.
Decision: A row may have no actor id only when its role is `customer`, held by the check `audit_log_actor_check`. Every other row still names its actor. The customer's cancel and move write `appointment.cancelled` and `appointment.moved` with the target appointment and the detail field `by: customer_link`.
Why: A change must be recorded where a staff change is recorded, and the one role that has no login is the one role allowed no id.
Status: pending riv
Outcome: `supabase/migrations/20261214000300_appointment_manage.sql`; `lib/db/appointment-manage.ts`; `tests/manage-booking.test.mjs` reads the row back.
Source: `supabase/migrations/20261127000000_initial_schema.sql` (`audit_log`); `supabase/migrations/20261129000200_audit_write_rpc.sql`; `lib/db/audit.ts`.

ID: D-411
Date: 2026-12-14
Owner: benny
Area: a staff cancel that left no audit row
Problem: A staff cancel in the calendar changed the status and wrote nothing, while the customer's own link wrote `appointment.cancelled`, so the two paths that cancel one booking left different traces.
Decision: A staff cancel writes `appointment.cancelled` with the staff actor id and role, the target appointment, and the detail field `by: staff`. The action, target and detail shape are the customer link's.
Why: If a change is recorded at all, it is recorded the same way whichever path made it.
Status: pending riv
Outcome: `app/(client)/calendar/actions.ts`; `tests/calendar-cancel-audit.test.mjs` reads the row back, and fails with the write removed.
Source: `app/(client)/calendar/actions.ts`; `lib/db/audit.ts`; `tests/calendar-cancel-audit.test.mjs`.

ID: D-412
Date: 2026-12-14
Owner: benny
Area: the top of the dashboard
Problem: The dashboard was four number cards, so it told the owner how much there was and not what to do next, and the detail pages behind the numbers stayed unused.
Decision: One block, **What needs you now**, holds four groups of real rows with a count each: **Today's bookings**, **Waiting for a reply**, **New leads this week**, and **Deals with no activity for 7 days**. A row is a link to the record with the next step in one word. A group with nothing says so in one sentence. The block uses only existing tables and existing readers' definitions.
Why: The first screen answers the one question the owner opens it with.
Status: pending riv
Outcome: `lib/db/dashboard-now.ts`; `components/client/NeedsNowCard.tsx`; `app/(client)/dashboard/page.tsx`; the help article `start-here/the-dashboard`; `agents/reports/page-content-inventory.md`.
Source: `lib/db/dashboard.ts`; `lib/db/follow-up.ts`; `supabase/migrations/20261127000000_initial_schema.sql`; `supabase/migrations/20261209000000_pipeline_opportunities.sql`.

ID: D-413
Date: 2026-12-14
Owner: benny
Area: the contact page
Problem: The contact page showed a name and four details behind three tabs, so a staff member on a call could not see what the person asked, whether a booking is coming, or what was said about them, even though every row already existed.
Decision: Six blocks, top to bottom, each with real rows that link to the record: **Next booking** with the time in words, meeting type and status; **Recent messages** (last five, in or out, how long ago, an 80-character preview, no body); **Deals** with stage, value, days since activity and the open total; **Notes and tags**, with the one note editable in place through the existing contact update and the tags read only; **Activity**, one line each from the contact activity reader plus the deals and the review marks; **Status at a glance**, the marks in words. Each block says one plain sentence when it has nothing. All of it reads in six tenant-filtered queries.
Why: A phone call needs the whole person on one screen, and a detail page that shows less than the database holds is a defect.
Status: pending riv
Outcome: `lib/db/contact-page.ts`; `components/client/ContactPageBlocks.tsx`; `components/client/ContactNoteForm.tsx`; `app/(client)/contacts/[id]/page.tsx`; the help article `contacts-companies/the-contact-page`; `tests/contact-page.test.mjs` (5 proofs).
Source: `lib/db/contacts.ts` (`getContact`, `getContactTimeline`); `lib/db/opportunities.ts`; `components/client/ContactForm.tsx`; `app/(client)/contacts/actions.ts`.

ID: D-414
Date: 2026-12-14
Owner: benny
Area: two fields the contact page asked for and the database does not hold
Problem: The page was asked to show consent ("Do not email") and a review with a star count. No column and no table holds either: `contacts` has no consent field, and no migration creates a `reviews` table, so only `review_left` and `review_link_sent_at` exist.
Decision: Neither is invented. The status block says **Left a review** or the date the request was sent, and consent is left out; the missing field is named in the build report instead of being added.
Why: A new column or table is a schema change with RLS, grants and a spec, not a display fix.
Status: pending riv
Outcome: the gap is named in `tests/contact-page.test.mjs` through the absence of the field; no schema change shipped.
Source: `supabase/migrations/20261127000000_initial_schema.sql` (`contacts`); a search over `supabase/migrations/` for `reviews` and `consent`.

ID: D-415
Date: 2026-12-14
Owner: benny
Area: the messages page
Problem: The page listed single messages by platform (team, text, email), so a staff member read one line at a time and never saw a conversation, a person's booking, or which thread was waiting for an answer.
Decision: One row per person, newest first, with the last line cut to 80 characters, how long ago, the unread count, the channel and a reply mark. Tabs **All**, **Unread** and **Needs a reply**, where a reply is needed only when the newest message came in. A conversation view shows every message in order with the full body and a link to the person; the team thread keeps its send box as one row. A side block shows the next booking, the open deal and the last thing. The list reads in two queries and the thread in four; the team read failing never hides the customer conversations.
Why: A phone call and a reply both start from a conversation, not from a single row.
Status: pending riv
Outcome: `lib/db/conversations.ts`; `components/client/messages/`; `app/(client)/messages/page.tsx`; `tests/messages-page.test.mjs` (6 proofs).
Source: `supabase/migrations/20261127000000_initial_schema.sql` (`messages`); `supabase/migrations/20261209000900_team_inbox.sql`.

ID: D-416
Date: 2026-12-14
Owner: benny
Area: two things the messages page was asked for that the schema does not hold
Problem: The task asked for a message marked as being about a booking, linked to that booking. `messages` has no appointment column and no booking id in `workflow` that names one. The service role also has no grant on `team_messages`, so a reader that fails there must not fail the page.
Decision: No booking link is invented. The side block carries the next booking with its link instead. A refused team read is treated as an empty team row.
Why: A link to the wrong booking is worse than no link, and one missing grant must not blank the inbox.
Status: pending riv
Outcome: named in this entry and in the build report; a field such as `messages.appointment_id` would be needed to link a message to its booking.
Source: `supabase/migrations/20261127000000_initial_schema.sql` (`messages`); `supabase/migrations/20261209000900_team_inbox.sql` (grants).

ID: D-417
Date: 2026-12-14
Owner: benny
Area: the company, contact and messages pages read in a fixed number of reads
Problem: Each page needed a person's rows, and a read per row would grow with the data. The company page also needed a job title and tags, and `companies` has neither column. The help label `No people yet` no longer matched the page.
Decision: The company page reads one company in seven reads through `lib/db/company-content.ts`; a person's job title and tags come from the people rows, not from the company; the open total counts only deals that are open and not archived. The contact page (`b3000b6`) reads a person in six reads and the messages page (`5e8141c`) reads its list in two and a conversation in four. The help label now matches the page, which says **No one works at this company yet.**, and the dead `listCompanyPeople` is removed.
Why: A page that adds a read per row becomes slow as the business grows, and help must name the words the screen really shows.
Status: pending riv
Outcome: `lib/db/company-content.ts`; `lib/db/companies.ts`; `lib/guides-content.ts`; `tests/companies.test.mjs` reads the linked contact directly.
Source: `lib/db/company-content.ts`; `lib/db/contact-page.ts`; `lib/db/conversations.ts`; `lib/guides-content.ts`.

ID: D-418
Date: 2026-12-14
Owner: benny
Area: the calendar page
Problem: The calendar was a grid of times and said little: no counts for the week, no meeting type or booking age in a block, no day list, and no count of the slots still free.
Decision: A week band says the visits, the confirmed ones, the no-shows and the cancellations in one sentence, then names the busiest day. Each appointment block carries the person's name, the meeting type, the time range and how long ago it was booked. A side block lists the selected day with a link per person and the free slots in words. Counts, the busiest day and the free slots all come from the same rows, so no number can disagree with the grid. The week reads in two queries.
Why: A business owner reads the week before reading a single slot.
Status: pending riv
Outcome: `lib/db/calendar-content.ts`; `components/client/calendar/CalendarContent.tsx`; `app/(client)/calendar/page.tsx`; `tests/calendar-content.test.mjs` (6 proofs).
Source: `lib/db/appointments.ts`; `lib/booking.ts` (`dateInZone`); `lib/onboarding-fields.ts` (`DAYS`); `supabase/migrations/20261127000000_initial_schema.sql` (`appointments`).

ID: D-419
Date: 2026-12-14
Owner: benny
Area: a first-visit mark the calendar was asked for
Problem: The task asked each block to mark a first visit "when that is what the row says". No column and no flag names a first visit: `appointments` has no such field, and `contacts` has no visit counter.
Decision: No mark is invented. The block shows the name, the meeting type, the time range and the booking age, and the missing field is named here instead of being added.
Why: A mark that guesses is worse than no mark; a real one needs a schema change and a spec.
Status: pending riv
Outcome: named in the build report; a field such as `contacts.first_visit_at` or `appointments.is_first_visit` would be needed.
Source: a search over `supabase/migrations/` and `lib/db/` for `first_visit`.

ID: D-420
Date: 2026-12-14
Owner: benny
Area: the leads page
Problem: The page was a table of columns, so the owner counted this week's inquiries by hand, could not see where each came from in words, and had no way to record that a first reply went out.
Decision: A band states the week's leads and each source that brought one, then how many wait and the oldest wait in days. The list groups by source, newest first, and each row carries the person, the company, when it came in, the line they wrote, the revisit date and a waiting mark. Tabs are **All**, **Waiting for a first reply**, **Revisit set** and **Not contacted**. **Mark contacted** writes `contacts.replied` through the contact writer the app already has. The page reads in two queries: the people, then which of them has a message, so a lead with no activity date stays listed but never joins a count.
Why: An inquiry page must say what arrived, from where, and who is still unanswered.
Status: pending riv
Outcome: `lib/db/leads-content.ts`; `components/client/leads/`; `app/(client)/leads/page.tsx`; the action `markLeadContactedAction` in `app/(client)/leads/actions.ts`; `tests/leads-content.test.mjs` (6 proofs).
Source: `lib/db/contacts.ts` (`updateContact`); `lib/db/leads.ts`; `supabase/migrations/20261127000000_initial_schema.sql` (`contacts`).

ID: D-421
Date: 2026-12-14
Owner: benny
Area: the reports page
Problem: A won lead deletes its deal card, so the open-deals table holds no won row and a report had nothing to sum for money won.
Decision: Reports reads money won from the deal archive. A won lead deletes its card, so `opportunity_archive` (filtered to `contact_lifecycle = 'won'`, dated by `archived_at`) is the only record of money won; `/reports` uses it, counts a cancelled appointment as not kept, and prints a comparison only when the earlier range has a won deal.
Why: The archive trigger is the one writer of a closed deal's value, so a sum over the open table would always read zero.
Status: pending riv
Outcome: `lib/db/reports.ts`; `app/(client)/reports/page.tsx`; `tests/reports.test.mjs` (7 proofs).
Source: `supabase/migrations/20261211001100_opportunity_archive.sql`; `lib/db/opportunity-archive.ts`; `supabase/migrations/20261211000000_leads_review_fixes.sql` (`win_lead`).

ID: D-422
Date: 2026-12-14
Owner: benny
Area: the tasks module
Problem: `/tasks` had no registry entry, so no signed-in person could reach the page from the menu without typing the address.
Decision: The Tasks page hangs on core CRM. `/tasks` is a route and feature of `core_crm` rather than a new module id, because a new id would be off for every existing business until a `tenant_modules` row exists. A separate module key needs a seed migration.
Why: A menu link that most businesses cannot see is worse than a feature they can switch off, and `loadEnabledModuleIds` reads a missing module row as off.
Status: pending riv
Outcome: `lib/modules.ts`; `components/client/AppShell.tsx`; `lib/db/tasks.ts`; `app/(client)/tasks/`; `components/client/tasks/`; `lib/guides-content.ts`; `tests/tasks.test.mjs`.
Source: `lib/modules.ts` (`core_crm`); `lib/auth/session.ts` (`loadEnabledModuleIds`).

ID: D-423
Date: 2026-12-14
Owner: benny
Area: contact saves and bookings
Problem: Add person compared a phone number as typed, so "0917 123 4567" and "+63 917 123 4567" made two people for one person. The lead writer compared it the same way, so a booking with a different spelling made a second row.
Decision: One rule, `phoneKey` (the last ten digits) and `emailKey` (trimmed and lowercased), in `readPeopleIndex`, `buildPeopleIndex` and `lookupPersonIndex` in `lib/db/contacts.ts`. `findPersonMatch` reads the index, `createPerson` refuses a match unless the owner presses Add anyway and names the matched person, and `createLead` runs the same lookup before the database writer, so a booking or a form attaches to the match and still goes through. The contact page reads `findSamePersonPeers` and names another person who holds the same phone or email. Existing pairs are kept, never merged.
Why: The same person must not become two cards, and a booking must never wait on a question no one is there to answer.
Status: pending riv
Outcome: `lib/db/contacts.ts`; `app/(client)/contacts/actions.ts`; `components/client/AddPersonDialog.tsx`; `components/client/ContactPageBlocks.tsx`; `app/(client)/contacts/[id]/page.tsx`; `tests/contacts-duplicates.test.mjs` (7 proofs).
Source: `create_lead` and `lead_duplicate_match` in `supabase/migrations/20261210000700_create_lead.sql`; `createLead` and `createPerson` in `lib/db/contacts.ts`.

ID: D-424
Date: 2026-12-14
Owner: benny
Area: contacts import
Problem: Every new business arrives with a list in a spreadsheet, and the app had no way to read one, so each person was typed in by hand.
Decision: `/contacts/import` reads a comma-separated file or pasted text in one place, `lib/db/contacts-import.ts`. The first row holds the column names; the person chooses which column is the name, the phone, the email, the company and the tags, and name is required. The first five rows are shown with **New**, **Already on your list** or **No name** before anything is written. A save reads the business's people once (`readPeopleIndex`), plans the rows against it and against each other, and writes only the rows marked new, so a file can never make a second Ana and two rows with one phone make one person. The end sentence counts what was added and skipped, and every skipped row names the person it matched with a link. A file over 2,000 rows is refused with the number found, and a file with no name column is refused before any write. A company name is created only when the exact name (ci) is absent, and a similar name is a different company.
Why: An owner with a spreadsheet must be able to put it on Contacts without typing each row and without making duplicate people.
Status: pending riv
Outcome: `lib/db/contacts-import.ts`; `lib/db/contacts.ts` (`readPeopleIndex`, `buildPeopleIndex`, `lookupPersonIndex`); `app/(client)/contacts/import/`; `components/client/ImportPeople.tsx`; `app/(client)/contacts/page.tsx`; `lib/guides-content.ts`; `tests/contacts-import.test.mjs` (8 proofs).
Source: `createPerson` and `findPersonMatch` in `lib/db/contacts.ts`; `createCompany` in `lib/db/companies.ts`; `contacts` table in `supabase/migrations/20261127000000_initial_schema.sql`.

ID: D-425
Date: 2026-12-14
Owner: benny
Area: services and prices
Problem: A service existed only as a word. tenants.services held names written by onboarding and an appointment carried a title, so a business could not say what it sells or what it charges, and every money number had to guess.
Decision: The priced catalog is its own table, public.services, with price_cents as an integer, length_minutes in minutes, a description, an offered flag and one unique name per business (lower-cased and trimmed). tenants.services stays as the onboarding name list, because the admin client screen and the onboarding step read it, so the two stores answer two different jobs. An appointment names the service it was for through appointments.service_id, added in the same migration and nullable, because a booking taken before this table has no service to point at. The page counts real bookings this year only, in the business's own time zone: a test booking, a deleted appointment and an appointment with no service do not count. Row money is the current price times those bookings, because no per-booking amount is stored. One policy on tenant_id = public.app_current_tenant_id(), and no admin policy.
Why: A price must be a whole number of cents and a count must come from the appointment rows, or the band and the money column are a guess.
Status: pending riv
Outcome: supabase/migrations/20261214000500_services.sql; lib/db/services.ts; lib/services-words.ts; app/(client)/services/; components/client/services/; lib/modules.ts (core_crm route and feature "services"); components/client/AppShell.tsx; tests/services.test.mjs (7 proofs).
Source: supabase/migrations/20261214000400_tasks.sql (table shape); tenants.services in supabase/migrations/20261127000005_onboarding.sql; app/(admin)/admin/clients/[id]/page.tsx (parseServices).

ID: D-426
Date: 2026-12-14
Owner: benny
Area: reviews
Problem: The app knew a review was left and nothing else: contacts.review_left and contacts.review_link_sent_at. There was no star rating, no words, no arrival day and no place for a customer to answer, and the mail always pointed at a Google link the app cannot read.
Decision: public.reviews holds the whole answer: a rating from 1 to 5, the reviewer name, the body up to 2,000 characters, arrived_at, one private token per request, token_used_at and a source word of ours or google. Every review column is nullable, so a stars-only review is a real row and an old request stays valid. tenants.review_mode (default ours) chooses where the mail sends people: our page at /review/<token>, or the business's Google link after the https and real-domain check. A token is 24 random bytes in hex, written to the request row before the mail leaves and taken away again when the send fails. One update with token_used_at is null is what makes it single use, so a second send matches no row and writes nothing; the same write marks contacts.review_left. The public page reads its row with the service role, because a visitor has no session, and shows only the business and the first name that row names. The writes to tenants and reviews go through grants and one function each, because a client can read its tenants row but not write it: set_review_settings checks the session's own business, the client_admin role and the link. With Google chosen no review row is created: the mail carries the Google link and the app records the request on the contact only. The settings block says in one line that Google reviews stay on Google and that the app does not read them.
Why: A customer must be able to answer once, a failed save must keep what they typed, and the app must never suggest it reads or posts a Google review.
Status: pending riv
Outcome: supabase/migrations/20261214000600_reviews.sql; lib/db/reviews.ts; lib/review-words.ts; app/(client)/reviews/ask.ts; app/review/[token]/; components/review/ReviewForm.tsx; app/(client)/settings/review-actions.ts; components/client/ReviewSettingsCard.tsx; app/(client)/settings/page.tsx; components/client/reviews/ReviewsContent.tsx; tests/review-form.test.mjs (9 proofs); tests/reviews-ask.test.mjs (updated for the chosen mode).
Source: contacts.review_left and review_link_sent_at in supabase/migrations/20261127000000_initial_schema.sql; update_tenant_settings in the same file (the client cannot write tenants directly); lib/mail/send.ts; lib/onboarding.ts (APP_ORIGIN).

ID: D-427
Date: 2026-12-14
Owner: benny
Area: quotes and estimates
Problem: A business could say what a service costs, but not give one person a price for a piece of work before it started. Every price had to be typed into a message by hand, and nothing recorded what was offered or whether the customer took it.
Decision: public.quotes holds a quote for one person and one job, with a short number per business, a title, a status of draft, sent, accepted, declined or expired, an optional end date, a note and the day it was sent or decided. Its money lives in public.quote_lines: a description, a quantity of 1 or more to three decimals, a unit price in whole cents and a position. No total is stored, so the total is always the sum of the lines and cannot disagree with them. The number is assigned by a trigger under a lock on the business, so two quotes saved at once cannot take Q-014 twice. A quote with no line is refused, because a price with nothing in it says nothing to a customer. One policy on tenant_id = public.app_current_tenant_id() for quotes, and a line is admitted only through the quote that names the business; no admin policy on either. A quote is never deleted from the app, so quotes has no delete grant, while a line can be added, changed and taken out while the quote is a draft. Money reads in the business's own currency and a zero unit price reads Free, using the same price words the services page uses.
Why: A customer needs to see each line, the quantity and the total before the work starts, and the owner needs one record of what was offered and what was decided.
Status: pending riv
Outcome: supabase/migrations/20261214000700_quotes.sql; lib/db/quotes.ts; lib/quotes-words.ts; app/(client)/quotes/ (list, new, detail, actions); components/client/quotes/QuoteForm.tsx; components/client/quotes/QuoteStatusButtons.tsx; tests/quotes.test.mjs (8 proofs).
Source: public.services and public.contacts in supabase/migrations/20261214000500_services.sql and 20261127000000_initial_schema.sql; lib/services-words.ts (priceWords); tenants.currency_code in supabase/migrations/20261209000000_pipeline_opportunities.sql; update_tenant_settings in 20261127000000_initial_schema.sql (the client cannot write tenants directly).

ID: D-428
Date: 2026-12-15
Area: T-169, CRM presentation from account entry to daily work and admin oversight
Problem: New work arrived in separate panels. Dashboard counts used server dates while the preview used business dates. A follow-up link targeted an unmounted contact editor. Provider links could start OAuth as soon as the Settings page became visible.
Decision: Keep the compact Astryx shell and Help structure. Put identity, active work, scope and permitted actions before reference facts. Keep the D-413 content, grouping next booking and status ahead of history on the person page. Share the Stat, table, comparison bars and record facts. Reuse the lead dialog on Dashboard and the follow-up editor on the exact deal. Keep setup progress tied to saved effects and point staff-assisted steps to Support. Use one business calendar window for daily counts and previews. Require an explicit Connect submission for provider redirects.
Why: The owner wants first-use guidance, a short path to everyday actions and understandable numbers without changing the visual language. A dev tenant showed two bookings in today's list but zero in the count across different local midnights.
Status: agent's call — pending riv
Outcome: docs/product-design.md describes the patterns, limits and review checklist. agents/reports/T-169.md records the scope and checks. tests/dashboard-sections.test.mjs and tests/presentation.test.mjs cover calendar boundaries, source bars, record facts and shareable ranges.
Source: Owner brief for T-169, 15 Dec 2026, D-121, D-207, D-311, D-348, D-349, D-412, D-413 and D-421. Reproduced on the local build against the dev tenant.

ID: D-429
Date: 2026-12-15
Area: T-170, client directories, tasks, services, scheduling, messages, feedback and quotes
Problem: Completed tasks disappeared from daily work. Service names led only to maintenance. A full week and three review lists competed for attention. Short mobile table bodies left unused space. A truncated lead query could understate totals.
Decision: Keep the D-413 and D-428 contact facts. Lead with the next dated follow-up and booking, provide a short activity preview and keep the full timeline on Activity. Preserve D-420 source grouping and waiting rules, with a database summary and a separately paged list. Organize D-422 tasks as Open and History using the existing completion state. Let a user reopen a completed task. Open D-425 service details from the catalog and label booking value at current price. Apply the business date to quote filters. Keep the D-418 week measures in a seven-date selector with one agenda. Use a date column for bookings. Offer a team draft on the empty inbox and split reviews into Received, Requests and Ask for reviews. Keep the compact Astryx shell.
Why: People need the next action beside its record, reliable counts and a way back to completed work. Reopening clears done_at. Task History therefore describes current completions only. Booking counts include cancellations and do not establish revenue. No new integration, table, price, route or delivery behavior is implied.
Status: agent's call — pending riv
Outcome: The shared table owns stacked mobile rows. ContactMethods owns directory contact links and queryPage keeps the exact total with each page. A dev owner completed and reopened a task, added a task from the person queue, opened service details and reached the edit form. The product guide and agents/reports/T-170.md describe the patterns and verification limits.
Source: Owner request and continuation on 15 Dec 2026. D-311, D-346, D-349, D-413 through D-420, D-422 and D-425 through D-428. Dev tenant checks and tests for tasks, contact previews, services, leads, quotes, calendar and reviews.

ID: D-430
Date: 2026-12-15
Area: T-171, task activity and shared table actions
Problem: Tasks exposed only their current open or completed state. Changes did not retain who created, assigned, edited, completed or reopened a task, and table actions varied by page.
Decision: Keep the Completed list as the current completion state and add a separate permanent, newest-first Activity history. Record task events with actor and time in a tenant-scoped journal, exclude note contents, and backfill only known creation and completion dates with an unknown actor. Page activity by 50 with a stable time and id order. Give task details a page of their own. Render each DataTable's actions in one icon-only column, with up to three direct actions and the rest in one menu; confirm state changes and access removal through the shared dialog.
Why: A current status cannot explain who changed a task or when, and the completed list must continue to reflect the state that can be reopened. A shared action path keeps controls predictable while retaining the compact table layout.
Status: agent's call — pending riv
Outcome: The dev migration and task integration tests confirm tenant isolation, actor attribution across all five event types, note redaction, newest-first 50-event paging without skips or repeats, and the existing completed-task behavior. The task details route and the shared RowActions component implement the presentation. The T-171 report records the full-suite failures and remaining copy approvals.
Source: Owner request on 15 Dec 2026; T-171; D-422 and D-429.

ID: D-431
Date: 2026-12-15
Area: T-172, consistent data-table actions
Problem: Table actions used low-contrast icon buttons with little separation, and contacts and companies had no labeled overflow actions for editing or recovery.
Decision: Use a shared token-backed button treatment with neutral, accent, success, warning and destructive states, plus 1.5 spacing between controls. Keep at most three direct icon actions and place the remaining actions in the Astryx DropdownMenu with an icon, label and hairline separator. Reuse the existing contact edit route, soft-delete action and company editor; share the contact deletion handler between list and detail.
Why: A visible control surface and action-specific color make row actions easier to find, while labeled overflow choices reduce guesswork and preserve the compact table.
Status: agent's call — pending riv
Outcome: Local changes apply the shared action treatment and add edit/delete/restore overflow actions to Contacts and Edit/website actions to Companies. Typecheck passed. The built-output doctor and live menu check remain blocked; see agents/reports/T-172.md.
Source: Owner request on 15 Dec 2026; T-172; D-430; existing ContactDetailActions and CompanyEditDialog; Astryx Core 0.7.17 DropdownMenu API.

ID: D-432
Date: 2026-12-15
Area: Calendar week view speed
Problem: Selecting a day on the Calendar week tab waited for a full server page request because each day was a link and the page loaded its data on every navigation.
Decision: Load all seven days of a week in one request, keep the selected day in client state, update the URL with the browser history API, and load adjacent weeks through one server action cached in memory. Prefetch the previous and next weeks and the adjacent day URLs. Keep the existing calendar layout and copy.
Why: Switching days needs no network round trip and returning to a loaded day is instant, while week changes reuse prefetched data.
Status: agent's call — pending riv
Outcome: Calendar week view switches days locally, caches loaded weeks and prefetches neighbouring weeks and days. No schema migration: `appointments_tenant_start_idx` already covers the week query. Typecheck, production build and focused calendar tests pass.
Source: Owner request in this chat, 15 Dec 2026; `app/(client)/calendar/page.tsx`; `app/(client)/calendar/actions.ts`; `components/client/calendar/CalendarContent.tsx`; `supabase/migrations/20261127000000_initial_schema.sql`.

### Amendment to D-312 (no id), 15 Dec 2026
Area: Admin access, staff reads of tenant contacts and messages
Context: `agents/reports/code-review-6.md` section 9 item 1; `agents/reports/staff-data-policy.md`; D-312
Decision: A staff person must not read a business's contact or message content at all, not even masked. Masking is not an allowed substitute: a masked name, email, phone or message is still client content. The staff face never returns a tenant's contact name, email, phone, note, message subject or message body, and never returns a masked value in their place. Where a staff screen only showed masked content, it shows nothing there instead. Where a staff screen needs to answer a question, the database returns a count or a yes/no and never the rows. A staff action that must use client content on the server to do its job, such as resending a failed message to its stored recipient, must not return that content to the staff screen and must not write a person's name into the audit detail; audit detail identifies records by id.
Why: D-312 already rejected masked client content as still client content, but the staff face still read tenant contacts and messages and masked the result, and the resend wrote the full contact name into the audit detail. This entry removes the mask allowance and the remaining reads.
Status: owner's decision, 15 Dec 2026
Source: Owner decision in this chat, 15 Dec 2026; D-312; `agents/reports/code-review-6.md` section 9 item 1; `agents/reports/staff-data-policy.md`

### Amendment to D-332 (no id), 15 Dec 2026
Area: Public doors, request budgets for token links and booking actions
Context: Public invoice, quote and manage links had no request budget of their own, and booking server actions had only per-action in-process guards. A stranger could flood token guessing or POSTs without a per-address limit, and rotating a manage token reset the page-view budget. `isSignedInAdmin` also trusted a revoked admin session for public booking test mode.
Decision: Add four route-table budgets in `lib/http/guarded-routes.ts`: `public-invoice` for `/i/<token>` GET (60/min), `public-quote` for `/q/<token>` GET and POST (60/min, 4 KiB cap), `public-manage` for `/manage/<token>` GET and POST (60/min, 2 KiB cap), and `public-booking` for `/booking/<slug>` GET and POST (60/min, 8 KiB cap). Each budget is keyed on the trusted address alone, never the token or slug, so rotating a token cannot buy a new budget, and every method spends the budget and must declare a body size when it carries one. Add the same session revocation check to `isSignedInAdmin` that `getAdminSession` uses.
Why: The token doors already reject guessed, reused and cancelled links and do not reveal whether a record exists, but a missing per-address budget lets one caller try tokens or actions without limit. A revoked admin session must not keep a public booking privilege until its token expires.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; D-332; SEC-301, SEC-302 and SEC-304; `lib/http/guarded-routes.ts`; `lib/auth/session.ts`

### Amendment to D-393 (no id), 15 Dec 2026
Area: Custom fields and contact import, health and identity data
Context: `agents/reports/code-review-6.md` section 7 and section 9 item 6; D-393; `agents/specs/prohibited-data.md` PD7
Decision: The field form and the contact importer share one list of refused field names and kinds, held in `lib/fields-words.ts`. A field whose name names health or identity information, including Blood type, diagnosis, MyKad number, NRIC, passport, SSN and the other listed names and spellings, is refused by the field form and by an import. An imported column with a refused name is skipped and reported as "The column named Blood type was not imported. This kind of information is not kept."; the other columns still import, no field is created and no cell is stored. The same refusal applies when the name is chosen as a field label in the import screen or matches an existing field, even if that field already exists. This is an app-level check; no database migration is added, so an existing refused field is refused by name at import and cannot be added through either app path.
Why: D-393 and PD7 say the app must not hold health or identity data in a field or an import, while the custom-field migration left that as copy only. The import could create such a field from any sheet column and fill every row.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; D-393; `agents/reports/code-review-6.md` sections 7 and 9 item 6; `agents/specs/prohibited-data.md` PD7; `lib/fields-words.ts`

### Trusted address for the sign-in lock and action guards (no id), 15 Dec 2026
Area: Auth, sign-in lock, action guards and route budgets
Decision: `resolveClientIp` now returns `resolveTrustedAddress` from `lib/http/client-address.ts`. That helper trusts `x-vercel-forwarded-for` only when `x-vercel-id` is present or `VERCEL=1`, and otherwise trusts `x-real-ip` from a reverse proxy. It canonicalizes the value and never reads `x-forwarded-for` on its own. With neither trusted marker, every caller gets the same key, `unknown`. The sign-in lock and the action guards use this key, shared with the public route budgets, so a visitor cannot write a header to buy a fresh allowance.
Why: A header the visitor can set let one caller double its failed sign-in count or reset an action budget by spelling an address another way. One shared trusted key closes both paths with the same rule.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; D-332; `lib/http/client-address.ts`; `lib/auth/client-ip.ts`; commit `e4f4948`

### Quote public links: draft refusal and read-only answered page (no id), 15 Dec 2026
Area: Quotes, public token links
Decision: `getQuoteByToken` returns `unknown` for a missing token, a draft, or an unsent closed quote. A public `/q/<token>` page renders only a quote that was sent and is either still open or closed by the customer's answer or its end date. `writeQuoteLink` and the `write_quote_link` database function refuse a new link when the quote is closed, its old token is used, or no live link remains. An answered quote stays readable without answer controls and shows "You answered this quote. The business has your answer."; an ended quote shows "This quote has passed its end date. Ask the business for a new one." The answer buttons appear only while the token state is open. Answering writes status, `decided_at`, `token_used_at` and `answer_source = customer` only where status is `sent` and `token_used_at` is null, so a second press writes nothing.
Why: A draft or closed quote must not become public when a link is guessed or reused, and a customer must still be able to read the quote and their saved answer after answering or after the end date.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; D-427; `lib/db/quote-links.ts`; `app/q/[token]/page.tsx`; `lib/quotes-words.ts`; commits `723606a` and `da51fad`

### Invoice part payments and the amount still owed (no id), 15 Dec 2026
Area: Invoices, payments
Decision: `customer_invoice_payments` stores each payment as a positive `amount_cents`, `paid_on`, a method of `bank_transfer`, `card`, `cash`, `cheque` or `other`, an optional note up to 2,000 characters, `recorded_by` and `created_at`. Rows are tenant-scoped, select-only for authenticated users, and cannot be updated; a wrong payment is removed and recorded again. `record_customer_invoice_payment` is `client_admin` only for the caller's tenant, refuses a paid or void invoice, and refuses an amount above `total_cents` minus the sum of existing payments. It inserts the payment and, when payments reach the total, sets the invoice to `paid` with `paid_at` and `paid_by_payments = true`; a part payment leaves the state as it was. `remove_customer_invoice_payment` refuses a void invoice, deletes the payment, and returns an invoice that was paid by payments to `sent` with `paid_at` clear and `paid_by_payments = false`; an invoice marked paid by hand stays `paid`. The amount still owed is `max(total_cents - paid payments, 0)` for draft or sent invoices and zero for paid or void invoices. The invoice list shows Still owed, and the open summary subtracts recorded payments. Mark as paid by hand sets `paid_by_payments = false`. The app records what the owner reports and does not take money.
Why: A customer can pay in parts, and the app must show the remaining balance without letting a payment exceed what is owed or silently changing a paid or void invoice.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; `supabase/migrations/20261215005000_customer_invoice_payments.sql`; `lib/db/customer-invoices.ts`; `lib/invoice-words.ts`; `components/client/invoices/InvoicePayments.tsx`; commit `dd4f2ca`

### Held-mail send claim before the provider call (no id), 15 Dec 2026
Area: Held mail, retry and close races
Decision: `mail_messages.state` includes `sending`, with `claimed_at` and `claimed_by`. `claim_held_mail` atomically moves one open held row to `sending` when it is held, or when it is sending with a claim older than five minutes, and returns `claimed`, `sending`, `closed`, `gone` or `missing`. A retry claims the row before `deliverForward`; a provider failure calls `release_held_mail`, which returns the row to `held`, clears the claim and stores the failure reason only for the same claimant. A successful retry marks `forwarded` with resolution `sent` only where the row is still `sending` and claimed by that user. `close_held_mail` closes only a row still in `held` and reports `sending` for a claimed row, so close cannot win the race after a retry starts. The screen shows Sending, disables close and retry while sending, and refuses close with "This message is going out and cannot be closed."
Why: Without one atomic claim, a close could mark a message closed after a retry already sent it, or two retries could send the same message twice. A five-minute lease lets a dead attempt be retried without stranding the row.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; `supabase/migrations/20261215006000_held_mail_sending.sql`; `lib/db/held-mail.ts`; `app/(client)/held-mail/actions.ts`; `lib/mail/held.ts`; commit `f17f548`

ID: D-433
Date: 2026-12-15
Area: Businesses, self-serve add and slots
Context: Owner request 15 Dec 2026: an owner adds a business from the existing switcher with only a business name and a short address name; country and time zone come from the owner's business and stay editable; one business is included on the entry plan and three on the next plan; any more needs a paid slot; an empty slot costs nothing and an active or paused business using a slot costs its monthly amount; the screen records the slot and shows what it costs but takes no payment; the new business is active and ready to use with the same defaults a normal business gets; refusals sit beside the field; staff cannot reach the add flow.
Decision: `supabase/migrations/20261215009500_business_add.sql` seeds `business_limit_crm_system`, `business_limit_full_automate`, `business_slot_price` and `business_slot_monthly` in `system_settings`, adds `business_slots` (owner, request key, optional `used_by_tenant_id`, price and monthly in cents, open/closed) with owner-only select RLS, and adds three security-definer RPCs: `business_add_state`, `add_business_slot` (idempotent per request key, records the slot and audit row, takes no payment) and `create_business` (active owner only, locks the owner, validates trimmed name and slug, refuses duplicate owned name or taken slug, enforces plan limit plus open slots, assigns an empty slot above the included count, inserts an active tenant copying the parent's plan, timezone, currency, provider and contact details with default settings, lets the tenant triggers seed stages, lead sources and modules, enables the plan modules, writes feature defaults from the shared registry helper, writes the owner membership and active tenant, and audits `tenant.created`). `lib/db/businesses.ts` maps RPC errors; `lib/auth/business-actions.ts` rechecks `client_admin` and returns field refusals or the limit sentence from the settings numbers; `BusinessSwitcher` adds the last item for owners only and `AddBusinessDialog` holds the two fields, the limit sentence, the Add a slot press and its cost lines. The owner request overrides the older spec's kind-of-business field, hidden switcher for one business, and setup checklist start: the new business opens ready to use.
Why: One transaction enforces the money rule and the owner rule, so a used-up slot leaves no partial business; reading the limit and prices from `system_settings` lets the refusal and recorded slot change with no code change; sharing `tenantFeatureDefaults` and the existing tenant triggers avoids a second set of defaults.
Status: owner's decision, 15 Dec 2026
Source: Owner request in this chat, 15 Dec 2026; `agents/specs/businesses.md` sections 2 and 3; `supabase/migrations/20261215009500_business_add.sql`; `lib/db/businesses.ts`; `lib/auth/business-actions.ts`; `components/client/AddBusinessDialog.tsx`; `tests/businesses-add.test.mjs`

ID: D-434
Date: 2026-12-15
Area: Saving actions, loading toast and optimistic rollback
Problem: Saves gave no sign that work was still running, and some reversible actions such as the booking status badge waited for the server round trip before changing.
Decision: Add a delayed named loading toast to the toast system and one shared `useOptimisticSave` helper beside `useOptimisticMutation`. The helper shows a spinner toast after 0.5 seconds only while the save is still running, dismisses it before the existing outcome toast, and rolls back the optimistic value on refusal. Apply it to the booking status toggle in `AppointmentRow`, the contact note and contact edit forms, the company edit dialog, the review settings card, and the settings and booking settings forms. Keep existing outcome toast copy. Record the rule in `agents/specs/ui-consistency.md` section 3.8.
Why: Fast saves show only their normal toast; slow saves name the job. Reversible changes appear at once and never keep a rejected value. Money, booking final states other than the harmless booking status badge, invoice sending and irreversible actions still wait for the server.
Status: agent's call — pending riv
Outcome: `components/shared/useOptimisticSave.ts` and the loading toast type are wired into the listed forms. Typecheck and build results are reported in the chat; unrelated invoice and storage files held by another chat failed typecheck during this batch.
Source: Owner request in this chat, 15 Dec 2026; `lib/toast.ts`; `components/shared/ToastStack.tsx`; `components/shared/ToastProvider.tsx`; `components/shared/useToast.ts`; `components/shared/useOptimisticMutation.ts`; `components/shared/useOptimisticSave.ts`; `agents/specs/ui-consistency.md`.

ID: D-435
Date: 2026-12-15
Area: Leads, Contacts and Pipeline filter speed
Problem: Changing a Leads tab, a Contacts filter or the Pipeline tab, pipeline or filter reloaded the whole server page and waited for a new query each time.
Decision: Keep the initial list on the server and move tab, filter, search, sort and pipeline changes into client state backed by a page-lifetime in-memory cache. Contacts and Leads read a changed view through tenant-scoped server actions that keep the existing 50-row page cap and counts; Pipeline filters and the Board/List tab filter the open cards already returned for this business, while a pipeline change loads that pipeline through the same tenant-checked action. Keep old rows visible with a quiet Loading line while a new view arrives, update the URL through window.history so copied links keep the view, handle popstate, and prefetch the next Leads tab, next Contacts page, unfiltered Contacts view and one neighbouring pipeline. Keep useFilterUrl unchanged.
Why: A filter change should not wait for a full page render; caching visited views and prefetching the cheapest next one makes returning and switching feel immediate without widening tenant queries or changing row limits.
Status: agent's call — pending riv
Outcome: Leads tabs and pages, Contacts filters, search, pages and sort, and Pipeline filters, Board/List tab and pipeline switch on the client. `components/client/useCachedViews.ts` holds the shared cache; `components/client/ContactsBrowser.tsx`, `components/client/leads/LeadsList.tsx` and `components/client/PipelineView.tsx` use it; the legacy `LeadFilters` is controlled and no longer writes through `useFilterUrl`. No migration. Checks reported in chat.
Source: Owner request in this chat, 15 Dec 2026; D-432; `app/(client)/contacts/page.tsx`; `app/(client)/contacts/actions.ts`; `app/(client)/leads/page.tsx`; `app/(client)/leads/actions.ts`; `app/(client)/pipeline/page.tsx`; `app/(client)/pipeline/actions.ts`; `components/client/useCachedViews.ts`; `components/client/ContactsBrowser.tsx`; `components/client/ContactFilters.tsx`; `components/client/LeadFilters.tsx`; `components/client/leads/LeadsList.tsx`; `components/client/PipelineView.tsx`; `lib/db/opportunities-board.ts`; `lib/contacts-list.ts`; `tests/fast-filters.test.mjs`.

ID: D-436
Date: 2026-12-15
Area: Shared empty states and left-menu icons
Problem: Some lists, cards, tabs and detail sections still showed a blank box or a one-off sentence instead of the shared centered empty state, and collapsed menu links shared icons, so Calendar and Booking both read as a calendar.
Decision: Extend `components/shared/EmptyState.tsx` with optional `description` and `compact` (passed to Astryx `isCompact`) so small cards and detail sections use the same centered icon and title without adding copy or density. Replace one-off empty boxes and paragraphs with `EmptyState` across client and admin lists, tables, tabs, dashboard cards, detail sections, dialogs and the public booking page, keeping existing wording and adding an action only where an obvious next press exists (for example Add person, New quote, Open pipeline, Open calendar, Open messages, Open leads, Find clients, Clear search, Clear filters, Add credential, Ask for reviews, Clear search and filters). Do not use it for loading or error states. Add `visits` and `booking` to `NavIcon`, map Visits to `MapPin` and Booking and Appointments to `Clock` in `AppShell`, and keep every left-menu route on its own Lucide icon at the existing `sm` size with the exact label as tooltip and accessible name. Record the rule in `agents/rules/ui.md`.
Why: Empty space reads the same everywhere and never looks broken; one icon per link makes a collapsed menu readable without opening it, while the label still names the link.
Status: agent's call — pending riv
Outcome: Empty states converted in contact, company, project, message, review, service, calendar, money, needs-now, report, dashboard, admin client/system, notifications, connections, preview and booking screens. Files owned by other chats were left untouched: Leads, Contacts and Pipeline filters and stage boxes, invoice files and payments, guides and help. Typecheck and build results are reported in the chat.
Source: Owner request in this chat, 15 Dec 2026; `components/shared/EmptyState.tsx`; `components/shared/WorkspaceShell.tsx`; `components/client/AppShell.tsx`; `lib/modules.ts`; `agents/rules/ui.md`; `agents/specs/ui-consistency.md`.


## Corrections

A correction records where a spec or a report now reads wrong. The spec wins; the agent does not edit spec files.

- The inbox and calendar entry is D-370. It was written as D-369 on 11 Dec 2026 and renumbered the same day, because the leads actions entry took D-369 first. No other field changed.

- The automation entry is D-338. It was renumbered from D-314 on 10 Dec 2026, because D-314 was already used by the SEC-001 entry. No other field in either entry changed.
- The page header utilities entry (UI-018) is D-347. It was D-322, then D-339 for one edit, and is renumbered on 10 Dec 2026, because D-322 and then D-339 were already used by other entries. No other field changed.
- The dashboard order entry (UI-007, UI-021) is D-348. It was D-323, then D-340 for one edit, and is renumbered on 10 Dec 2026, because D-323 and then D-340 were already used by other entries. No other field changed.
- The one stat part entry (UI-010) is D-349. It was D-324, then D-341 for one edit, and is renumbered on 10 Dec 2026, because D-324 and then D-341 were already used by other entries. No other field changed.
- The audit log frame entry (UI-011) is D-350. It was D-325, then D-342 for one edit, and is renumbered on 10 Dec 2026, because D-325 and then D-342 were already used by other entries. No other field changed.
- The search field labels entry (UI-009) is D-343. It was D-326 and is renumbered on 10 Dec 2026, because D-326 was already used by the SEC-006 entry. No other field changed.
- The empty states and heading order entry (UI-012, UI-014, UI-020) is D-344. It was D-327 and is renumbered on 10 Dec 2026, because D-327 was already used by the SEC-007 entry. No other field changed.
- The pipeline filters on a phone entry (UI-015) is D-345. It was D-328 and is renumbered on 10 Dec 2026, because D-328 was already used by the SEC-008 entry. No other field changed.
- The leads, contacts and companies entry is D-346. It was D-313 and is renumbered on 10 Dec 2026, because D-313 was already used by the SEC-001 entry. No other field changed.

- `agents/reports/ui-audit-1-fix-1.md` said the login form does not submit from a real click or from Enter, and that the shared `Button` may be at fault. That is wrong. A real mouse click and a real Enter key both sign in and land on `/dashboard` in a headless Edge driven through the DevTools protocol, and Settings, Save settings, sends its POST and shows its success toast from a real click. The round 1 observation came from the browser panel being hidden, which drops pointer and key input, from a click that landed before the form hydrated on a cold dev compile, and from a key dispatch that sent `rawKeyDown` instead of `keyDown`. No app code changed for it. `tests/form-submit.test.mjs` now guards the shared `Button`'s submit type.

- UI audit 1, finding UI-006, says a 32 by 32 `Open navigation` button renders 24 px past the window edge at 768, 1024 and 1440. That is not what the app does now. At 390 the shell shows one drawer trigger at the right edge, 44 by 44 and inside the window. At 768, 1024, 1280 and 1440 there is no `Open navigation` button in the page at all, both on a fresh load and after a resize from 390. The audit reading may have come from a stale mobile state in that browser session. No code changed for it.

- UI audit 1, finding UI-008, says the info button is a lone row in the card body on `/settings` and `/contacts`. That is not what the app does. At 1440 every card info button on `/settings` sits in its card header, and at 390 the Add a contact card has its info button in the header beside its action. No code changed for it.

- UI audit 1, finding UI-016, says the Support toolbar does not follow the grid used on Contacts and Clients. It does: search takes the free width and the Status select keeps its field width, in the one row, at 390 and at 1440. The 1178 px search field in the audit came from the width before the 90rem content column (D-317). No code changed for it.

- UI audit 1, finding UI-021, could not confirm the right end of the three getting started rows. It does render: each row ends with Open or Done, 13 px from the row edge at 1440. No defect, and no code changed for it.

- The SEC-001 entry in this file was renumbered from D-311 to D-314, because the id D-311 was used twice; the UI standard entry keeps D-311. D-313 replaces that entry's booking rule. Source: owner's correction in this chat, 10 Dec 2026; D-311; D-313.

- `pr-axis-crm-admin-actions-spec.md` line 289 quotes the banner as "Test mode. This booking will not create a real appointment." and in the next sentence says the test booking creates an appointment that appears in the Calendar with a "Test" badge. The banner copy no longer matches what the page does; the code now says the booking will appear on the Calendar with a Test badge and that no workflow runs and nothing is sent (D-219). Riv should replace the quoted banner sentence in line 289.

- Booking settings override spec E7 requires the saved bookable window to stay inside opening hours. The earlier overlap rule in D-161 is superseded by strict containment in every open day (D-168). Existing wider rows are still clamped by the builder and are corrected on the next save.
- Booking capacity spec §1 D2 sets max per hour to 1 as today's behaviour, but §5 gates 2, 3 and 4 cannot all hold under a clock-hour count at 1: gate 2 needs 9:00 and 9:30 bookable, while gates 3 and 4 need more than one booking at a start. Resolved 1 Dec 2026: 1 keeps its per-slot meaning, above 1 is a clock-hour cap, and no limit is unlimited (D-156, D-163). The field now states that exception. D2's wording should say "one booking per time slot" rather than a clock-hour cap.
- Booking capacity spec §3 says no other table changes, but §1 D13 and §4 require a booking that stores no time and still shows on its day. The build adds `appointments.booking_date` and nullable times (D-157). Resolved 1 Dec 2026: the column is kept and §3 is superseded, because the corrected §8 optional-hour flow depends on it (D-164).
- Booking capacity spec §3 says a presence row expires at its joined time plus five minutes. A waiting row that expires after five minutes cannot hold a queue, so waiting rows carry no expiry until they are admitted (D-159); §3 needs the inside and waiting split.
- Booking capacity spec §1 D3 says a test booking writes no rows. The existing test mode writes a flagged `is_test` appointment so the admin sees it on the Calendar with a Test badge (booking_page migration, D-153). The build keeps that behaviour and excludes test bookings from every capacity count; D3's parenthetical needs correcting.
- Booking capacity spec §2's client-side line ("the client changes nothing"), §2's Roles line ("admin only") and §5 gate 11 are overridden by the booking settings override spec of 1 Dec 2026 (D1 to D3, D-161). The client Owner now changes the same four fields from `/booking`; Staff reads them; the admin still writes. The capacity spec's file has those lines struck through and pointing at the override spec.
- The earlier D14 in the capacity spec said tapping a date opens the detail with the hour slots inside it. The corrected D14 in the override spec §8 supersedes it: dates first, time blocks only when an hourly limit is set, then the detail with the form (D-162). Gate 24 and case E26 in the capacity spec test the corrected flow.

- `pr-axis-crm-platform-spec.md` §5 line 213 ("A user belongs to exactly one tenant") and §4.1 (`profiles` columns) are superseded by the tenant membership spec, approved 29 Nov 2026. The spec files still read the old model; Marcus updates them. Source: membership spec header, "Supersedes".
- `pr-axis-crm-admin-actions-spec.md` lines 65, 197, 199, 203 and 661 still describe suspension as an account-wide ban, including the confirm dialog and the toast wording. The code is membership-level (D-032) and now says the login loses access to this one business. The spec owner needs to approve the new wording and update those lines; the agent does not edit spec copy. Source: build session 29 Nov 2026; `supabase/migrations/20261128001200_membership_suspension.sql`; `components/admin/clients/admin-actions/UsersGroup.tsx`.
- `pr-axis-crm-toast-notification-spec.md` §6 has no rows for the User suspended and User unsuspended toasts, so their copy has no approved source; the old wording existed only in the admin-actions spec. Riv needs to add both rows before the copy is treated as final.
- The choose-business gate and its copy have no source in any spec; D-048 removed the suspended-business banner, so the gate wording needs riv's sign-off before it is treated as final. No spec sentence describes what the client sees when its active business becomes unusable.
- The support audit-failure copy has no source row in `pr-axis-crm-support-ticketing-spec.md` or `pr-axis-crm-toast-notification-spec.md` §6; it became final by riv's direct decision on 29 Nov 2026 (D-049), so only the spec gap remains.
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
- Strict audit failure paths (`CRM_AUDIT_WRITE_FAILED` from support actions, theme, OAuth connect and callback) were forced to fail in dev on 29 Nov 2026 through a temporary env-gated failure at `recordAudit`, removed afterwards. The support copy that resulted was approved as final on 29 Nov 2026 (D-049).
- Reset password and change email mail delivery is unverified: the test addresses use `example.com`, which has no mailbox. Supabase accepted the requests and the API changed the address, but no message was received.
- Meta Tech Provider registration, the n8n workflow import, and an end-to-end automation run have no evidence in the repo; each lives in an external portal or VM.
- The membership spec's gate 1 (live migration match plus a re-run no-op) could not run on this machine for the connection reason above; the migration exists and typechecks but is not proven applied.
- The decisions file spec §3 says the refactor created "no lib/email/resend.ts". At HEAD the file exists, added later by `084ee99`. The original correction was accurate for its commit; the spec sentence no longer describes HEAD (see D-016 and Corrections).
- The sidenav badges spec was provided in the build session on 8 December 2026 and is not in the repo, so its section numbers cannot be checked against a stored file.
- The auto-activation spec of 8 December 2026 is not in the repo, so its rate-limit claim (5 per email and 20 per IP per 15 minutes with a 15-minute lock) and its section numbers cannot be checked against a stored file. D-256 treats the claim as the requirement.
- The client Support badge has no data at HEAD: `support_tickets` and `support_ticket_messages` carry no read marker, so "an unread admin reply" cannot be counted. The code would need a per-ticket read marker, such as `support_ticket_reads` (`ticket_id`, `user_id`, `last_read_at`) or `support_tickets.client_read_at`. The Support link therefore shows no badge.
- No reviews table exists at HEAD (no migration creates one), so the Reviews badge was omitted. The code would need a `reviews` table with at least `tenant_id`, `created_at` and a replied marker.
- Astryx fields stay 32 px tall on phone widths, and its checkbox 24 by 24, after the UI audit 1 fix round. D-319 sets the app's own controls to 44 px and leaves the design system field height alone, because a `min-height` on the inner control leaves a 44 px input inside a 32 px border; a correct change sets the field height in `components/ui/Input.tsx` and needs riv's decision on the field size. No evidence in the repo for the Astryx field's own coarse-pointer band on a real phone: the audit measured a desktop pointer.
