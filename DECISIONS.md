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

## Corrections

A correction records where a spec or a report now reads wrong. The spec wins; the agent does not edit spec files.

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
