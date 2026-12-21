-- One Dashboard read for tracked hours. The business, person and role come from
-- the session; the current week runs Monday through today in the business time
-- zone. Running timers have null minutes and stay out until they stop. Only an
-- owner gets the team total; staff get null.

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

revoke all on function public.dashboard_time_week() from public, anon;
grant execute on function public.dashboard_time_week() to authenticated, service_role;

notify pgrst, 'reload schema';
