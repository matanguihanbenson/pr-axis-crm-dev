-- A project is one piece of work that runs for a while for a business: a
-- website build, a monthly retainer or any job with steps. It belongs to one
-- business, may name a company and a person, and carries its own fixed stage.
-- No other business and no admin reads or writes it.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  company_id uuid references public.companies (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  value_cents bigint check (value_cents is null or (value_cents >= 0 and value_cents <= 100000000000)),
  start_date date,
  due_date date,
  stage text not null default 'plan' check (stage in ('plan', 'in_progress', 'review', 'done', 'cancelled')),
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date is null or due_date is null or due_date >= start_date)
);

create index if not exists projects_tenant_stage_idx on public.projects (tenant_id, stage);
create index if not exists projects_tenant_company_idx on public.projects (tenant_id, company_id);
create index if not exists projects_tenant_contact_idx on public.projects (tenant_id, contact_id);

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
before update on public.projects
for each row execute function public.set_updated_at();

-- Both links must point at a row of this business, so no caller can attach a
-- project to another business's company or person by sending a raw id.
create or replace function public.projects_validate_refs() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.company_id is not null and not exists (
    select 1 from public.companies co
    where co.id = new.company_id and co.tenant_id = new.tenant_id
  ) then
    raise exception 'That company is not in this business.' using errcode = 'P0001';
  end if;

  if new.contact_id is not null and not exists (
    select 1 from public.contacts c
    where c.id = new.contact_id and c.tenant_id = new.tenant_id
  ) then
    raise exception 'That person is not in this business.' using errcode = 'P0001';
  end if;

  return new;
end
$$;

drop trigger if exists projects_validate_refs on public.projects;
create trigger projects_validate_refs
before insert or update of tenant_id, company_id, contact_id
on public.projects
for each row execute function public.projects_validate_refs();

alter table public.projects enable row level security;

-- One policy, one business and the client roles only. A praxis_admin belongs to
-- no tenant, so app_current_tenant_id() is null and admits none of a client's
-- projects to staff.
drop policy if exists projects_tenant_role_all on public.projects;
create policy projects_tenant_role_all on public.projects
  for all to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
  )
  with check (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
  );

revoke all on public.projects from public, anon;
revoke all on public.projects from authenticated;
grant select, insert, update on public.projects to authenticated;
grant all on public.projects to service_role;

revoke all on function public.projects_validate_refs() from public, anon, authenticated;
