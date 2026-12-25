-- The Dashboard first-run checklist reads four real signals for the active
-- business in one call and stores the Hide this press on the business itself.
-- Clients are live won contacts, matching the Contacts page. Invoices are any
-- saved customer invoice. A payment key is any saved Stripe, PayMongo or Polar
-- credential row that has not been revoked. Business details need a business
-- name and a currency code. The read is security definer because
-- tenant_credentials has no client read policy; it is still limited to the
-- signed-in member's active business.

alter table public.tenants
  add column if not exists first_run_checklist_hidden_at timestamptz;

create or replace function public.dashboard_first_run_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  v_result jsonb;
begin
  if actor is null or actor_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not public.is_praxis_admin() and not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = actor_tenant
      and tm.user_id = actor
  ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'client_count', (
      select count(*)::bigint
      from public.contacts c
      where c.tenant_id = actor_tenant
        and c.lifecycle = 'won'
        and c.deleted_at is null
        and c.archived_at is null
    ),
    'invoice_count', (
      select count(*)::bigint
      from public.customer_invoices i
      where i.tenant_id = actor_tenant
    ),
    'has_payment_key', exists (
      select 1
      from public.tenant_credentials tc
      where tc.tenant_id = actor_tenant
        and tc.provider in ('stripe', 'paymongo', 'polar')
        and tc.status <> 'revoked'
        and (tc.encrypted_value is not null or tc.payload is not null)
    ),
    'business_name', t.business_name,
    'currency_code', t.currency_code,
    'hidden', t.first_run_checklist_hidden_at is not null
  )
  into v_result
  from public.tenants t
  where t.id = actor_tenant;

  if v_result is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

revoke all on function public.dashboard_first_run_summary() from public, anon;
grant execute on function public.dashboard_first_run_summary() to authenticated, service_role;

create or replace function public.hide_first_run_checklist()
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

  if not public.is_praxis_admin() and not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = actor_tenant
      and tm.user_id = actor
  ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.tenants
     set first_run_checklist_hidden_at = coalesce(first_run_checklist_hidden_at, now())
   where id = actor_tenant
  returning first_run_checklist_hidden_at into v_at;

  if v_at is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return v_at;
end;
$$;

revoke all on function public.hide_first_run_checklist() from public, anon;
grant execute on function public.hide_first_run_checklist() to authenticated, service_role;

notify pgrst, 'reload schema';
