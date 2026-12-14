-- Deleting a tenant cascades to its opportunities, and the before-delete
-- trigger tried to archive each one after the tenant row was already gone, so
-- the foreign key refused the insert and the whole delete failed. An archive
-- row has no meaning once its tenant is gone, and the cascade removes it too.
create or replace function public.archive_opportunity_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.contacts;
  v_stage text;
begin
  if not exists (select 1 from public.tenants where id = old.tenant_id) then
    return old;
  end if;

  select * into v_contact from public.contacts where id = old.contact_id;
  select name into v_stage from public.pipeline_stages where id = old.stage_id;

  insert into public.opportunity_archive (
    tenant_id, opportunity_id, contact_id, contact_name, contact_lifecycle,
    pipeline_id, stage_id, stage_name, title, value_amount, value_currency_code,
    expected_close_date, archived_by, archived_by_role, row
  )
  values (
    old.tenant_id, old.id, old.contact_id, v_contact.name, v_contact.lifecycle,
    old.pipeline_id, old.stage_id, v_stage, old.title, old.value_amount,
    old.value_currency_code, old.expected_close_date, auth.uid(),
    public.app_current_role(), to_jsonb(old)
  );

  return old;
end
$$;
