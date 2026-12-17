-- Fix the real Polar paid upgrade and add the surrounding pieces:
-- * store the Polar checkout email for the receipt and the return modal;
-- * keep a paid-period end and one scheduled downgrade on the tenant;
-- * allow any paid upgrade to be bought, not only Growth -> Agency;
-- * apply an upgrade immediately, clear a scheduled downgrade and set one month;
-- * add the receipt kind to the email template constraint.

alter table public.payment_orders
  add column if not exists customer_email text;

alter table public.tenants
  add column if not exists plan_period_end timestamptz,
  add column if not exists scheduled_plan text,
  add column if not exists scheduled_plan_at timestamptz;

alter table public.tenants
  drop constraint if exists tenants_scheduled_plan_check;

alter table public.tenants
  add constraint tenants_scheduled_plan_check
  check (scheduled_plan is null or scheduled_plan in ('starter', 'crm_system', 'full_automate'));

update public.tenants t
set plan_period_end = coalesce(
  (
    select max(o.paid_at) + interval '1 month'
    from public.payment_orders o
    where o.tenant_id = t.id
      and o.status = 'paid'
      and o.kind = 'plan_upgrade'
  ),
  coalesce(t.created_at, now()) + interval '1 month'
)
where t.plan <> 'starter'
  and t.plan_period_end is null;

alter table public.email_templates
  drop constraint if exists email_templates_kind_check;

alter table public.email_templates
  add constraint email_templates_kind_check
  check (kind in ('general', 'new_leads', 'receipt'));

drop function if exists public.create_payment_order(uuid, uuid, text, text, text);

create or replace function public.create_payment_order(
  p_tenant_id uuid,
  p_user_id uuid,
  p_kind text,
  p_plan text default null,
  p_provider text default 'paymongo'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
  v_provider text := lower(btrim(coalesce(p_provider, 'paymongo')));
  v_currency text;
  v_key text;
  v_raw text;
  v_amount integer;
  v_existing public.payment_orders;
  v_order public.payment_orders;
begin
  if p_tenant_id is null or p_user_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if v_provider not in ('paymongo', 'polar') then
    raise exception 'CRM_VALIDATION_FAILED:provider' using errcode = '22023';
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
    and status = 'active';
  if v_tenant.id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.tenant_members
    where tenant_id = p_tenant_id
      and user_id = p_user_id
      and role = 'client_admin'
  ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_kind = 'slot' then
    v_plan := null;
    v_key := case
      when v_provider = 'polar' then 'business_slot_price'
      else 'business_slot_price_php'
    end;
  elsif p_kind = 'plan_upgrade' then
    if v_plan is null or v_plan not in ('crm_system', 'full_automate') then
      raise exception 'CRM_VALIDATION_FAILED:plan' using errcode = '22023';
    end if;
    if public.plan_rank(v_plan) <= public.plan_rank(v_tenant.plan) then
      raise exception 'CRM_PAYMENT_NOT_UPGRADE' using errcode = 'P0001';
    end if;
    v_key := case
      when v_provider = 'polar' then 'plan_price_' || v_plan
      else 'plan_price_' || v_plan || '_php'
    end;
  else
    raise exception 'CRM_VALIDATION_FAILED:kind' using errcode = '22023';
  end if;

  v_currency := case when v_provider = 'polar' then 'USD' else 'PHP' end;

  select value into v_raw
  from public.system_settings
  where key = v_key;
  if v_raw is null or btrim(v_raw) !~ '^[0-9]+$' then
    raise exception 'CRM_PAYMENT_PRICE_MISSING:%', v_key using errcode = 'P0001';
  end if;
  v_amount := btrim(v_raw)::integer;
  if v_amount <= 0 then
    raise exception 'CRM_PAYMENT_PRICE_MISSING:%', v_key using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'payment-order:' || p_tenant_id::text || ':' || p_user_id::text || ':' || v_provider || ':' || p_kind || ':' || coalesce(v_plan, ''),
      0
    )
  );

  update public.payment_orders
  set status = 'failed', failed_at = now(), updated_at = now()
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = v_provider
    and kind = p_kind
    and coalesce(plan, '') = coalesce(v_plan, '')
    and status = 'pending'
    and created_at <= now() - interval '10 minutes';

  select * into v_existing
  from public.payment_orders
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = v_provider
    and kind = p_kind
    and coalesce(plan, '') = coalesce(v_plan, '')
    and status = 'pending'
    and currency = v_currency
    and created_at > now() - interval '10 minutes'
  order by created_at desc
  limit 1;

  if v_existing.id is not null then
    return jsonb_build_object(
      'id', v_existing.id,
      'tenant_id', v_existing.tenant_id,
      'user_id', v_existing.user_id,
      'provider', v_existing.provider,
      'kind', v_existing.kind,
      'plan', v_existing.plan,
      'amount_cents', v_existing.amount_cents,
      'currency', v_existing.currency,
      'status', v_existing.status,
      'provider_checkout_id', v_existing.provider_checkout_id,
      'provider_payment_id', v_existing.provider_payment_id,
      'checkout_url', v_existing.checkout_url,
      'paid_at', v_existing.paid_at,
      'failed_at', v_existing.failed_at,
      'created_at', v_existing.created_at,
      'reused', true
    );
  end if;

  insert into public.payment_orders (
    tenant_id, user_id, provider, kind, plan, amount_cents, currency
  )
  values (p_tenant_id, p_user_id, v_provider, p_kind, v_plan, v_amount, v_currency)
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'tenant_id', v_order.tenant_id,
    'user_id', v_order.user_id,
    'provider', v_order.provider,
    'kind', v_order.kind,
    'plan', v_order.plan,
    'amount_cents', v_order.amount_cents,
    'currency', v_order.currency,
    'status', v_order.status,
    'provider_checkout_id', v_order.provider_checkout_id,
    'provider_payment_id', v_order.provider_payment_id,
    'checkout_url', v_order.checkout_url,
    'paid_at', v_order.paid_at,
    'failed_at', v_order.failed_at,
    'created_at', v_order.created_at,
    'reused', false
  );
end;
$$;

revoke all on function public.create_payment_order(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_payment_order(uuid, uuid, text, text, text) to service_role;

drop function if exists public.fulfill_payment_order(uuid, integer, text, text, text);

create or replace function public.fulfill_payment_order(
  p_order_id uuid,
  p_paid_amount integer,
  p_paid_currency text,
  p_checkout_id text default null,
  p_payment_id text default null,
  p_customer_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders;
  v_price integer;
  v_monthly integer;
  v_slot_id uuid;
  v_entitlement_id uuid;
  v_granted boolean := false;
begin
  select * into v_order
  from public.payment_orders
  where id = p_order_id
  for update;
  if v_order.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'status', 'paid',
      'kind', v_order.kind,
      'plan', v_order.plan,
      'module_code', v_order.module_code,
      'granted', false
    );
  end if;

  if p_paid_amount is null
    or p_paid_amount <> v_order.amount_cents
    or upper(coalesce(p_paid_currency, '')) <> v_order.currency then
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;

  if v_order.kind = 'slot' then
    v_price := public.business_setting_int('business_slot_price');
    v_monthly := public.business_setting_int('business_slot_monthly');
    insert into public.business_slots (user_id, request_key, price_cents, monthly_cents)
    values (v_order.user_id, v_order.id, v_price, v_monthly)
    on conflict (user_id, request_key) do nothing;
    select id into v_slot_id
    from public.business_slots
    where user_id = v_order.user_id
      and request_key = v_order.id;
  elsif v_order.kind = 'plan_upgrade' then
    if v_order.plan is null then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    update public.tenants
    set plan = v_order.plan,
        plan_period_end = now() + interval '1 month',
        scheduled_plan = null,
        scheduled_plan_at = null,
        updated_at = now()
    where id = v_order.tenant_id;
  elsif v_order.kind = 'module_purchase' then
    if v_order.module_code is null then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    insert into public.module_entitlements (
      tenant_id, module_code, payment_order_id, billing, paid_at, amount_cents, currency
    )
    values (
      v_order.tenant_id,
      v_order.module_code,
      v_order.id,
      coalesce(v_order.billing, 'once'),
      now(),
      v_order.amount_cents,
      v_order.currency
    )
    on conflict (tenant_id, module_code) do nothing
    returning id into v_entitlement_id;

    v_granted := v_entitlement_id is not null;
    if not v_granted then
      select id into v_entitlement_id
      from public.module_entitlements
      where tenant_id = v_order.tenant_id
        and module_code = v_order.module_code;
    end if;
  end if;

  update public.payment_orders
  set status = 'paid',
      paid_at = now(),
      failed_at = null,
      updated_at = now(),
      provider_checkout_id = coalesce(nullif(btrim(p_checkout_id), ''), provider_checkout_id),
      provider_payment_id = coalesce(nullif(btrim(p_payment_id), ''), provider_payment_id),
      customer_email = coalesce(nullif(btrim(p_customer_email), ''), customer_email)
  where id = v_order.id;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    v_order.tenant_id,
    v_order.user_id,
    'client_admin',
    'tenant.payment_paid',
    'payment_order',
    v_order.id,
    jsonb_build_object(
      'provider', v_order.provider,
      'kind', v_order.kind,
      'plan', v_order.plan,
      'module_code', v_order.module_code,
      'billing', v_order.billing,
      'entitlement_id', v_entitlement_id,
      'granted', v_granted,
      'amount_cents', v_order.amount_cents,
      'currency', v_order.currency,
      'provider_checkout_id', coalesce(nullif(btrim(p_checkout_id), ''), v_order.provider_checkout_id),
      'provider_payment_id', nullif(btrim(p_payment_id), ''),
      'slot_id', v_slot_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'status', 'paid',
    'kind', v_order.kind,
    'plan', v_order.plan,
    'module_code', v_order.module_code,
    'granted', v_granted,
    'slot_id', v_slot_id
  );
end;
$$;

revoke all on function public.fulfill_payment_order(uuid, integer, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.fulfill_payment_order(uuid, integer, text, text, text, text)
  to service_role;

create or replace function public.schedule_plan_downgrade(
  p_tenant_id uuid,
  p_plan text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_target text := lower(btrim(coalesce(p_plan, '')));
  v_order_end timestamptz;
  v_period_end timestamptz;
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
    and status = 'active'
  for update;
  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_target not in ('starter', 'crm_system', 'full_automate') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_plan');
  end if;

  if public.plan_rank(v_target) >= public.plan_rank(v_tenant.plan) then
    return jsonb_build_object('ok', false, 'reason', 'not_downgrade');
  end if;

  select max(o.paid_at) + interval '1 month' into v_order_end
  from public.payment_orders o
  where o.tenant_id = p_tenant_id
    and o.status = 'paid'
    and o.kind = 'plan_upgrade';

  v_period_end := coalesce(v_tenant.plan_period_end, v_order_end, now() + interval '1 month');

  update public.tenants
  set scheduled_plan = v_target,
      scheduled_plan_at = v_period_end,
      plan_period_end = v_period_end,
      updated_at = now()
  where id = p_tenant_id;

  return jsonb_build_object(
    'ok', true,
    'from_plan', v_tenant.plan,
    'to_plan', v_target,
    'effective_at', v_period_end,
    'period_end', v_period_end
  );
end;
$$;

revoke all on function public.schedule_plan_downgrade(uuid, text) from public, anon, authenticated;
grant execute on function public.schedule_plan_downgrade(uuid, text) to service_role;

notify pgrst, 'reload schema';
