-- Reset all client data (admin actions spec §4.4.6). One transaction, so a
-- failure leaves the tenant's data untouched. Service role only: the admin
-- action is the only caller, and it records the audit row itself.
create or replace function public.reset_tenant_data(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  removed_contacts bigint;
  removed_messages bigint;
  removed_appointments bigint;
  removed_forms bigint;
  removed_submissions bigint;
  removed_runs bigint;
begin
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  delete from public.workflow_runs where tenant_id = p_tenant_id;
  get diagnostics removed_runs = row_count;

  delete from public.form_submissions where tenant_id = p_tenant_id;
  get diagnostics removed_submissions = row_count;

  delete from public.forms where tenant_id = p_tenant_id;
  get diagnostics removed_forms = row_count;

  delete from public.appointments where tenant_id = p_tenant_id;
  get diagnostics removed_appointments = row_count;

  delete from public.messages where tenant_id = p_tenant_id;
  get diagnostics removed_messages = row_count;

  delete from public.contacts where tenant_id = p_tenant_id;
  get diagnostics removed_contacts = row_count;

  return jsonb_build_object(
    'contacts', removed_contacts,
    'messages', removed_messages,
    'appointments', removed_appointments,
    'forms', removed_forms,
    'form_submissions', removed_submissions,
    'workflow_runs', removed_runs
  );
end;
$$;

revoke all on function public.reset_tenant_data(uuid) from public, anon, authenticated;
grant execute on function public.reset_tenant_data(uuid) to service_role;
