-- Theme feature. tenants.theme and tenants.mode already exist from the Clients
-- page migration; these are the admin's own columns and the tenant write path.
-- The admin's pick lives on the profile and only ever affects the admin app.

alter table public.profiles
  add column theme text check (theme in ('charcoal', 'midnight', 'sand', 'forest')),
  add column mode text check (mode in ('light', 'dark'));

-- A theme change writes only theme and mode. update_tenant_settings would need
-- every business field, and a blank one clears it, so the two settings get
-- their own narrow path. Security definer because authenticated has no update
-- grant on tenants, and because a client_admin cannot insert an audit row
-- under the admin-only audit policy.
create function public.set_tenant_theme(
  p_tenant_id uuid,
  p_theme text default null,
  p_mode text default null
)
returns table (theme text, mode text)
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.tenants;
  actor uuid := auth.uid();
  actor_role text;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();

  if not public.is_praxis_admin()
     and (
       public.app_current_tenant_id() is distinct from p_tenant_id
       or actor_role <> 'client_admin'
     ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_theme is not null and p_theme not in ('charcoal', 'midnight', 'sand', 'forest') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_mode is not null and p_mode not in ('light', 'dark') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  -- The alias keeps the column names apart from the theme and mode output
  -- columns: an unqualified name here is ambiguous to plpgsql.
  update public.tenants as t set
    theme = coalesce(p_theme, t.theme),
    mode = coalesce(p_mode, t.mode),
    updated_at = now()
  where t.id = p_tenant_id
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    p_tenant_id,
    actor,
    actor_role,
    'tenant.theme_updated',
    'tenant',
    p_tenant_id,
    jsonb_build_object('theme', updated.theme, 'mode', updated.mode)
  );

  return query select updated.theme, updated.mode;
end;
$$;

revoke all on function public.set_tenant_theme(uuid, text, text) from public, anon;
grant execute on function public.set_tenant_theme(uuid, text, text)
  to authenticated, service_role;
