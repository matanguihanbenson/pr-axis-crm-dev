-- Tracked time agreement across every surface.
-- 1. The week runs Monday through today in the business time zone on the
--    Dashboard, Reports, the project Time block, the contact Time block and the
--    Projects list. The project and contact reads now stop at today.
-- 2. On the Dashboard, Top projects this week follows the hours shown: staff
--    see only their own projects, while an owner keeps the team view.

create or replace function public.dashboard_time_week()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_user uuid := auth.uid();
  v_role text := public.app_current_role();
  v_timezone text;
  v_today date;
  v_week_start date;
  v_own bigint;
  v_team bigint;
  v_previous_own bigint;
  v_projects jsonb;
begin
  if v_tenant is null
     or v_user is null
     or v_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select coalesce(nullif(btrim(t.timezone), ''), 'Asia/Manila')
    into v_timezone
    from public.tenants t
   where t.id = v_tenant;
  v_timezone := coalesce(v_timezone, 'Asia/Manila');
  v_today := (now() at time zone v_timezone)::date;
  v_week_start := date_trunc('week', v_today)::date;

  with this_week as (
    select e.created_by, e.project_id, e.minutes
      from public.time_entries e
     where e.tenant_id = v_tenant
       and e.minutes is not null
       and e.spent_on >= v_week_start
       and e.spent_on <= v_today
  ),
  last_month as (
    select e.minutes
      from public.time_entries e
     where e.tenant_id = v_tenant
       and e.created_by = v_user
       and e.minutes is not null
       and e.spent_on >= v_week_start - 28
       and e.spent_on <= v_today - 28
  ),
  top_projects as (
    select p.id, p.name, sum(e.minutes) as minutes
      from this_week e
      join public.projects p
        on p.id = e.project_id
       and p.tenant_id = v_tenant
     where e.project_id is not null
       and (v_role = 'client_admin' or e.created_by = v_user)
     group by p.id, p.name
     order by sum(e.minutes) desc, p.name asc, p.id asc
     limit 5
  )
  select
    coalesce((select sum(e.minutes) from this_week e where e.created_by = v_user), 0),
    coalesce((select sum(e.minutes) from this_week e), 0),
    coalesce((select sum(e.minutes) from last_month e), 0),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'minutes', p.minutes
      ) order by p.minutes desc, p.name asc, p.id asc)
      from top_projects p
    ), '[]'::jsonb)
  into v_own, v_team, v_previous_own, v_projects;

  return jsonb_build_object(
    'own_minutes', v_own,
    'team_minutes', case when v_role = 'client_admin' then v_team else null end,
    'previous_own_minutes', v_previous_own,
    'projects', v_projects
  );
end
$$;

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
  v_timezone text;
  v_today date;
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

  select coalesce(nullif(btrim(t.timezone), ''), 'Asia/Manila')
    into v_timezone
    from public.tenants t
   where t.id = v_tenant;
  v_timezone := coalesce(v_timezone, 'Asia/Manila');
  v_today := (now() at time zone v_timezone)::date;

  if not exists (
    select 1 from public.projects p
    where p.id = p_project and p.tenant_id = v_tenant
  ) then
    raise exception 'That project is not in this business.' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(e.minutes), 0),
    coalesce(sum(e.minutes) filter (
      where e.spent_on >= v_week_start
        and e.spent_on <= least(v_today, v_week_start + 6)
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

create or replace function public.time_entries_contact_page(
  p_contact uuid,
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
  v_timezone text;
  v_today date;
  v_company uuid;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 2000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_week_start date := coalesce(p_week_start, current_date);
  v_total bigint;
  v_week bigint;
  v_count bigint;
  v_has_more boolean;
  v_entries jsonb;
begin
  if v_tenant is null
     or v_user is null
     or public.app_current_role() not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select coalesce(nullif(btrim(t.timezone), ''), 'Asia/Manila')
    into v_timezone
    from public.tenants t
   where t.id = v_tenant;
  v_timezone := coalesce(v_timezone, 'Asia/Manila');
  v_today := (now() at time zone v_timezone)::date;

  select c.company_id
    into v_company
    from public.contacts c
   where c.id = p_contact
     and c.tenant_id = v_tenant;
  if not found then
    raise exception 'That person is not in this business.' using errcode = 'P0001';
  end if;

  with matched as (
    select
      e.id,
      e.minutes,
      e.spent_on,
      e.created_at,
      e.project_id,
      e.task_id,
      e.created_by,
      p.name as project_name,
      t.title as task_title
    from public.time_entries e
    join public.projects p
      on p.id = e.project_id
     and p.tenant_id = v_tenant
    left join public.tasks t
      on t.id = e.task_id
     and t.tenant_id = e.tenant_id
    where e.tenant_id = v_tenant
      and e.minutes is not null
      and (
        p.contact_id = p_contact
        or (v_company is not null and p.company_id = v_company)
      )
  ),
  totals as (
    select
      coalesce(sum(m.minutes), 0) as total,
      coalesce(sum(m.minutes) filter (
        where m.spent_on >= v_week_start
          and m.spent_on <= least(v_today, v_week_start + 6)
      ), 0) as week,
      count(*) as n
    from matched m
  ),
  page_rows as (
    select
      m.id,
      m.minutes,
      m.spent_on,
      m.created_at,
      m.project_id,
      m.project_name,
      m.task_id,
      m.task_title,
      m.created_by,
      pr.full_name,
      pr.email
    from matched m
    left join public.profiles pr on pr.id = m.created_by
    order by m.spent_on desc, m.created_at desc, m.id desc
    limit v_limit offset v_offset
  )
  select
    (select total from totals),
    (select week from totals),
    (select n from totals),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', x.id,
          'minutes', x.minutes,
          'spent_on', x.spent_on,
          'project_id', x.project_id,
          'project_name', x.project_name,
          'task_id', x.task_id,
          'task_title', x.task_title,
          'creator_label', coalesce(nullif(btrim(x.full_name), ''), x.email, 'Former member')
        )
        order by x.spent_on desc, x.created_at desc, x.id desc
      )
      from page_rows x
    ), '[]'::jsonb)
  into v_total, v_week, v_count, v_entries;

  v_has_more := v_offset + v_limit < v_count;

  return jsonb_build_object(
    'total_minutes', coalesce(v_total, 0),
    'week_minutes', coalesce(v_week, 0),
    'has_more', v_has_more,
    'entries', v_entries
  );
end
$$;

revoke all on function public.dashboard_time_week() from public, anon;
grant execute on function public.dashboard_time_week() to authenticated, service_role;

revoke all on function public.time_entries_project_page(uuid, date, integer, integer) from public, anon;
grant execute on function public.time_entries_project_page(uuid, date, integer, integer)
  to authenticated, service_role;

revoke all on function public.time_entries_contact_page(uuid, date, integer, integer)
  from public, anon;
grant execute on function public.time_entries_contact_page(uuid, date, integer, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
