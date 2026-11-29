-- The three security-definer writes below insert their audit row themselves
-- because client roles cannot insert one under RLS. This helper is the only
-- place that turns an audit insert failure into a distinct code, so every
-- caller can preserve its transaction rollback and log one health event.
create or replace function public.audit_log_insert(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_detail jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    p_tenant_id,
    p_actor_id,
    p_actor_role,
    p_action,
    p_target_type,
    p_target_id,
    p_detail
  );
exception
  when others then
    raise exception 'CRM_AUDIT_WRITE_FAILED'
      using errcode = 'P0001', detail = SQLERRM;
end;
$$;

revoke all on function public.audit_log_insert(uuid, uuid, text, text, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.audit_log_insert(uuid, uuid, text, text, text, uuid, jsonb)
  to service_role;

create or replace function public.set_tenant_theme(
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

  perform public.audit_log_insert(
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

create or replace function public.set_tenant_contact_deleted(
  p_contact_id uuid,
  p_deleted boolean
)
returns public.contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_tenant uuid;
  updated public.contacts;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();
  actor_tenant := public.app_current_tenant_id();

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.contacts as c
     set deleted_at = case when p_deleted then now() else null end
   where c.id = p_contact_id
     and c.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.audit_log_insert(
    actor_tenant,
    actor,
    actor_role,
    case when p_deleted then 'contact.deleted' else 'contact.restored' end,
    'contact',
    updated.id,
    jsonb_build_object('name', updated.name)
  );

  return updated;
end;
$$;

revoke all on function public.set_tenant_contact_deleted(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_contact_deleted(uuid, boolean)
  to authenticated, service_role;

create or replace function public.restore_tenant_record(
  p_tenant_id uuid,
  p_record_type text,
  p_record_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  restored jsonb;
begin
  if actor is null or not public.is_praxis_admin() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.role into actor_role
  from public.profiles as p
  where p.id = actor;

  case p_record_type
    when 'contact' then
      update public.contacts
         set deleted_at = null
       where id = p_record_id
         and tenant_id = p_tenant_id
         and deleted_at is not null
      returning jsonb_build_object('name', name) into restored;
    when 'note' then
      update public.tenant_notes
         set deleted_at = null
       where id = p_record_id
         and tenant_id = p_tenant_id
         and deleted_at is not null
      returning jsonb_build_object('body', body) into restored;
    when 'appointment' then
      update public.appointments
         set deleted_at = null
       where id = p_record_id
         and tenant_id = p_tenant_id
         and deleted_at is not null
      returning jsonb_build_object('title', title) into restored;
    when 'form' then
      update public.forms
         set deleted_at = null
       where id = p_record_id
         and tenant_id = p_tenant_id
         and deleted_at is not null
      returning jsonb_build_object('name', name) into restored;
    when 'form_submission' then
      update public.form_submissions
         set deleted_at = null
       where id = p_record_id
         and tenant_id = p_tenant_id
         and deleted_at is not null
      returning jsonb_build_object('payload', payload) into restored;
    else
      raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end case;

  if restored is null then
    raise exception 'CRM_DELETED_RECORD_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.audit_log_insert(
    p_tenant_id,
    actor,
    actor_role,
    'tenant.record_restored',
    p_record_type,
    p_record_id,
    jsonb_build_object('recordType', p_record_type)
  );

  return restored;
end;
$$;

revoke all on function public.restore_tenant_record(uuid, text, uuid) from public, anon;
grant execute on function public.restore_tenant_record(uuid, text, uuid)
  to authenticated, service_role;
