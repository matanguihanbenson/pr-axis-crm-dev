# PR-AXIS CRM

A multi-tenant CRM for service businesses: leads, contacts, pipeline, bookings, quotes, invoices, projects, email, and files in one place.

For small businesses and freelancers who sell services online.

<img src="docs/assets/banner.png" alt="PR-AXIS CRM dashboard preview" width="100%" />

![Status: in development](https://img.shields.io/badge/status-in%20development-yellow)
![License: not chosen yet](https://img.shields.io/badge/license-not%20chosen%20yet-lightgrey)

## What it is

pr-axis CRM helps a small service business track the people who ask about work, move each one through a pipeline, and finish the job with a booking, quote, invoice, and follow-up. Each business has its own workspace. An owner account can switch between several businesses, and a platform admin area handles setup and operational oversight.

The app is a Next.js application with a Supabase database. Every table has a row level security policy, so one business cannot read or write another business's rows. The platform admin sees operational details such as plan, status, usage counts, errors, and health, but not customer contacts, messages, bookings, or files.

| Area | What it does |
| --- | --- |
| Leads | Tracks every inquiry, its source, and who still waits for a first reply. |
| Contacts and companies | Stores the people and companies the business talks to, with notes and custom fields. |
| Pipeline | Shows open deals on a board and a list, with next step, value, and due date. |
| Bookings | Provides a public booking page, a calendar, and a visits list. |
| Quotes and invoices | Sends quotes with a public answer link and invoices with PDF, email, payments, reminders, and repeat schedules. |
| Projects | Tracks longer work with a stage, due date, notes, and linked records. |
| Email | Sends business email through Resend and includes a template editor and test send. |
| Files | Keeps invoice attachments in private Cloudflare R2 storage. |
| Plans and team | Manages plans, limits, businesses, staff seats, and roles. |

## Features by module

### Core CRM

- **Dashboard:** Quick actions for Add contact, Add lead, New invoice, Add booking, and Invite member. It also shows today's work, setup progress, counts, follow-ups, and recent activity. Each quick action appears only when the user's role and the business's enabled modules allow it.
- **Leads and Find clients:** Leads groups inquiries by source and shows who still waits for a first reply. Each lead has a next step, due date, notes, and actions to mark won, lost, or set later. Find clients searches the free OpenStreetMap map for businesses of a chosen kind near a place, scores the results, and saves a chosen place as a lead with the Found source.
- **Contacts, companies, and custom fields:** Contacts holds people, contact methods, notes, linked companies, booking history, and activity. Companies lists businesses and their linked people. Custom fields add extra fields for a person, company, or deal. Fields and imports refuse names that ask for health or identity data. Contacts can be imported from a spreadsheet, archived, removed, and restored.
- **Pipeline:** Shows open deals on a stage board or in a list, with next step, value, due date, and stage changes. Deals that leave the board are kept in the pipeline archive with the reason, actor, and time. One pipeline is included by default, and the additional pipelines module allows more.
- **Tasks and services:** Tasks shows open work grouped by due date and a completed history with who created, changed, or completed each task. Services stores what the business sells, its price, duration, and whether it is still offered.
- **Quotes and invoices:** Quotes stores line items, totals, status, expiry date, and a public link where a customer can accept or decline. Invoices supports line items, status, PDF download, email sending, part payments recorded by the owner, automatic payment status when recorded payments cover the total, repeating invoice schedules, and manual or scheduled overdue reminders. Attaching the PDF to an invoice email is a Growth and Agency feature.
- **Projects:** Projects tracks work that runs over time, with stage, due date, notes, and links to the customer and deal.
- **Visits and bookings:** The public booking page gives each business a link where a customer picks a time and books. Booking settings control opening hours, slot length, meeting options, and the intro text. The calendar shows week, month, and day views, and the visits or work list shows upcoming and past items. The default capacity is one booking per slot, with an optional cap per clock hour.
- **Reviews:** Reviews shows submitted feedback and the request history. A business can ask a customer for a review by email, using either the app's review page or a Google review link.
- **Messages:** Messages lists customer conversations stored for the business and provides a shared team conversation. The inbox is partial: third-party inboxes and sending replies to customers from the Messages screen are not built yet.
- **Reports:** Client reports show deals, new people by source, appointments, money won, and a per-service breakdown for a chosen date range.
- **Support and help:** Support tickets include replies and status updates. The Help centre holds client guides, and the admin area has its own separate guides.

### Email, files, and automations

- **Email templates and sending:** The template editor writes email templates with a logo, accent color, font, text, button, divider, and merge tags. It renders HTML with MJML and sends a plain-text version beside it. An owner can preview and send a test email to their own address. Live sends currently use built-in message layouts; saved templates are not yet used by automated sends.
- **Files:** Invoice attachments are stored in private Cloudflare R2 storage. Downloads use short-lived signed links, and each business's total file storage counts toward its plan limit.
- **Automations:** The module registry defines missed-call text-back, instant reply, follow-up, booking and reminders, no-show follow-up, stale-lead alert, review request, and reporting modules. Each business can switch modules and features on or off, and platform admins can switch them at platform level. The app has n8n trigger calls and a result write-back route. The n8n workflow templates, client recipe screens, and end-to-end automation runs are not finished yet.

### Team, plans, and business settings

- **Team and seats:** An owner can open Users, invite a person by email, and manage the people who sign in for the business. Roles are Owner (`client_admin`) and Staff (`client_user`). An owner can also belong to and switch between several businesses.
- **Plans and limits:** Plans are Starter (free), Growth ($19 a month), and Agency ($49 a month). Limits cover businesses, staff seats, contacts, monthly invoices, Find clients searches and rows, custom fields, file storage, and monthly emails. The ceilings live in `system_settings` and are read at runtime. Server gates exist on several add paths, including adding a business, custom fields, and contact restores; not every add path is gated yet.
- **Businesses and slots:** An owner can add a business from the business switcher with a name and address name. Starter includes one business, Growth three, and Agency ten. Extra businesses use a paid slot at $25 once and $15 a month while in use. The app records the slot and shows its cost; it does not take payment for a slot.
- **Store:** Not built yet. The plan data reserves a Store buying feature for Growth and Agency, but there is no store screen, product catalog, or purchase flow in the app.

### Admin and reports

- **Admin:** The platform admin area manages clients, onboarding approval, tenant status, modules and feature switches at platform level, provider apps, system settings, payment method switches, audit logs, notifications, health checks, and support. The admin can also create a client tenant and send its onboarding link.
- **Admin reports:** Reports shows platform totals for a chosen date range, including money, plan changes, failed payment states, slots, and other operational figures. Some sections say "Not tracked yet" because the app does not store the needed history, including payment fees and money kept, renewals and cancellations, churn, recovery, and where accounts stop at each paid stage.

## Integrations

- **Resend (email sending):** Works for test messages, quote and invoice email, review requests, invoice reminders, and held mail forwards. It needs a platform Resend key, set in the admin System page under Settings (stored encrypted) or as the legacy `RESEND_API_KEY` environment value, plus `PLATFORM_EMAIL_FROM` for the sender address. No SMTP adapter is built for business email.
- **Supabase Auth email (invites and sign-up codes):** Invite and sign-up verification emails are sent by Supabase Auth, not by Resend. Configure custom SMTP in the Supabase project for reliable delivery; Supabase's built-in sender has tight limits.
- **Cloudflare R2:** Works for invoice attachments. It needs `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME`. Without these keys, the invoice Files section says file storage is not set up yet.
- **Polar (card payments):** Works as a hosted checkout for plan and business slot payments and is the default enabled method. It needs `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, and `POLAR_SANDBOX` set to `true` for sandbox or `false` for live. The webhook verifies signatures and is idempotent. No real payment has been taken with it.
- **PayMongo (GCash and local cards):** Hosted checkout code exists and starts switched off until a registered business and live keys are available. It needs `PAYMONGO_SECRET_KEY`, `PAYMONGO_PUBLIC_KEY`, and `PAYMONGO_WEBHOOK_SECRET`, plus an admin System page switch to enable it. The app shows a plain not set up message when the keys are missing.
- **n8n:** The app can call n8n trigger paths and accept a signed result write-back. It needs `N8N_WEBHOOK_BASE_URL`, `N8N_API_KEY`, and the shared write-back key in admin System settings. The workflow templates are not in this repository, so automations are not complete.
- **Facebook Page:** Connected accounts supports a Facebook Page connection through Meta OAuth or manual details. It needs a Meta app (`META_APP_ID`, `META_APP_SECRET`, and `META_LOGIN_CONFIG_ID`) or values saved in admin System under Provider apps. The Page can be connected, but messages from it do not arrive in the Messages inbox yet.
- **Google Calendar and Gmail:** Connected accounts supports Google sign-in with calendar and Gmail scopes. It needs `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. Events and mail are not synced with the CRM yet.
- **Map search (Find clients):** Uses community Overpass servers for OpenStreetMap data. It needs no API key and no account. It requires internet access from the server; the free public servers can be slow or unavailable at times.

## Tech stack

- Next.js 16
- React 19
- TypeScript
- Supabase (Postgres database and Auth)
- Tailwind CSS 4
- Vercel for deployment

## Getting started

Follow these steps for a local development setup.

1. **Install the tools.** Install Node.js 24.22.3 or 26.13.1, Git, and npm. Install Bun if you want to run the test suite or the dev seed script (`npm run seed:dev`).
2. **Get the code and install packages.**
   ```bash
   git clone <your-fork-or-repo-url>
   cd pr-axis-crm-dev
   npm install
   ```
3. **Create a Supabase project.** Use a free Supabase project for development. In the project settings, copy the project URL, the anon (public) key, and the service role key.
4. **Create the environment file.**
   ```bash
   cp .env.example .env.local
   ```
   Fill in the required values:
   - `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: your Supabase anon key.
   - `SUPABASE_SERVICE_ROLE_KEY`: your Supabase service role key. Keep it on the server only.
   - `CREDENTIALS_ENCRYPTION_KEY`: a 32-byte key in base64. Generate one with:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
     ```
   - `NEXT_PUBLIC_APP_URL`: set to `http://localhost:3000` for local work.

   Optional values:
   - Cloudflare R2 keys for invoice files: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`.
   - Polar keys for card payments: `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_SANDBOX`.
   - PayMongo keys for GCash and local cards: `PAYMONGO_SECRET_KEY`, `PAYMONGO_PUBLIC_KEY`, `PAYMONGO_WEBHOOK_SECRET`.
   - Email sending: `RESEND_API_KEY` (or set the key in admin System settings) and `PLATFORM_EMAIL_FROM`. For inbound mail and replies, also set `MAIL_REPLY_DOMAIN` and `MAIL_INBOUND_KEY`.
   - OAuth app keys for Connected accounts: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `META_APP_ID`, `META_APP_SECRET`, and `META_LOGIN_CONFIG_ID`. These may also be saved in admin System under Provider apps.
   - n8n values: `N8N_WEBHOOK_BASE_URL` and `N8N_API_KEY`.
   - Cloudflare Turnstile: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Local development uses Cloudflare's test keys when these are empty. A production run needs real keys, or sign-in is refused.

   The app runs without payment keys. The Plan and payment screen says payments are not set up yet when the provider keys are missing or the method is switched off. Without R2 keys, the invoice Files section says file storage is not set up yet. Without a Resend key or sender address, email actions say they are not set up yet. Connected accounts shows services as Not connected until you connect them.

5. **Apply the database migrations.** The files in `supabase/migrations/` run in filename order. They create the tables, row level security policies, grants, triggers, and database functions.
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-dev-project-ref>
   npx supabase db push
   ```
   If you prefer the Supabase SQL editor, run every file in `supabase/migrations/` in filename order. The first file creates the base schema; later files add features and functions.

6. **Start the dev server.**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

### First run

1. **Create the first platform admin.** Create a user in Supabase under Authentication, then set that profile to platform admin in the SQL editor:
   ```sql
   update public.profiles
   set role = 'praxis_admin', tenant_id = null, active_tenant_id = null
   where email = 'you@example.com';
   ```
   For a quick development setup with Bun, `npm run seed:dev` creates a dev platform admin and a dev client owner with an active test business, and writes their passwords to `.local/dev-accounts.md` (ignored by Git). Never run that script in production.
2. **Sign in.** Open `http://localhost:3000/login` with the admin account and confirm that `/admin` opens.
3. **Make a business.** Open `/admin/clients/new` to create a client tenant and get its onboarding link. You can also open `/signup` in another browser or private window to create an owner account, finish onboarding, and then approve the business from the admin Clients screen. A new self-serve business waits for admin approval before it opens as active.

## Project structure

```
app/                  Next.js routes for the client app, admin area, auth, public booking pages, and API routes
components/           UI primitives, shared components, and client and admin screens
lib/                  Server-side domain logic: database queries, auth, modules, mail, payments, and limits
supabase/migrations/  SQL schema, row level security policies, grants, and database functions, in filename order
agents/               Task list, agent rules, phase specs, reports, and status records
docs/                 Product design guide and documentation assets
tests/                Bun test suites for row level security, features, and checks
```

## Checks and tests

Run these commands from the repository root. Tests that touch the database need a migrated dev Supabase project and a filled `.env.local`.

- `npm run typecheck`: runs the TypeScript compiler with no output.
- `npm run build`: makes a production build.
- `npm run check:decisions`: checks `DECISIONS.md` for duplicate IDs, gaps, and lost entries.
- `npm run check:tenant-scope`: scans server actions, API routes, and database query files for tenant scoping.
- `npm run check:prohibited`: checks for banned health or identity words, health trade templates, and committed secrets.
- `npm run check:ai-input`: checks that untrusted input is treated as data.
- `npm run check:help`: checks that help articles match existing routes and screen labels. Needs Bun.
- `npm run test:rls`: checks that one tenant cannot read another tenant's rows. It exits with SKIP if the test accounts or environment are missing, which is not a pass.
- `npm run test`: runs every test file in `tests/` with Bun, one file per process. Needs Bun and a dev environment.
- Focused tests use the same pattern: `bun --env-file=.env.local test tests/<file>.test.mjs`. `package.json` also has focused `test:*` scripts for many feature suites.

## Contributing

Read `AGENTS.md`, `rules.md`, `DECISIONS.md`, and `docs/product-design.md` before changing code.

1. **Propose a change.** Open an issue or pull request that states the problem, the screens or modules affected, and the checks you ran. Keep each branch or commit batch focused on one change.
2. **Follow the commit rules.** Commit after each batch, stage files by exact path, and never stage another person's work. Use the repository's configured git author. Do not add AI attribution or a generated-by footer. Push your branch after committing. See `agents/rules/commits.md`.
3. **One writer for shared files.** Shared record files such as `DECISIONS.md`, `agents/tasks.md`, and `agents/status.md` take one writer at a time and are appended to, never rewritten. Do not edit a file another person is working on at the same time.
4. **Update help with the feature.** When a screen, route, label, or feature changes, update the matching help article in the same change. The client and admin help files are `lib/guides-content.ts` and `lib/admin-guides-content.ts`.
5. **Keep the existing look.** Design work follows `docs/product-design.md` and the existing themes, spacing, and shared components. Do not restyle screens as part of an unrelated change.
6. **Run the checks.** Run the checks that cover your change before you push. Database tests run on dev tenants, never on production data.

## Security and privacy

- Every table has row level security enabled. A business can read and write only its own rows, and access checks run on the server.
- The platform admin sees operational metadata only: plans, status, usage counts, errors, and health. It never reads a client's contacts, messages, bookings, or files.
- The product does not store health data or identity data such as national ID numbers. Custom field names and imports that ask for that kind of data are refused.
- Provider credentials and platform secrets are stored encrypted with AES-256-GCM using `CREDENTIALS_ENCRYPTION_KEY`. Secrets stay on the server and only `NEXT_PUBLIC_*` values may reach the browser.
- A business can request an export of its data.

## License and status

No open source license file has been added yet. All rights are reserved until the owner adds one.

**Status: in development.** The app is not offered as a finished public service. Main unfinished areas:

- **Sending domain verification:** The server has DNS record and SPF, DKIM, and DMARC check code, but there is no screen for it and outbound mail still uses the platform sender address.
- **Calendar sync:** Google Calendar can be connected in Connected accounts, but CRM bookings are not synced to it.
- **Automations:** Module definitions, n8n trigger calls, and result write-back exist. The n8n workflow templates, client recipe screens, and full end-to-end runs are not finished.
- **Inbound mail:** The inbound route, mail authentication checks, quarantine, held mail screen, and forwarding path exist. Provider routing, safe body reading, and the full inbox experience are still unfinished, and the inbound mail environment values are not yet listed in `.env.example`.
- **Store:** No store screen, catalog, or purchase flow exists.
- **Payment links module:** The registry reserves a tenant payment-link module, but no link creation flow is built. Plan and slot payments use Polar or PayMongo hosted checkout.
- **Messages inbox:** Third-party inboxes such as Messenger, Instagram, Telegram, WhatsApp, and website forms are listed as planned in the Add platform dialog, not built.
- **Admin reports:** Several sections, including fees kept, renewals, cancellations, churn, recovery, and where accounts stop, show "Not tracked yet."
- **Plan limit gates:** The limits engine and several server gates exist, but not every add path enforces its ceiling yet.
- **Continuous integration:** No CI workflow runs the checks on push yet. Run the checks locally before you open a pull request.
