alter table public.tenants add column appointment_template_applied_at timestamptz;

create function public.apply_appointment_template(p_tenant_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  applied timestamptz;
  lifecycle text;
begin
  select appointment_template_applied_at,status into applied,lifecycle
    from public.tenants where id=p_tenant_id for update;
  if not found then raise exception 'Tenant does not exist.'; end if;
  if applied is not null then return; end if;
  if lifecycle not in ('onboarding','ready_for_review') then
    raise exception 'Select a template during onboarding.';
  end if;
  if not exists (select 1 from public.onboarding_progress where tenant_id=p_tenant_id
    and step='business' and data->>'template'='appointment') then
    raise exception 'Select the appointment template first.';
  end if;

  insert into public.tenant_modules(tenant_id,module_id,enabled)
    select p_tenant_id,id,true from unnest(array['core_crm','appointment','booking_page']) id
    on conflict(tenant_id,module_id) do update set enabled=true;
  update public.tenant_modules set enabled=false where tenant_id=p_tenant_id
    and module_id not in ('core_crm','appointment','booking_page');
  insert into public.tenant_module_features(tenant_id,module_id,feature_id,enabled)
    values(p_tenant_id,'appointment','booking_confirmation',false)
    on conflict(tenant_id,module_id,feature_id) do update set enabled=false;

  -- Existing stage names and booking settings may already have been customized during setup.
  update public.tenants set appointment_template_applied_at=now()
    where id=p_tenant_id;
end $$;
revoke all on function public.apply_appointment_template(uuid) from public,anon,authenticated;
grant execute on function public.apply_appointment_template(uuid) to service_role;
