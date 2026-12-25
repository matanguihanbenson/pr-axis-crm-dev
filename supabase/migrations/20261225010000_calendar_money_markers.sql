-- Indexes for the calendar month markers: one small tenant read per kind.
-- Invoice dues cover sent invoices only, quote expiries cover open quotes only,
-- and project dues cover projects that have a due date.

create index if not exists customer_invoices_tenant_due_idx
  on public.customer_invoices (tenant_id, due_date)
  where state = 'sent';

create index if not exists quotes_tenant_valid_until_idx
  on public.quotes (tenant_id, valid_until)
  where status in ('draft', 'sent') and valid_until is not null;

create index if not exists projects_tenant_due_idx
  on public.projects (tenant_id, due_date)
  where due_date is not null;
