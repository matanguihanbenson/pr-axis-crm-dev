# Tenant membership spec: one login, several businesses, with a business switcher

**Status:** APPROVED by riv 29 Nov 2026. The open decisions in section 9 were delegated to Marcus and are decided as recorded there.
**Repo:** the pr-axis CRM platform repo (`pr-axis-crm-dev`). This is the membership model (Freebuff's option 1), decided by riv 29 Nov 2026. It changes the auth model: the table that decides who belongs to which tenant, the security rules that keep one client's data away from another's, how a session knows which business is active, and the client app gets a business switcher. It is the biggest change in this spec set, and the QA gates in section 8 are the proof it is safe. Nothing in this spec is built until riv approves it.
**Supersedes:** platform spec §5 ("A user belongs to exactly one tenant") and §4.1 (`profiles` columns). The agent does not edit the spec files; it reports the exact lines that now read wrong, and Marcus updates the specs.

## 0. Rules

1. Repo: the pr-axis CRM platform repo. This spec adds one table, one migration, one client-app switcher, and changes the approval flow, the owner lookup, and the RLS tenant resolution. It does not change any module, any workflow, or any business table's columns.
2. Read the platform spec (§4.1 data model, §5 auth and roles, §9.1 themes) and the admin actions spec before building. The current model is the baseline: `profiles` has one row per user with a single `tenant_id`, and every business table's RLS policy resolves the tenant with `(select tenant_id from profiles where id = auth.uid())`.
3. Phase 0 verifies before anything is built (section 2). If Phase 0 finds a fact that contradicts this spec, the agent stops and reports it instead of building on a guess.
4. Cross-tenant isolation is the whole point. A user must never read another tenant's data through RLS, the API, the dashboard, or a notification. Section 8's isolation gates are not optional.
5. A file existing is not proof. A gate passing is. Section 8 lists the gates; every gate must pass in dev before the agent reports done.

## 1. The problem

A client with two businesses cannot be approved on the second one. Approving the second tenant calls `inviteUserByEmail` for an email that already has an Auth user, and Supabase refuses with "(A user with this email address has already been registered)", so the whole approval fails and nothing changes. Verified in `lib/auth/login-invite.ts` (one call, `inviteUserByEmail`, no handling for an existing user) and in the platform spec §5, which states the current model: "A user belongs to exactly one tenant (except `praxis_admin`, who belongs to none). There are no shared logins."

The model itself is the problem, not the invite call. `profiles` is one row per auth user (primary key is the user id, single `tenant_id`), and RLS resolves the tenant from that one row. Linking an existing inbox to a second tenant needs a membership model. This spec builds it.

## 2. Phase 0: verify before building

Before writing any migration or code, the agent verifies and reports each item. If any item contradicts this spec, it stops and reports instead of building.

1. Read the `profiles` table definition in the dev Supabase project and confirm the columns in platform spec §4.1 (`id`, `tenant_id`, `email`, `full_name`, `role`, `theme`, `mode`, `created_at`, `updated_at`). Report any column that differs.
2. Read the `handle_new_user` trigger (or whatever creates the `profiles` row when an Auth user is created) in the dev Supabase project and report exactly what it does: what `tenant_id` and `role` it writes, and where it reads them from (user metadata or a default). This decides how the membership row is created for a newly invited user (section 5).
3. Locate every RLS policy that resolves the tenant from `profiles` (the migration files under `supabase/migrations/`, starting with the ones that contain `CREATE POLICY`) and list each file, table and policy. Report the full list.
4. Locate every read of `profiles.tenant_id` in the repo (server actions, layouts, middleware, the client app's tenant resolution, `openTenantAccount`) and list each file and line. Report the full list.
5. Locate the client app's sidebar component and the staff-invite path (the client_admin inviting staff from Settings, Team), and report both files.
6. Confirm there is no `tenant_members` table anywhere in the repo or the dev project (a repo search returned zero hits on 29 Nov 2026).

## 3. The model

**New table `tenant_members`:**

```sql
CREATE TABLE IF NOT EXISTS tenant_members (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('client_admin', 'client_user')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);
```

One row per user per tenant. A user can have several rows (several businesses). A tenant can have several rows (one owner plus staff). A tenant has exactly one `client_admin` membership; the approval guard in section 5 enforces that.

**`profiles` changes:**

- `tenant_id` stays, as the primary (home) tenant. Existing reads of it keep working for the primary-tenant cases.
- Add `active_tenant_id uuid null REFERENCES tenants (id)`. It is the business the user is currently working in. It defaults to `tenant_id` for every existing user in the migration, and is null for `praxis_admin` users. The client app reads the active tenant from it, never from a cookie or a URL parameter alone.
- A trigger on `profiles` rejects an `active_tenant_id` that has no matching `tenant_members` row for that user. The switcher (section 6) is the only writer, and it checks membership first; the trigger is the backstop.

**RLS changes:**

- Every business-table policy that reads `(select tenant_id from profiles where id = auth.uid())` now reads `(select active_tenant_id from profiles where id = auth.uid())`. The policy list from Phase 0 item 3 is the exact list; every policy on it changes, none is skipped, and no policy is widened in any other way.
- The admin (`praxis_admin`) policies do not change. A `praxis_admin` has no active tenant and no memberships; the admin face keeps its existing, narrower policies.
- A user with no active tenant (never happens for a client user after the migration, since `active_tenant_id` defaults to `tenant_id`) reads nothing from the business tables.

**What a membership means:** one login, every business that login belongs to. The role is per membership: the same person can be `client_admin` of one business and `client_user` of another. There are still no shared logins: each person has their own account, and the account's email is the identity.

## 4. The migration

One migration file, run in a single transaction, idempotent (running it twice is safe). It does, in order:

1. Create `tenant_members` (section 3).
2. Backfill it from `profiles`: one row per profiles row with a non-null `tenant_id`, with that row's `role` and `id` as `user_id`. A `praxis_admin` row (null `tenant_id`) creates no membership.
3. Add `profiles.active_tenant_id` and set it to `tenant_id` for every row.
4. Add the trigger that rejects an `active_tenant_id` with no matching membership.
5. Enable RLS on `tenant_members` (a user sees only their own membership rows; the admin sees all membership rows for provisioning, the same rule as `profiles`).

Rollback: the migration runs in one transaction, so a failure leaves the database exactly as it was. The migration never deletes a `profiles` row and never changes a `tenant_id`.

## 5. The approval flow and the owner lookup

**`approveTenant` and `sendLoginInvite` — new behaviour:**

1. Look up whether an Auth user already exists for the owner's email (Supabase Admin API user lookup by email; the agent reports the exact call it used).
2. If no user exists, invite exactly as today (`inviteUserByEmail`), and the profiles row and the membership row are created by the same path that creates them today (Phase 0 item 2 decides which path that is; the build makes the membership creation follow it, so a new user ends with one profiles row and one membership row).
3. If a user already exists, do NOT call `inviteUserByEmail`. Instead: check the tenant has no `client_admin` membership yet (a tenant has exactly one owner; if a different user already owns this tenant, fail with a clear error naming that the tenant already has an owner, and change nothing); insert the `tenant_members` row (`user_id` the existing user, `tenant_id` this tenant, `role` `client_admin`); do not change the user's `active_tenant_id` (they may be working in their first business); send the notice mail in section 7 instead of an invite. Then continue the approval exactly as today (enable modules, flip status to `active`, write the audit row).
4. The approval still fails cleanly, changing nothing, if any step fails.

**`openTenantAccount` — new behaviour:** the owner lookup moves from `profiles` (`tenant_id` + `role = 'client_admin'`) to `tenant_members` (`tenant_id` + `role = 'client_admin'`, joined to `profiles` for the email). Everything else in that function stays: the reason, the audit row, the magic link. A tenant with an owner opens; a tenant without one still shows "This client has no owner account yet. Create one before opening their app."

**Staff invites (Settings, Team) — unchanged in shape, membership-aware in effect:** inviting a staff member creates a `tenant_members` row with role `client_user` for that tenant, the same way the owner membership is created. The agent locates the staff-invite path (Phase 0 item 5) and reports what it changed there.

## 6. The business switcher (client app)

- In the client app sidebar, beside the business name, a switcher lists the user's tenants by business name, showing the active one. The agent reports the exact sidebar component file it changed.
- Switching calls a server action that verifies the target tenant is in the user's memberships, then updates `profiles.active_tenant_id` and reloads the app's data for that tenant. Switching to a tenant the user is not a member of fails server-side, not just by hiding it in the UI.
- The theme and mode follow the tenant: switching businesses switches to that tenant's `tenants.theme` and `tenants.mode` (platform spec §9.1), immediately, with no reload beyond the data reload.
- A user with one membership sees one business in the switcher and nothing changes for them. The switcher never shows a business the user is not a member of.
- The dashboard, contacts, pipeline, messages, calendar and every other client screen show only the active tenant's data, because RLS resolves from `active_tenant_id` (section 3).

## 7. The notice mail for a second business (APPROVED by riv 29 Nov 2026, decided by Marcus on riv's delegation)

When approval links an existing user to a new tenant, there is no invite to send (they can already sign in), so the platform sends a notice naming the business, through the platform Resend key, the same channel as other platform mail. Approved copy:

- **Subject:** `Your [Business Name] CRM is ready`
- **Body:**
  > Hi [Owner Name],
  >
  > Your [Business Name] CRM is ready. You already have a pr-axis login, so sign in with the same email and password here: [client app URL]
  >
  > Your new business is waiting in the business switcher in the sidebar.
  >
  > pr-axis dev

The client app URL is the dev app URL in dev and the prod app URL in prod; the agent reads it from the same place the invite link's redirect comes from and reports it. The Supabase invite mail itself does not name the business unless its template is customised; this notice is the mail that names it.

## 8. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants and test users, never on prod. The isolation gates (4, 5, 6) are the point of this spec; if any of them fails, the build is not done.

1. The migration runs clean twice (idempotent), in one transaction, with no data loss: every pre-existing profiles row with a tenant still has exactly one matching `tenant_members` row, and every `active_tenant_id` equals the old `tenant_id`.
2. Approving a test tenant for an email that already owns another tenant: no duplicate Auth user is created, no duplicate profiles row is created, one `tenant_members` row is inserted with role `client_admin`, the tenant flips to `active`, the notice mail from section 7 is sent, and `openTenantAccount` works for the second tenant.
3. Approving a test tenant for a brand-new email works exactly as before: invite sent, one profiles row, one membership row, tenant flips to `active`.
4. Isolation, one tenant: a test user who is a member of tenant A only cannot read tenant B's contacts, messages, appointments, pipeline stages, forms or form submissions, proven by direct Supabase queries as that user (each returns nothing for tenant B).
5. Isolation, two tenants: a test user who is a member of both tenants reads tenant A's data only while the active tenant is A, and tenant B's data only while the active tenant is B, proven by switching and querying as that user after each switch.
6. The switcher lists only the user's own tenants. Calling the switch action with a tenant the user is not a member of fails and changes nothing (proven by calling it directly, not just by hiding the entry in the UI). Switching changes the data shown and the theme to the new tenant's theme.
7. A tenant cannot gain a second owner: approving a tenant that already has a `client_admin` membership, for a different user, fails with a clear error and changes nothing.
8. `praxis_admin` is unaffected: an admin user has no memberships and no active tenant, and the admin face (provisioning, health, audit log) works exactly as before.
9. Staff invite: a client_admin inviting a staff member creates a `client_user` membership for that tenant only, and the staff member sees only that tenant.
10. The dashboard shows only the active tenant's data after a switch (no stale rows from the previous business).
11. No secret in the repo: grep for the Resend key value, the write-back key value, and any credential returns nothing.
12. Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 9. Open decisions — DECIDED 29 Nov 2026 (riv delegated all three to Marcus; decided as best for the system)

1. **The notice mail in section 7 — APPROVED with one improvement.** The copy is approved as written, with one line strengthened: the body now reads "sign in with the same email and password here", so the client is never left wondering whether a new password is coming. The mail answers the two questions the client will have: how do I sign in, and where is the new business.
2. **The switcher placement — KEPT as specified.** Sidebar, beside the business name. It is the standard pattern (one login, several businesses, switch at the top of the sidebar), the most discoverable place, and it keeps the switcher next to the name of the business currently shown.
3. **Mixed roles — KEPT as specified (role per membership).** One person can be `client_admin` of one business and `client_user` of another, because the role lives on the membership. A role per person instead would force the same role everywhere, which breaks the real case of someone who owns one business and works as staff in another, and it would grant more than the staff role allows in the second business. Per-membership roles are also the safer rule: staff access in one tenant grants nothing in another.

## 10. Build report

When the build is done, the agent writes a build report stating: every file and migration created or changed, including the Phase 0 lists (policies, `profiles.tenant_id` reads, sidebar component, staff-invite path); the result of every QA gate in section 8, with any gate not run listed with its reason; the decisions in section 9 that riv answered, and the ones still open; the exact Admin API call used for the existing-user lookup (section 5); the exact spec lines that now read wrong (platform spec §5 and §4.1, and any admin-actions lines about one tenant per user); and confirmation that `AGENTS.md` and `rules.md` were read before each phase. The report is the proof the spec is done. A file existing is not proof. A gate passing is.
