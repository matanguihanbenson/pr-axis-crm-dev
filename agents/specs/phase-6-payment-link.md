# Phase 6, payment link

Phase: 6. Agent: `data`, with `ui` for the surface. State today: not started. The
`payment_link` module entry exists in `lib/modules.ts` with the `payment_link_generation`
feature, and `features/payment_link/info.ts` holds its copy. No Stripe call is wired.

## Goal

A tenant can create one Stripe Payment Link for a booking, send it to the contact, and see
whether the link is open, paid, expired or cancelled. This is one link per row, not an
invoicing system.

## The schema this joins

Read from the migrations at the time of writing:

- `public.appointments`: `id`, `tenant_id`, `contact_id`, `title`, `starts_at`, `ends_at`,
  `status` in (`booked`, `confirmed`, `completed`, `no_show`, `cancelled`). This is the booking.
- `public.contacts`: the person who pays.
- `public.tenants`: `currency_code` (nullable), `provider`, `status`.
- `public.tenant_credentials`: the row where `provider = 'stripe'`, encrypted at rest.
- `public.opportunities`: `value_amount`, `value_currency_code`, `contact_id`. A quote is an
  opportunity with a value, so the amount can come from there instead of the form.
- `public.invoices`: the platform's own bill to the client. It is admin only and a tenant cannot
  read it, so the tenant payment link does not use it and does not join it.

## The table this phase adds

`public.payment_links`, one row per link. Keep it small.

- `id uuid primary key`
- `tenant_id uuid not null references tenants (id) on delete cascade`
- `appointment_id uuid references appointments (id) on delete set null`
- `contact_id uuid not null references contacts (id) on delete cascade`
- `provider text not null check (provider in ('stripe'))`
- `provider_link_id text not null`
- `url text not null`
- `amount numeric(14, 2) not null check (amount > 0)`
- `currency text not null`
- `status text not null default 'open' check (status in ('open', 'paid', 'expired', 'cancelled'))`
- `expires_at timestamptz`
- `paid_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- `unique (tenant_id, provider_link_id)`
- Index on `(tenant_id, created_at desc)` and on `appointment_id`.

One RLS policy: a user reads and writes only rows where `tenant_id` equals their tenant. The
status change from the Stripe webhook is written with the service role. No amount, status or
link is stored on `appointments`, and no column is added to a table another module owns.

The module registry gains `payment_links` in the `payment_link` module's `tables` list.

## Steps

1. Add the migration for `payment_links` with its RLS policy and grants, and add the table name
   to the registry.
2. Store the Stripe secret key as a per-tenant credential and read it with `resolveSecretSetting`.
3. Create the link server side and record the row. The creation waits for the server, because it
   triggers an external service.
4. Add the webhook route with the Stripe signature check. It fails closed with 401, and it moves
   the row to `paid` with its `paid_at`.
5. Show the link on the booking and let the tenant copy it. Add the toast after the server
   confirms.
6. Expire an open link past its `expires_at` on read, or by a scheduled query. No second writer.

## Files it touches

`supabase/migrations/`, `lib/modules.ts`, `features/payment_link/`, `lib/providers/stripe.ts`,
`app/api/stripe/`, `lib/db/payment-links.ts`.

## Checks

- `npm run typecheck`
- `npm run build`
- One dev link created in Stripe test mode, one signed webhook moving it to `paid`, one bad
  signature rejected with 401.
- `npm run test:rls` passes: a second tenant sees zero rows.
- The migration runs twice and the second run is a no-op.

## Out of scope

- Invoicing beyond a Payment Link, subscriptions, refunds and dunning.
- A line-item table. One amount per link.
- Reusing `invoices`, which belongs to the platform's own billing.
- A Stripe key in code, in the repo or in the browser.

## Open question, pending riv

The tenant's fee model and the Stripe customer are still open. Neither blocks a payment link on
the tenant's own account, so this phase does not wait for them.
