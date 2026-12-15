-- PayMongo hosted checkout orders. Amounts are read from system_settings on the
-- server, never from the browser. Only the signed webhook marks an order paid.

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'paymongo' check (provider in ('paymongo')),
  kind text not null check (kind in ('plan_upgrade', 'slot')),
  plan text check (plan is null or plan in ('crm_system', 'full_automate')),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  provider_checkout_id text,
  provider_payment_id text,
  checkout_url text,
  paid_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'plan_upgrade' and plan is not null)
    or (kind = 'slot' and plan is null)
  )
);

create index if not exists payment_orders_tenant_created_idx
  on public.payment_orders (tenant_id, created_at desc);

create index if not exists payment_orders_pending_idx
  on public.payment_orders (tenant_id, user_id, kind, status, created_at desc);

create unique index if not exists payment_orders_provider_checkout_idx
  on public.payment_orders (provider, provider_checkout_id)
  where provider_checkout_id is not null;

alter table public.payment_orders enable row level security;

drop policy if exists payment_orders_owner_read on public.payment_orders;
create policy payment_orders_owner_read on public.payment_orders
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  );

drop policy if exists payment_orders_admin_all on public.payment_orders;
create policy payment_orders_admin_all on public.payment_orders
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.payment_orders from public, anon, authenticated;
grant select on table public.payment_orders to authenticated;
grant select, insert, update, delete on table public.payment_orders to service_role;

create or replace function public.create_payment_order(
  p_tenant_id uuid,
  p_user_id uuid,
  p_kind text,
  p_plan text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
  v_key text;
  v_raw text;
  v_amount integer;
  v_existing public.payment_orders;
  v_order public.payment_orders;
begin
  if p_tenant_id is null or p_user_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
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
    v_key := 'business_slot_price_php';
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
    v_key := 'plan_price_' || v_plan || '_php';
  else
    raise exception 'CRM_VALIDATION_FAILED:kind' using errcode = '22023';
  end if;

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
      'payment-order:' || p_tenant_id::text || ':' || p_user_id::text || ':' || p_kind || ':' || coalesce(v_plan, ''),
      0
    )
  );

  -- A pending order older than the reuse window is expired: it is marked
  -- failed and changes nothing else, so a new press can start a fresh order.
  update public.payment_orders
  set status = 'failed', failed_at = now(), updated_at = now()
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = 'paymongo'
    and kind = p_kind
    and coalesce(plan, '') = coalesce(v_plan, '')
    and status = 'pending'
    and created_at <= now() - interval '10 minutes';

  select * into v_existing
  from public.payment_orders
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = 'paymongo'
    and kind = p_kind
    and coalesce(plan, '') = coalesce(v_plan, '')
    and status = 'pending'
    and currency = 'PHP'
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
  values (p_tenant_id, p_user_id, 'paymongo', p_kind, v_plan, v_amount, 'PHP')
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

revoke all on function public.create_payment_order(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_payment_order(uuid, uuid, text, text) to service_role;

create or replace function public.fulfill_payment_order(
  p_order_id uuid,
  p_paid_amount integer,
  p_paid_currency text,
  p_checkout_id text default null,
  p_payment_id text default null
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
      'plan', v_order.plan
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
    set plan = v_order.plan, updated_at = now()
    where id = v_order.tenant_id;
  end if;

  update public.payment_orders
  set status = 'paid',
      paid_at = now(),
      failed_at = null,
      updated_at = now(),
      provider_checkout_id = coalesce(nullif(btrim(p_checkout_id), ''), provider_checkout_id),
      provider_payment_id = coalesce(nullif(btrim(p_payment_id), ''), provider_payment_id)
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
    'slot_id', v_slot_id
  );
end;
$$;

revoke all on function public.fulfill_payment_order(uuid, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.fulfill_payment_order(uuid, integer, text, text, text) to service_role;

create or replace function public.fail_payment_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  update public.payment_orders
  set status = 'failed', failed_at = now(), updated_at = now()
  where id = p_order_id
    and status = 'pending'
  returning status into v_status;

  if v_status is not null then
    return jsonb_build_object('ok', true, 'changed', true, 'status', 'failed');
  end if;

  select status into v_status
  from public.payment_orders
  where id = p_order_id;
  if v_status is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'changed', false, 'status', v_status);
end;
$$;

revoke all on function public.fail_payment_order(uuid) from public, anon, authenticated;
grant execute on function public.fail_payment_order(uuid) to service_role;

notify pgrst, 'reload schema';
