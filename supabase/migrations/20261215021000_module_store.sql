-- Module store. Products live in module_products, one row per module code, with
-- prices in whole cents read only on the server. A paid module order grants an
-- entitlement row on the paid webhook through fulfill_payment_order; one row per
-- account and module. Entitlements are never deleted by a plan change.

create table if not exists public.module_products (
  code text primary key,
  name text not null,
  description text not null,
  price_once_cents integer,
  price_monthly_cents integer,
  never_one_time boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint module_products_code_check check (code ~ '^[a-z0-9_]+$'),
  constraint module_products_once_price_check
    check (price_once_cents is null or price_once_cents > 0),
  constraint module_products_monthly_price_check
    check (price_monthly_cents is null or price_monthly_cents > 0),
  constraint module_products_running_cost_check
    check (not never_one_time or price_once_cents is null)
);

alter table public.module_products enable row level security;

drop policy if exists module_products_admin_all on public.module_products;
create policy module_products_admin_all on public.module_products
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.module_products from public, anon, authenticated;
grant select, insert, update, delete on table public.module_products to service_role;

insert into public.module_products (
  code, name, description, price_once_cents, price_monthly_cents, never_one_time, active, sort_order
)
values
  (
    'payment_link', 'Payment links',
    'Creates a payment link for a quote or invoice so a customer can pay online.',
    2400, 1200, false, true, 1
  ),
  (
    'extra_workflow_pack', 'Extra workflow pack',
    'Adds three more automations to your account.',
    3900, 1900, false, true, 2
  ),
  (
    'extra_channel', 'Additional messaging channel',
    'Adds WhatsApp or Messenger to instant replies and follow-ups.',
    2900, 1500, false, true, 3
  ),
  (
    'extra_pipeline', 'Additional pipelines',
    'Adds up to five more pipeline boards, six in total.',
    1900, 900, false, true, 4
  ),
  (
    'ai', 'AI assistant',
    'Uses AI to answer and draft replies for your business.',
    null, 2900, true, true, 5
  ),
  (
    'sms', 'SMS messages',
    'Sends and receives text messages with your customers.',
    null, 1900, true, true, 6
  )
on conflict (code) do nothing;

create table if not exists public.module_entitlements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  module_code text not null,
  payment_order_id uuid references public.payment_orders (id) on delete set null,
  billing text not null default 'once',
  amount_cents integer not null,
  currency text not null default 'USD',
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint module_entitlements_billing_check check (billing in ('once', 'month')),
  constraint module_entitlements_amount_check check (amount_cents > 0),
  constraint module_entitlements_currency_check check (currency ~ '^[A-Z]{3}$'),
  unique (tenant_id, module_code)
);

alter table public.module_entitlements enable row level security;

drop policy if exists module_entitlements_tenant_read on public.module_entitlements;
create policy module_entitlements_tenant_read on public.module_entitlements
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists module_entitlements_admin_all on public.module_entitlements;
create policy module_entitlements_admin_all on public.module_entitlements
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.module_entitlements from public, anon, authenticated;
grant select on table public.module_entitlements to authenticated;
grant select, insert, update, delete on table public.module_entitlements to service_role;

alter table public.payment_orders
  add column if not exists module_code text,
  add column if not exists billing text;

alter table public.payment_orders drop constraint if exists payment_orders_kind_check;
alter table public.payment_orders
  add constraint payment_orders_kind_check
  check (kind in ('plan_upgrade', 'slot', 'module_purchase'));

alter table public.payment_orders drop constraint if exists payment_orders_plan_check;
alter table public.payment_orders
  add constraint payment_orders_plan_check
  check (plan is null or plan in ('crm_system', 'full_automate'));

alter table public.payment_orders drop constraint if exists payment_orders_billing_check;
alter table public.payment_orders
  add constraint payment_orders_billing_check
  check (billing is null or billing in ('once', 'month'));

alter table public.payment_orders drop constraint if exists payment_orders_check;
alter table public.payment_orders
  add constraint payment_orders_check
  check (
    (kind = 'plan_upgrade' and plan is not null and module_code is null and billing is null)
    or (kind = 'slot' and plan is null and module_code is null and billing is null)
    or (kind = 'module_purchase' and plan is null and module_code is not null and billing in ('once', 'month'))
  );

create unique index if not exists payment_orders_pending_module_idx
  on public.payment_orders (tenant_id, user_id, provider, module_code, billing)
  where kind = 'module_purchase' and status = 'pending';

create or replace function public.create_module_payment_order(
  p_tenant_id uuid,
  p_user_id uuid,
  p_provider text,
  p_module_code text,
  p_billing text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_provider text := lower(btrim(coalesce(p_provider, 'polar')));
  v_code text := lower(btrim(coalesce(p_module_code, '')));
  v_billing text := lower(btrim(coalesce(p_billing, '')));
  v_product public.module_products;
  v_amount integer;
  v_existing public.payment_orders;
  v_order public.payment_orders;
begin
  if p_tenant_id is null or p_user_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_provider <> 'polar' then
    raise exception 'CRM_MODULE_PROVIDER_UNSUPPORTED' using errcode = 'P0001';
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

  select * into v_product
  from public.module_products
  where code = v_code
    and active = true;
  if v_product.code is null then
    raise exception 'CRM_MODULE_NOT_SELLABLE' using errcode = 'P0001';
  end if;

  if v_billing not in ('once', 'month') then
    raise exception 'CRM_VALIDATION_FAILED:billing' using errcode = '22023';
  end if;
  if v_billing = 'once' and v_product.never_one_time then
    raise exception 'CRM_MODULE_ONE_TIME_REFUSED' using errcode = 'P0001';
  end if;

  v_amount := case when v_billing = 'once' then v_product.price_once_cents else v_product.price_monthly_cents end;
  if v_amount is null or v_amount <= 0 then
    raise exception 'CRM_MODULE_PRICE_MISSING:%', v_code using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.module_entitlements
    where tenant_id = p_tenant_id
      and module_code = v_code
  ) then
    raise exception 'CRM_MODULE_ALREADY_OWNED' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'payment-order:' || p_tenant_id::text || ':' || p_user_id::text || ':' || v_provider || ':module_purchase:' || v_code || ':' || v_billing,
      0
    )
  );

  update public.payment_orders
  set status = 'failed', failed_at = now(), updated_at = now()
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = v_provider
    and kind = 'module_purchase'
    and module_code = v_code
    and billing = v_billing
    and status = 'pending'
    and created_at <= now() - interval '10 minutes';

  select * into v_existing
  from public.payment_orders
  where tenant_id = p_tenant_id
    and user_id = p_user_id
    and provider = v_provider
    and kind = 'module_purchase'
    and module_code = v_code
    and billing = v_billing
    and status = 'pending'
    and currency = 'USD'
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
      'module_code', v_existing.module_code,
      'billing', v_existing.billing,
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
    tenant_id, user_id, provider, kind, plan, module_code, billing, amount_cents, currency
  )
  values (p_tenant_id, p_user_id, v_provider, 'module_purchase', null, v_code, v_billing, v_amount, 'USD')
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'tenant_id', v_order.tenant_id,
    'user_id', v_order.user_id,
    'provider', v_order.provider,
    'kind', v_order.kind,
    'plan', v_order.plan,
    'module_code', v_order.module_code,
    'billing', v_order.billing,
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

revoke all on function public.create_module_payment_order(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_module_payment_order(uuid, uuid, text, text, text)
  to service_role;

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
    set plan = v_order.plan, updated_at = now()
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

revoke all on function public.fulfill_payment_order(uuid, integer, text, text, text)
  from public, anon, authenticated;
grant execute on function public.fulfill_payment_order(uuid, integer, text, text, text)
  to service_role;

notify pgrst, 'reload schema';
