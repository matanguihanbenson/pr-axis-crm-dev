-- The admin deleted records restore clears deleted_at and writes its audit row
-- together, so a restore can never succeed without a trail. The client contact
-- restore does the same in set_tenant_contact_deleted. The actor comes from the
-- admin's own session; the function refuses anyone who is not a pr-axis admin.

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

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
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
