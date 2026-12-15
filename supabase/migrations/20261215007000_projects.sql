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

-- Project timeline: written by triggers only, so no client can edit or delete it.
create table if not exists public.project_events (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  kind text not null check (kind in ('created', 'stage_changed', 'notes_changed')),
  from_stage text check (from_stage is null or from_stage in ('plan', 'in_progress', 'review', 'done', 'cancelled')),
  to_stage text check (to_stage is null or to_stage in ('plan', 'in_progress', 'review', 'done', 'cancelled')),
  actor_id uuid,
  actor_label text not null,
  created_at timestamptz not null default now()
);

create index if not exists project_events_tenant_project_idx
  on public.project_events (tenant_id, project_id, created_at desc, id desc);

alter table public.project_events enable row level security;

drop policy if exists project_events_tenant_role_read on public.project_events;
create policy project_events_tenant_role_read on public.project_events
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
  );

revoke all on public.project_events from public, anon;
revoke all on public.project_events from authenticated;
grant select on public.project_events to authenticated;
grant all on public.project_events to service_role;

create or replace function public.record_project_events() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  happened timestamptz := clock_timestamp();
  actor_name text;
begin
  if tg_op = 'INSERT' then
    select coalesce(nullif(btrim(p.full_name), ''), p.email)
      into actor_name
      from public.profiles p
      where p.id = actor;
    insert into public.project_events
      (tenant_id, project_id, kind, to_stage, actor_id, actor_label, created_at)
    values
      (new.tenant_id, new.id, 'created', new.stage, actor,
       case when actor is null then 'System' else coalesce(actor_name, 'Former member') end,
       happened);
    return new;
  end if;

  if old.stage is not distinct from new.stage and old.notes is not distinct from new.notes then
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), p.email)
    into actor_name
    from public.profiles p
    where p.id = actor;

  if old.stage is distinct from new.stage then
    insert into public.project_events
      (tenant_id, project_id, kind, from_stage, to_stage, actor_id, actor_label, created_at)
    values
      (new.tenant_id, new.id, 'stage_changed', old.stage, new.stage, actor,
       case when actor is null then 'System' else coalesce(actor_name, 'Former member') end,
       happened);
  end if;

  if old.notes is distinct from new.notes then
    insert into public.project_events
      (tenant_id, project_id, kind, actor_id, actor_label, created_at)
    values
      (new.tenant_id, new.id, 'notes_changed', actor,
       case when actor is null then 'System' else coalesce(actor_name, 'Former member') end,
       happened);
  end if;

  return new;
end
$$;

revoke all on function public.record_project_events() from public, anon, authenticated;
drop trigger if exists projects_record_events on public.projects;
create trigger projects_record_events
after insert or update on public.projects
for each row execute function public.record_project_events();

-- A task can belong to a project. The link is checked by the task reference
-- trigger, so a task cannot point at another business's project.
alter table public.tasks add column if not exists project_id uuid references public.projects (id) on delete set null;
create index if not exists tasks_tenant_project_idx on public.tasks (tenant_id, project_id);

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

  if new.project_id is not null and not exists (
    select 1 from public.projects p
    where p.id = new.project_id and p.tenant_id = new.tenant_id
  ) then
    raise exception 'That project is not in this business.' using errcode = 'P0001';
  end if;

  return new;
end
$$;

drop trigger if exists tasks_validate_refs on public.tasks;
create trigger tasks_validate_refs
before insert or update of tenant_id, owner, contact_id, company_id, opportunity_id, project_id
on public.tasks
for each row execute function public.tasks_validate_refs();

revoke all on function public.tasks_validate_refs() from public, anon, authenticated;
