-- A task is one thing a person at the client's business has to do: what it is,
-- the day it is due, who owns it, and the person, company or deal it belongs to.
-- Nothing here is shared with another business, and no admin reads it.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  note text check (length(note) <= 2000),
  due_date date not null,
  owner uuid,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  contact_id uuid references public.contacts (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A done task always says when; an open one never carries a finish time.
  check ((status = 'done') = (done_at is not null))
);

create index tasks_tenant_due_idx on public.tasks (tenant_id, status, due_date);
create index tasks_tenant_owner_idx on public.tasks (tenant_id, owner);
create index tasks_tenant_contact_idx on public.tasks (tenant_id, contact_id);

create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function public.set_updated_at();

-- An owner is one active member of this business, and every link points at a row
-- of this business. Both are refused here, so no caller can attach the task to
-- another business's person, company, deal or member by sending a raw id.
create or replace function public.tasks_validate_refs() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner is not null and not exists (
    select 1 from public.tenant_members m
    where m.tenant_id = new.tenant_id
      and m.user_id = new.owner
      and m.suspended_at is null
  ) then
    raise exception 'Select an active member of this business.' using errcode = 'P0001';
  end if;

  if new.contact_id is not null and not exists (
    select 1 from public.contacts c
    where c.id = new.contact_id and c.tenant_id = new.tenant_id
  ) then
    raise exception 'That person is not in this business.' using errcode = 'P0001';
  end if;

  if new.company_id is not null and not exists (
    select 1 from public.companies co
    where co.id = new.company_id and co.tenant_id = new.tenant_id
  ) then
    raise exception 'That company is not in this business.' using errcode = 'P0001';
  end if;

  if new.opportunity_id is not null and not exists (
    select 1 from public.opportunities o
    where o.id = new.opportunity_id and o.tenant_id = new.tenant_id
  ) then
    raise exception 'That deal is not in this business.' using errcode = 'P0001';
  end if;

  return new;
end
$$;

create trigger tasks_validate_refs
before insert or update of tenant_id, owner, contact_id, company_id, opportunity_id
on public.tasks
for each row execute function public.tasks_validate_refs();

alter table public.tasks enable row level security;

-- One policy, one business. There is no admin policy on purpose: a praxis_admin
-- belongs to no tenant, so app_current_tenant_id() is null and this admits none
-- of a client's tasks to staff.
create policy tasks_tenant_all on public.tasks
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

revoke all on public.tasks from public, anon;
revoke all on public.tasks from authenticated;
grant select, insert, update on public.tasks to authenticated;
grant all on public.tasks to service_role;

revoke all on function public.tasks_validate_refs() from public, anon, authenticated;
