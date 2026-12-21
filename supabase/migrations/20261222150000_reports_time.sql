-- The Time report: logged hours in one inclusive date range for the business
-- in the session. Running timers have null minutes and never count. The read
-- returns the three totals and one page of rows for projects and for people,
-- sorted by hours high to low, so the tab never reads every entry into memory.

create or replace function public.reports_time(
  p_from date,
  p_to date,
  p_project_limit integer default 25,
  p_person_limit integer default 25
)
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
  v_from date := p_from;
  v_to date := p_to;
  v_project_limit integer := least(greatest(coalesce(p_project_limit, 25), 1), 500);
  v_person_limit integer := least(greatest(coalesce(p_person_limit, 25), 1), 500);
  v_result jsonb;
begin
  if v_tenant is null
     or v_user is null
     or v_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if v_from is null or v_to is null or v_from > v_to then
    raise exception 'CRM_VALIDATION_FAILED: time report range is not valid'
      using errcode = '22023';
  end if;

  with logged as (
    select e.project_id, e.created_by, e.minutes
    from public.time_entries e
    where e.tenant_id = v_tenant
      and e.minutes is not null
      and e.spent_on >= v_from
      and e.spent_on <= v_to
  ),
  by_project as (
    select
      p.id,
      p.name,
      sum(l.minutes)::bigint as minutes,
      count(distinct l.created_by)::bigint as people
    from logged l
    join public.projects p
      on p.id = l.project_id
     and p.tenant_id = v_tenant
    group by p.id, p.name
  ),
  by_person as (
    select
      l.created_by as id,
      coalesce(nullif(btrim(pr.full_name), ''), pr.email, 'Former member') as name,
      sum(l.minutes)::bigint as minutes,
      count(distinct l.project_id)::bigint as projects
    from logged l
    left join public.profiles pr on pr.id = l.created_by
    group by l.created_by, pr.full_name, pr.email
  )
  select jsonb_build_object(
    'totalMinutes', coalesce((select sum(minutes) from logged), 0),
    'peopleCount', (select count(*) from by_person),
    'projectsCount', (select count(*) from by_project),
    'projects', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'minutes', p.minutes,
          'people', p.people
        )
        order by p.minutes desc, p.name asc, p.id asc
      )
      from (
        select *
        from by_project
        order by minutes desc, name asc, id asc
        limit v_project_limit
      ) p
    ), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'minutes', p.minutes,
          'projects', p.projects
        )
        order by p.minutes desc, p.name asc, p.id asc nulls last
      )
      from (
        select *
        from by_person
        order by minutes desc, name asc, id asc nulls last
        limit v_person_limit
      ) p
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end
$$;

revoke all on function public.reports_time(date, date, integer, integer) from public, anon;
grant execute on function public.reports_time(date, date, integer, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
