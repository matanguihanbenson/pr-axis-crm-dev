-- Files kept on a person or a company. The bytes live in the private R2 bucket
-- under {tenant_id}/{contact_id or company_id}/{file_id}; this table holds the
-- facts the record page lists. Members of the business can read the rows, while
-- uploads and removals go through server actions with the service role.

create table if not exists public.record_files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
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
  created_at timestamptz not null default now(),
  constraint record_files_one_target check (
    (contact_id is not null and company_id is null)
    or (contact_id is null and company_id is not null)
  )
);

create index if not exists record_files_contact_idx
  on public.record_files (contact_id, created_at, id);
create index if not exists record_files_company_idx
  on public.record_files (company_id, created_at, id);
create index if not exists record_files_tenant_idx
  on public.record_files (tenant_id);

alter table public.record_files enable row level security;

drop policy if exists record_files_tenant_read on public.record_files;

create policy record_files_tenant_read on public.record_files
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and (
      (contact_id is not null and exists (
        select 1 from public.contacts c
        where c.id = record_files.contact_id
          and c.tenant_id = public.app_current_tenant_id()
      ))
      or (company_id is not null and exists (
        select 1 from public.companies co
        where co.id = record_files.company_id
          and co.tenant_id = public.app_current_tenant_id()
      ))
    )
  );

revoke all on public.record_files from public, anon, authenticated;
grant select on public.record_files to authenticated;
grant all on public.record_files to service_role;

notify pgrst, 'reload schema';
