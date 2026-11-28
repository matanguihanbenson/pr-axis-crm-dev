-- The client app soft deletes a contact, and the admin deleted records view
-- shows who did it from audit_log. Client users cannot insert audit rows under
-- RLS (admin only), so the delete and its audit row are written together here,
-- the same way set_tenant_theme records a client theme change.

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

  select p.role, p.tenant_id into actor_role, actor_tenant
  from public.profiles as p
  where p.id = actor;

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

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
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
