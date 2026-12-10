# pr-axis CRM platform

One multi-tenant CRM codebase, sold per client as the "CRM System" service. Each client is a
tenant. Postgres Row Level Security enforces isolation on every query. The admin face at
`/admin` is pr-axis only and reads health metadata, never a client's contacts or messages.

The product promise: the client gives decisions and details, never labor. The platform and its
automations do the chasing.

Read `AGENTS.md` before changing anything. It is the project's rules file and the single source
of truth for conventions. The build spec supersedes it where the two disagree.

## Status

This repository is at the start of the build (spec section 16). What is in place:

| Phase | Scope | Status |
|---|---|---|
| 0 | Scaffold, Tailwind 4, TypeScript strict, directory structure, `AGENTS.md`, `.env.example` | Done |
| 1 | Schema, RLS policies, roles, login, session, tenant resolution, RLS test | Code and migration done, needs a Supabase project to run |
| 2 | Contacts list, detail, create, edit, soft-delete, restore, history, pipeline board, dashboard | Done |
| 3 | Module registry, tenant module state, navigation from enabled modules, admin toggles | Done |
| 4 | Automation modules, provider sends, n8n trigger/webhook API, provisioning script | Partly: write-back endpoint and provider adapters done, triggers pending |
| 5 | Booking page, reviews, reporting | Reviews and dashboard done, public booking page built in code and still needs a dev run |
| 6 | Payment link | Not started |
| 7 | Admin clients, health, modules, audit, system, provisioning | Clients list and detail built to the Clients page spec, other admin screens done, provisioning form built (its n8n and test-lead steps are manual) |
| 8 | Info popovers, error taxonomy, empty and loading states | In place on every screen built so far |
| Theme | Four families in light and dark, sidebar mode switcher, Settings Appearance, admin tenant detail fields | Done in code, migration `20261127000003_theme.sql` not run yet |
| 9 | Security hardening and the 20 QA gates | Not started, needs a live dev environment |

Nothing has been deployed. Nothing has been pushed. This agent does not push or deploy.

## Blockers and spec gaps found during the build

These are reported rather than invented around, per spec rule 3.

1. **Astryx is the component layer for the standard UI.** Astryx is published as
   `@astryxdesign/*` at 0.7.17. `Button`, `Card`, `Badge`, `Breadcrumbs`, `EmptyState`,
   `DataTable`, `ConfirmDialog` and the form controls in `components/ui/Input.tsx` render the
   confirmed Astryx components, so every screen that uses them is on Astryx. The app is not
   wrapped in a runtime Astryx `Theme`: `defineTheme` injects token CSS at hydration, which would
   flash the neutral palette on first paint. Instead `lib/themes.ts` writes the Astryx token names
   (`--color-background-body`, `--color-text-primary`, `--color-border`, and so on) onto the same
   server-rendered theme root as the pr-axis variables, so there is one source and no flash.
   Astryx's control fill (`--color-accent`) is mapped to the active theme's accent, so primary
   buttons, the focus ring, the selected nav row and active tabs all carry that family's color;
   `--color-on-accent` is the text color that clears it on the fill.
   `DataTable` renders Astryx `Table` in children mode and keeps its URL sort links, selection
   context, row navigation and the stacked mobile layout: the cells carry the `flex`/`table-cell`
   classes and Astryx's own cell and row styles set no `display`, so the two do not fight.
   `ConfirmDialog` renders Astryx `Dialog`, which is a native `<dialog>` opened with `showModal()`
   in place rather than portaled, so it inherits the tenant's tokens from the theme root. `Input`,
   `Textarea` and `Select` map to `TextInput`, `TextArea` and `Selector`; the wrappers keep the
   server-action form contract by holding the value while a field is uncontrolled and forwarding
   `name` as `htmlName`. Still custom: `InfoPopover` (Astryx has `Popover`, but no circled
   question-mark trigger, so moving it is its own pass), `StatusDot`, `CopyButton`, `PageHeader`,
   `ErrorBox`, and the theme switcher and picker, which are compositions or app-specific controls.
   No Astryx name or prop was invented.
2. **No Supabase credentials are available yet.** The app builds, but signing in and every
   screen that reads data require `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. Without them the screens show
   `CRM_CONFIG_MISSING` with the fix, never sample data.
3. **The sending number now has a column.** Section 4 gave `tenants.provider_account_id` but no
   number to send from, and section 15 rents one number per tenant. Migration
   `20261127000004_tenant_phone.sql` adds `tenants.phone_number`; the provisioning form collects
   it and the client overview shows it. The migration must be applied before the form can save a
   client. Outbound SMS is still not wired to a send, so the message composer has no send path.
4. **The tenant's email sending domain is missing from the schema.** Resend needs a verified
   from address per tenant. Section 3.1 says the client's own domain, but section 4 has no
   column for it. Email sends are blocked until that is decided.
5. **SMS opt-out state is missing from `contacts`.** Section 7 says a STOP reply stops SMS and
   is shown on the record, but section 4 has no column for it. No field was invented.
6. **The tenant notification number and the booking page URL shape** are partly defined. The
   booking page route exists in the structure but is not built yet.
7. **The provisioning form is built; two of its steps are not.** `/admin/clients/new` creates the
   tenant, its seeded pipeline stages, its module selection, its encrypted provider connections
   and its `tenant.created` audit entry, then shows a checklist of each step. The per-client n8n
   parent workflows (section 14.3) and the test lead through the instant reply are listed as
   manual steps: the workflow templates are not in this repository and no n8n management API key
   is configured, so the form reports them instead of marking them done.
8. **The Clients page needed `tenants.theme` and `tenants.mode`.** The Clients page spec reads
   both; the platform schema did not have them. Migration
   `20261127000002_clients_page.sql` adds them with the four theme families and light or dark,
   and replaces `update_tenant_settings` so the admin can edit any tenant and set both. It also
   creates `tenant_notes` (admin-only RLS) and the `tenant_credential_labels` function, which
   returns credential labels and never the encrypted value.
9. **The Clients list Phone column shows the contact phone, not the sending number.** Riv
   decided on 10 Dec 2026 to keep a phone column, because the phone matters in a CRM. The
   column must show `tenants.phone_number` (item 3). Below the `md` breakpoint the phone becomes
   a small line under the client name instead of a separate column. Open until the list is
   changed (task T-019).
10. **"Open tenant account" is removed by decision D-312.** The admin face never signs in as a
    client, never opens a read-only tenant view, and never reads a tenant's contacts, messages
    or bookings. It shows the tenant name, plan, status, usage counts, errors and health only.
    Support runs on a call with the client's consent. The control and the server action still
    exist in app code and are removed by task T-018.
11. **The public booking page is built**, at `app/booking/[slug]`. This blocker is closed. The
    theme feature can apply a tenant's theme and mode to the booking page, so the theme spec's
    booking gate can run (task T-017). The capacity rule and the module gate still need a dev
    run (task T-013).

## Versions actually installed

Pinned exactly in `package.json`, no ranges. Verified with `npm ls`.

| Piece | Version |
|---|---|
| Node.js | 26.13.1 local, `engines` requires >= 24.22.3 |
| Next.js | 16.4.6 (newest patch on the 16.4 line, spec minimum 16.4.5) |
| React / React DOM | 19.3.1 |
| TypeScript | 7.0.2 |
| Tailwind CSS | 4.3.5 |
| sharp | 0.35.5 |
| @supabase/supabase-js | 2.119.2 |
| @supabase/ssr | 0.12.7 |
| Zod | 4.6.7 |
| lucide-react | 1.82.0 |
| @astryxdesign/core | 0.7.17 |
| @astryxdesign/theme-neutral | 0.7.17 |
| @astryxdesign/cli | 0.7.17 |
| @stylexjs/stylex | 0.19.2 |
| react-markdown | 10.1.0 (guide bodies) |
| remark-gfm | 4.0.1 (guide bodies) |

Guide bodies render with `react-markdown` plus `remark-gfm`, to React elements, with
`skipHtml` and no `rehype-raw`, so raw HTML in a guide is dropped rather than parsed and
no `dangerouslySetInnerHTML` is used. The single renderer is
`components/shared/GuideMarkdown.tsx`; the Help centre detail page is its first consumer.

## Local setup

```bash
npm install
cp .env.example .env.local   # then fill in the dev Supabase project values
npm run dev                  # http://localhost:3000
```

Apply the migrations to the dev Supabase project, never to prod:

```bash
supabase link --project-ref <dev-project-ref>
supabase db push
```

The four files apply in filename order. If you use the Supabase SQL editor instead of the CLI,
run `20261127000000_initial_schema.sql` first, then `20261127000001_grants.sql`, then
`20261127000002_clients_page.sql`, then `20261127000003_theme.sql`. The second file grants the
table privileges the RLS policies assume; without it every signed-in query fails with
`permission denied for table ...` before any policy is checked. The third adds the tenant theme
and mode columns, `tenant_notes`, the admin settings path, and the credential label function the
Clients page reads. The fourth adds the admin's own `profiles.theme` and `profiles.mode` plus
`set_tenant_theme()`, the narrow tenant write path that also writes the audit row.

Then create the pr-axis admin user in Supabase Auth, and set that profile's role to
`praxis_admin`:

```sql
update public.profiles set role = 'praxis_admin', tenant_id = null where email = 'you@pr-axisdev.com';
```

A client tenant is created by the admin, and the client never signs up. A new auth user gets a
profile with no tenant, so no client screen opens until the admin assigns one.

## Checks

```bash
npm run typecheck
npm run build
npm run test:rls   # provisions its own two throwaway tenants, see tests/rls-isolation.mjs
npm run test:support-audit   # needs Bun and a dev env; creates and removes its fixture
npm run test:login-rate-limit   # needs Bun and a dev env; applies the migration twice and removes its fixture
```

`test:rls` exits 0 with `SKIP` when the environment or test accounts are missing. That is a
reported limitation, not a pass.

## Structure

The mandatory structure from spec section 3.5 is in place: `app/` routes by face (`(auth)`,
`(client)`, `(admin)`, `api`, `booking`), `components/ui` primitives, `components/shared` for
the single implementations the spec names, `features/<module>` for module copy and logic,
`lib/supabase` as the only client factory, `lib/db` for typed queries, `lib/auth` for the only
access decisions, `lib/modules.ts` as the only module list, `lib/errors` for the taxonomy,
`lib/providers` for the pluggable telephony and email adapters, and `supabase/migrations` for
the only schema changes.

## Theme

`lib/themes.ts` is the only file that defines a color. It holds the four families (Charcoal,
Midnight, Sand, Forest), each in light and dark, the seven variables per variant (`--bg`,
`--surface`, `--raised`, `--hairline`, `--text`, `--muted`, `--accent`), the defaults (Charcoal
Dark), the id lists the database checks and the pickers share, and `applyTheme()`. `globals.css`
only maps those variables to Tailwind color utilities.

Astryx's own tokens are declared on `:root` with `light-dark()`, and a value inherited from there
arrives already resolved for the document's scheme, so a theme root that only repainted the seven
palette variables left select menus, hover fills and badges in the wrong mode. `themeVariables()`
therefore re-declares every mode-aware Astryx color token from `colorDefaults` on the theme root,
where it resolves against that root's `color-scheme`; any token pr-axis owns is overridden after.
`applyTheme()` writes the same values to the document root as well, because overlays that mount
outside the app subtree would otherwise open in the default palette.

The client app is themed from its tenant row, the admin app from the admin's profile, and both
are rendered on the server, so there is no flash of the wrong theme. The one switcher
(`components/shared/ThemeModeSwitcher.tsx`) lives in each sidebar footer; the one picker
(`components/shared/ThemePicker.tsx`) appears in Settings, Appearance for clients and System,
Appearance for the admin. A client user sees both disabled with the note. Saves go through
`setAppearanceAction`, which trusts only the signed-in session.

The tenant's `brand_color` is separate and still drives the logo and the booking page. The theme
and mode never change it.

## Security notes

- RLS is enabled on every table in `public`, in the same migration that creates it.
- `tenant_credentials` has no policy at all, so a browser query returns nothing. Only the
  service role reads it, and values are AES-256-GCM encrypted with `CREDENTIALS_ENCRYPTION_KEY`.
- Tenant settings are written through `update_tenant_settings()`, which limits the writable
  columns and checks the role, so a client cannot change `provider`, `status`, or `plan`.
- The admin health view uses the `tenant_health()` function, which returns counts and statuses
  only and rejects non-admin callers.
- `NEXT_PUBLIC_*` is the only browser-visible configuration.
- Security headers are set in `next.config.ts`. The CSP allows inline scripts because Next.js
  hydrates through them. Replacing that with a per-request nonce is a Phase 9 task and is
  recorded there rather than claimed as done.
