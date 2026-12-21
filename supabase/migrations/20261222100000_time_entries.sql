-- Tracked time for a business: logged entries and one running timer per person.
-- A running timer is a row with minutes null and started_at set. When it stops,
-- minutes and spent_on are written. A row is always held to one business and
-- may name a project, task, person and company of that same business.
--
-- The neighbour projects table is the pattern here: set_updated_at, a tenant
-- role policy, a reference validation trigger and explicit grants.
-- No admin reads a client's time entries.

create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  task_id uuid references public.tasks (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  note text check (note is null or length(note) <= 500),
  minutes integer check (minutes is null or (minutes >= 1 and minutes <= 1440)),
  spent_on date not null,
  created_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A running row always has a start time; a logged row always has minutes.
  check (minutes is not null or started_at is not null)
);

create index if not exists time_entries_tenant_project_idx
  on public.time_entries (tenant_id, project_id);
create index if not exists time_entries_tenant_task_idx
  on public.time_entries (tenant_id, task_id);
create index if not exists time_entries_tenant_spent_on_idx
  on public.time_entries (tenant_id, spent_on);

-- One running timer per person in a business, even under a race.
create unique index if not exists time_entries_one_running_idx
  on public.time_entries (tenant_id, created_by)
  where minutes is null and created_by is not null;

drop trigger if exists time_entries_set_updated_at on public.time_entries;
create trigger time_entries_set_updated_at
before update on public.time_entries
for each row execute function public.set_updated_at();

-- Every link and the person must belong to this business. A foreign id sent by
-- a raw caller is refused here, not only in the app.
create or replace function public.time_entries_validate_refs() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.project_id is not null and not exists (
    select 1 from public.projects p
    where p.id = new.project_id and p.tenant_id = new.tenant_id
  ) then
    raise exception 'That project is not in this business.' using errcode = 'P0001';
  end if;

  if new.task_id is not null and not exists (
    select 1 from public.tasks t
    where t.id = new.task_id and t.tenant_id = new.tenant_id
  ) then
    raise exception 'That task is not in this business.' using errcode = 'P0001';
  end if;

  if new.task_id is not null and new.project_id is not null and exists (
    select 1 from public.tasks t
    where t.id = new.task_id
      and t.tenant_id = new.tenant_id
      and t.project_id is not null
      and t.project_id <> new.project_id
  ) then
    raise exception 'That task is not in this project.' using errcode = 'P0001';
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

  if new.created_by is not null and not exists (
    select 1 from public.tenant_members m
    where m.tenant_id = new.tenant_id
      and m.user_id = new.created_by
      and m.suspended_at is null
  ) then
    raise exception 'Select an active member of this business.' using errcode = 'P0001';
  end if;

  return new;
end
$$;

drop trigger if exists time_entries_validate_refs on public.time_entries;
create trigger time_entries_validate_refs
before insert or update of tenant_id, project_id, task_id, contact_id, company_id, created_by
on public.time_entries
for each row execute function public.time_entries_validate_refs();

alter table public.time_entries enable row level security;

-- One policy, one business and the client roles only, copied from projects.
drop policy if exists time_entries_tenant_role_all on public.time_entries;
create policy time_entries_tenant_role_all on public.time_entries
  for all to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
  )
  with check (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
  );

-- A person deletes their own entry; an owner (client_admin) may delete any in
-- the same business.
drop policy if exists time_entries_delete_own_or_owner on public.time_entries;
create policy time_entries_delete_own_or_owner on public.time_entries
  as restrictive for delete to authenticated
  using (created_by = auth.uid() or public.app_current_role() = 'client_admin');

revoke all on public.time_entries from public, anon;
revoke all on public.time_entries from authenticated;
grant select, insert, update, delete on public.time_entries to authenticated;
grant all on public.time_entries to service_role;

revoke all on function public.time_entries_validate_refs() from public, anon, authenticated;

-- One page read for the project page: totals, this week's hours, the newest
-- entries and the signed-in person's running timer. The business comes from the
-- session, never from an argument.
create or replace function public.time_entries_project_page(
  p_project uuid,
  p_week_start date default current_date,
  p_limit integer default 20,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_week_start date := coalesce(p_week_start, current_date);
  v_total bigint;
  v_week bigint;
  v_count bigint;
  v_has_more boolean;
  v_entries jsonb;
  v_running jsonb;
begin
  if v_tenant is null
     or v_user is null
     or public.app_current_role() not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.projects p
    where p.id = p_project and p.tenant_id = v_tenant
  ) then
    raise exception 'That project is not in this business.' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(e.minutes), 0),
    coalesce(sum(e.minutes) filter (
      where e.spent_on >= v_week_start and e.spent_on < v_week_start + 7
    ), 0),
    count(*)
  into v_total, v_week, v_count
  from public.time_entries e
  where e.tenant_id = v_tenant
    and e.project_id = p_project
    and e.minutes is not null;

  v_has_more := v_offset + v_limit < v_count;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'minutes', x.minutes,
    'spent_on', x.spent_on,
    'note', x.note,
    'created_by', x.created_by,
    'creator_label', coalesce(nullif(btrim(x.full_name), ''), x.email, 'Former member'),
    'task_id', x.task_id,
    'task_title', x.task_title
  ) order by x.spent_on desc, x.created_at desc, x.id desc), '[]'::jsonb)
  into v_entries
  from (
    select e.id, e.minutes, e.spent_on, e.note, e.created_by, e.task_id, e.created_at,
      p.full_name, p.email, t.title as task_title
    from public.time_entries e
    left join public.profiles p on p.id = e.created_by
    left join public.tasks t on t.id = e.task_id and t.tenant_id = e.tenant_id
    where e.tenant_id = v_tenant
      and e.project_id = p_project
      and e.minutes is not null
    order by e.spent_on desc, e.created_at desc, e.id desc
    limit v_limit offset v_offset
  ) x;

  select jsonb_build_object(
    'id', e.id,
    'task_id', e.task_id,
    'task_title', t.title,
    'started_at', e.started_at
  )
  into v_running
  from public.time_entries e
  left join public.tasks t on t.id = e.task_id and t.tenant_id = e.tenant_id
  where e.tenant_id = v_tenant
    and e.created_by = v_user
    and e.minutes is null
  order by e.started_at desc
  limit 1;

  return jsonb_build_object(
    'total_minutes', coalesce(v_total, 0),
    'week_minutes', coalesce(v_week, 0),
    'has_more', v_has_more,
    'entries', v_entries,
    'running', v_running
  );
end
$$;

-- One page read for the task panel: the task's logged total and the signed-in
-- person's running timer.
create or replace function public.time_entries_task_summary(p_task uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_user uuid := auth.uid();
  v_total bigint;
  v_running jsonb;
begin
  if v_tenant is null
     or v_user is null
     or public.app_current_role() not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.tasks t
    where t.id = p_task and t.tenant_id = v_tenant
  ) then
    raise exception 'That task is not in this business.' using errcode = 'P0001';
  end if;

  select coalesce(sum(e.minutes), 0)
  into v_total
  from public.time_entries e
  where e.tenant_id = v_tenant
    and e.task_id = p_task
    and e.minutes is not null;

  select jsonb_build_object(
    'id', e.id,
    'task_id', e.task_id,
    'task_title', t.title,
    'started_at', e.started_at
  )
  into v_running
  from public.time_entries e
  left join public.tasks t on t.id = e.task_id and t.tenant_id = e.tenant_id
  where e.tenant_id = v_tenant
    and e.created_by = v_user
    and e.minutes is null
  order by e.started_at desc
  limit 1;

  return jsonb_build_object(
    'total_minutes', coalesce(v_total, 0),
    'running', v_running
  );
end
$$;

revoke all on function public.time_entries_project_page(uuid, date, integer, integer) from public, anon;
grant execute on function public.time_entries_project_page(uuid, date, integer, integer)
  to authenticated, service_role;

revoke all on function public.time_entries_task_summary(uuid) from public, anon;
grant execute on function public.time_entries_task_summary(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
