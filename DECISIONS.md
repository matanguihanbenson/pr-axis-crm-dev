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
Outcome: Files added: `lib/auth/login-attempts.ts`, `supabase/migrations/20261130000000_login_attempts.sql`, `tests/login-rate-limit.test.mjs`. Files changed: `lib/auth/actions.ts`, `lib/errors/codes.ts`, `package.json`, `README.md`. The migration applied to dev and ran a second time with only "already exists, skipping" notices; RLS is on, there are zero policies, and `service_role` has only SELECT, INSERT and DELETE. `npm run test:login-rate-limit` passed all six test cases covering gates 1 through 8, including the exact lockout copy, the admin health read, the cleared-count restart, the independent IP threshold and the unchanged `/dashboard` redirect. Gate 1 used a test double that counts `signInWithPassword` calls; successful sign-ins and the admin read used real Supabase sessions. The fail-open path was code-reviewed, not forced in dev. Probe rows, users, attempts and health events were removed; `login_attempts` has 0 rows and no `CRM_LOGIN_LOCKED_OUT` events remain.
Copy flags: The lockout sentence is the spec's exact copy, not a new string. The audit file `pr-axis-crm-audit-2026-11-30-round3.md` is not present in this worktree, so its §9 build-report counts could not be updated; this outcome carries the counts instead. `DECISIONS.md` now has 99 entries (D-001 through D-099).
Source: Direct fix spec, 30 Nov 2026; HEAD `4a50db1`; `lib/auth/actions.ts`, `lib/auth/login-attempts.ts`, `supabase/migrations/20261130000000_login_attempts.sql`, `lib/errors/codes.ts`, `tests/login-rate-limit.test.mjs`

---

## Corrections

A correction records where a spec or a report now reads wrong. The spec wins; the agent does not edit spec files.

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
