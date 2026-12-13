-- A small schema for the tenant-scope check test.
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null
);

alter table public.contacts enable row level security;

create policy contacts_client_all on public.contacts
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());
