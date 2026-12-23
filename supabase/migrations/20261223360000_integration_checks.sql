create table if not exists public.integration_checks (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection text not null,
  ok boolean not null,
  message text,
  checked_at timestamptz not null default now(),
  primary key (tenant_id, connection)
);

grant select, insert, update on public.integration_checks to service_role;

alter table public.integration_checks enable row level security;

drop policy if exists integration_checks_tenant_read on public.integration_checks;

create policy integration_checks_tenant_read on public.integration_checks
  for select
  using (tenant_id = public.app_current_tenant_id());
