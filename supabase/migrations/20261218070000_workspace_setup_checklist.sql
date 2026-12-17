-- Per-user, per-business dismissal for the Dashboard workspace checklist.
-- A row in tenant_members already belongs to one login and one business, so
-- the dismissal follows the person when they switch businesses and never
-- hides the checklist for another member of the same business.

alter table public.tenant_members
  add column if not exists setup_checklist_dismissed_at timestamptz;

create or replace function public.dismiss_workspace_setup()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  v_at timestamptz;
begin
  if actor is null or actor_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.tenant_members
     set setup_checklist_dismissed_at = coalesce(setup_checklist_dismissed_at, now())
   where user_id = actor
     and tenant_id = actor_tenant
  returning setup_checklist_dismissed_at into v_at;

  if v_at is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return v_at;
end;
$$;

revoke all on function public.dismiss_workspace_setup() from public, anon;
grant execute on function public.dismiss_workspace_setup() to authenticated, service_role;

notify pgrst, 'reload schema';
