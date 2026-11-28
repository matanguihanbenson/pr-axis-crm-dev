-- Admin actions, phase 3 (pr-axis-crm-admin-actions-spec.md §4.4.2, §4.4.5, §9).
-- Run after 20261128000300_admin_actions_users_automations.sql.
--
-- Two operations have to be one transaction, and PostgREST cannot span
-- several statements, so each is a function here. Both are service-role only:
-- they rewrite or hard-delete another tenant's rows, and the caller checks
-- that the admin is a praxis_admin before calling.

create or replace function public.merge_tenant_contacts(
  p_tenant_id uuid,
  p_primary_contact_id uuid,
  p_duplicate_contact_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  moved_messages integer;
  moved_appointments integer;
  moved_submissions integer;
begin
  if p_primary_contact_id = p_duplicate_contact_id then
    raise exception 'CRM_MERGE_SAME_CONTACT' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.contacts
    where id = p_primary_contact_id and tenant_id = p_tenant_id
  ) or not exists (
    select 1 from public.contacts
    where id = p_duplicate_contact_id and tenant_id = p_tenant_id
  ) then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.messages
     set contact_id = p_primary_contact_id
   where tenant_id = p_tenant_id and contact_id = p_duplicate_contact_id;
  get diagnostics moved_messages = row_count;

  update public.appointments
     set contact_id = p_primary_contact_id
   where tenant_id = p_tenant_id and contact_id = p_duplicate_contact_id;
  get diagnostics moved_appointments = row_count;

  update public.form_submissions
     set contact_id = p_primary_contact_id
   where tenant_id = p_tenant_id and contact_id = p_duplicate_contact_id;
  get diagnostics moved_submissions = row_count;

  -- Soft delete, per §5: the merge can be undone, but restoring the duplicate
  -- does not move the messages and appointments back.
  update public.contacts
     set deleted_at = now(), updated_at = now()
   where id = p_duplicate_contact_id and tenant_id = p_tenant_id;

  return jsonb_build_object(
    'messages', moved_messages,
    'appointments', moved_appointments,
    'form_submissions', moved_submissions
  );
end;
$$;

revoke all on function public.merge_tenant_contacts(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.merge_tenant_contacts(uuid, uuid, uuid) to service_role;

-- A privacy request, per §4.4.5: a hard delete, including rows already
-- soft-deleted for that contact, because the law requires the data gone.
create or replace function public.delete_tenant_customer_data(
  p_tenant_id uuid,
  p_contact_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  removed_messages integer;
  removed_appointments integer;
  removed_submissions integer;
  removed_contacts integer;
begin
  delete from public.messages
   where tenant_id = p_tenant_id and contact_id = p_contact_id;
  get diagnostics removed_messages = row_count;

  delete from public.appointments
   where tenant_id = p_tenant_id and contact_id = p_contact_id;
  get diagnostics removed_appointments = row_count;

  delete from public.form_submissions
   where tenant_id = p_tenant_id and contact_id = p_contact_id;
  get diagnostics removed_submissions = row_count;

  delete from public.contacts
   where tenant_id = p_tenant_id and id = p_contact_id;
  get diagnostics removed_contacts = row_count;

  if removed_contacts = 0 then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'messages', removed_messages,
    'appointments', removed_appointments,
    'form_submissions', removed_submissions
  );
end;
$$;

revoke all on function public.delete_tenant_customer_data(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_tenant_customer_data(uuid, uuid) to service_role;
