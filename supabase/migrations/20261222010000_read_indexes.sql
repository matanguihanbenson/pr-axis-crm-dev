-- Indexes for the reads the app makes on every page: a list per business,
-- newest first, or one person's rows in date order. Each index starts with the
-- tenant column, then the column the screen filters by, then the order it sorts
-- by, so a page reads its rows without sorting the whole result. No table or
-- column changes here.

create index if not exists contacts_tenant_created_idx
  on public.contacts (tenant_id, created_at desc);

create index if not exists appointments_tenant_created_idx
  on public.appointments (tenant_id, created_at desc);

create index if not exists quotes_tenant_contact_created_idx
  on public.quotes (tenant_id, contact_id, created_at desc, id desc);

create index if not exists customer_invoices_tenant_contact_created_idx
  on public.customer_invoices (tenant_id, contact_id, created_at desc);

create index if not exists tasks_tenant_contact_status_due_idx
  on public.tasks (tenant_id, contact_id, status, due_date);

create index if not exists task_history_tenant_kind_date_idx
  on public.task_history (tenant_id, kind, occurred_at desc);

notify pgrst, 'reload schema';
