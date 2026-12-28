-- A draft invoice can be sent later, at a day and time in the business's own
-- zone. The column holds that instant; clearing it cancels the send. The
-- scheduler reads only due drafts, so a partial index keeps it small.

alter table public.customer_invoices
  add column if not exists scheduled_send_at timestamptz,
  add column if not exists scheduled_send_error text;

create index if not exists customer_invoices_scheduled_send_idx
  on public.customer_invoices (scheduled_send_at)
  where scheduled_send_at is not null and state = 'draft';
