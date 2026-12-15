-- Files attached to a customer invoice. The bytes live in a private Supabase
-- Storage bucket under {tenant_id}/{invoice_id}/; this table holds the facts
-- the invoice page lists. Members of the business can read the rows, while
-- uploads and removals go through server actions with the service role.

create table if not exists public.customer_invoice_files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_id uuid not null references public.customer_invoices (id) on delete cascade,
  storage_path text not null unique check (length(btrim(storage_path)) > 0),
  name text not null check (length(btrim(name)) between 1 and 255),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/csv',
      'application/vnd.ms-excel'
    )
  ),
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists customer_invoice_files_invoice_idx
  on public.customer_invoice_files (invoice_id, created_at, id);
create index if not exists customer_invoice_files_tenant_idx
  on public.customer_invoice_files (tenant_id);

alter table public.customer_invoice_files enable row level security;

drop policy if exists customer_invoice_files_tenant_read on public.customer_invoice_files;

create policy customer_invoice_files_tenant_read on public.customer_invoice_files
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and exists (
      select 1 from public.customer_invoices i
      where i.id = customer_invoice_files.invoice_id
        and i.tenant_id = public.app_current_tenant_id()
    )
  );

revoke all on public.customer_invoice_files from public, anon, authenticated;
grant select on public.customer_invoice_files to authenticated;
grant all on public.customer_invoice_files to service_role;

-- Private bucket. The first folder is the tenant id, so the one storage read
-- policy cannot reach another business. Writes use the service role from the
-- invoice server action after the session check; no client write policy exists.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'invoice-files',
  'invoice-files',
  false,
  10485760,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'text/csv',
    'application/vnd.ms-excel'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists invoice_files_tenant_read on storage.objects;

create policy invoice_files_tenant_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'invoice-files'
    and (storage.foldername(name))[1] = public.app_current_tenant_id()::text
  );

notify pgrst, 'reload schema';
