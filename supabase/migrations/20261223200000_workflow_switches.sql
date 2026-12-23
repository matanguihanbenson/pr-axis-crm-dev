-- Per-workflow switches for the built-in automation workflows. A key that is
-- missing means the workflow is on, so a new registry workflow needs no data
-- change. Shared with tenants.workflows_paused, which remains the master switch.
alter table public.tenants
  add column if not exists workflow_switches jsonb not null default '{}'::jsonb;

alter table public.tenants
  drop constraint if exists tenants_workflow_switches_object;

alter table public.tenants
  add constraint tenants_workflow_switches_object
  check (jsonb_typeof(workflow_switches) = 'object');

-- One row per workflow: the newest run for the workflow cards. Security invoker
-- keeps workflow_runs RLS in force; the tenant id filter scopes the read too.
create or replace function public.latest_workflow_runs(p_tenant_id uuid)
returns setof public.workflow_runs
language sql
stable
security invoker
set search_path = public
as $$
  select distinct on (workflow) *
  from public.workflow_runs
  where tenant_id = p_tenant_id
  order by workflow, created_at desc;
$$;

revoke all on function public.latest_workflow_runs(uuid) from public, anon;
grant execute on function public.latest_workflow_runs(uuid) to authenticated, service_role;
