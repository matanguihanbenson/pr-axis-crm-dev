-- A payment can be given back in full. The row stays, so it is never deleted:
-- the refund day marks it, and every money total reads only rows that were not
-- refunded. Additive only: three nullable columns, no data change, and this
-- file rewrites no function yet.

alter table public.customer_invoice_payments
  add column if not exists refunded_at timestamptz,
  add column if not exists refund_reason text,
  add column if not exists refunded_by uuid references auth.users (id) on delete set null;

create index if not exists customer_invoice_payments_refunded_idx
  on public.customer_invoice_payments (tenant_id, refunded_at)
  where refunded_at is not null;
