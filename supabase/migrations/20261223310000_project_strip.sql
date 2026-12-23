-- The Projects strip counts tracked time against each project's estimated hours
-- and filters this week's projects without capping rows. Estimates are stored
-- in whole minutes so they compare with logged minutes without rounding drift.
-- The views read with the caller's own rights, so the same row rules apply.

alter table public.projects
  add column if not exists estimated_minutes integer
  check (estimated_minutes is null or (estimated_minutes >= 1 and estimated_minutes <= 1000000));

create or replace view public.project_time_totals
with (security_invoker = true) as
select
  tenant_id,
  project_id,
  sum(minutes)::bigint as total_minutes
from public.time_entries
where minutes is not null
  and project_id is not null
group by tenant_id, project_id;

revoke all on public.project_time_totals from public, anon, authenticated;
grant select on public.project_time_totals to authenticated;
grant all on public.project_time_totals to service_role;

create or replace view public.project_over_estimate_projects
with (security_invoker = true) as
select
  p.tenant_id,
  p.id as project_id
from public.projects p
join public.project_time_totals t
  on t.tenant_id = p.tenant_id
 and t.project_id = p.id
where p.estimated_minutes is not null
  and t.total_minutes > p.estimated_minutes;

revoke all on public.project_over_estimate_projects from public, anon, authenticated;
grant select on public.project_over_estimate_projects to authenticated;
grant all on public.project_over_estimate_projects to service_role;

-- The distinct projects with logged time between two business days, inclusive.
-- Running timers have minutes null and count for nothing.
create or replace function public.project_strip_week_projects(p_from date, p_to date)
returns table (project_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select distinct e.project_id
  from public.time_entries e
  where e.tenant_id = public.app_current_tenant_id()
    and public.app_current_role() in ('client_admin', 'client_user')
    and e.minutes is not null
    and e.project_id is not null
    and e.spent_on >= p_from
    and e.spent_on <= p_to;
$$;

revoke all on function public.project_strip_week_projects(date, date) from public, anon;
grant execute on function public.project_strip_week_projects(date, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
