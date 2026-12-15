-- Polar as a second hosted-checkout provider. The method switches live in
-- system_settings and are read at runtime; Polar starts on and PayMongo starts
-- off. Only the signed webhook marks an order paid, through the same
-- fulfill_payment_order function PayMongo uses.

alter table public.payment_orders
  drop constraint if exists payment_orders_provider_check;

alter table public.payment_orders
  add constraint payment_orders_provider_check
  check (provider in ('paymongo', 'polar'));

insert into public.system_settings (key, value)
values
  ('payment_method_paymongo_enabled', 'false'),
  ('payment_method_polar_enabled', 'true')
on conflict (key) do nothing;

drop function if exists public.create_payment_order(uuid, uuid, text, text);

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
    if v_tenant.plan = v_plan then
      raise exception 'CRM_PAYMENT_NOT_UPGRADE' using errcode = 'P0001';
    end if;
    if v_tenant.plan <> 'crm_system' or v_plan <> 'full_automate' then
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

  -- A pending order older than the reuse window is expired: it is marked
  -- failed and changes nothing else, so a new press can start a fresh order.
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

notify pgrst, 'reload schema';
