alter table public.payment_orders add column if not exists reference text;

create or replace function public.payment_tenant_timezone(p_tenant_id uuid)
returns text
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select nullif(btrim(timezone), '') from public.tenants where id = p_tenant_id),
    'Asia/Manila'
  );
$$;

create or replace function public.payment_reference_suffix()
returns text
language plpgsql
as $$
declare
  v_alphabet text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  v_suffix text := '';
  v_i int;
begin
  for v_i in 1..8 loop
    -- Each character comes from the 36 letters and digits. gen_random_uuid gives
    -- fresh entropy per call, so two rows made in the same moment still differ.
    v_suffix := v_suffix || substr(
      v_alphabet,
      1 + (get_byte(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'), v_i - 1) % 36),
      1
    );
  end loop;
  return v_suffix;
end;
$$;

create or replace function public.payment_reference(p_tenant_id uuid, p_when timestamptz)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_day text;
  v_ref text;
  v_tries int := 0;
begin
  v_day := to_char(coalesce(p_when, now()) at time zone public.payment_tenant_timezone(p_tenant_id), 'YYYYMMDD');
  loop
    v_ref := 'TRX-' || v_day || '-' || public.payment_reference_suffix();
    exit when not exists (select 1 from public.payment_orders where reference = v_ref);
    v_tries := v_tries + 1;
    exit when v_tries >= 5;
  end loop;
  return v_ref;
end;
$$;

create or replace function public.set_payment_order_reference()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_suffix text;
  v_day text;
begin
  if tg_op = 'INSERT' then
    if new.reference is null or new.reference !~ '^TRX-[0-9]{8}-[A-Z0-9]{8}$' then
      new.reference := public.payment_reference(
        new.tenant_id,
        coalesce(new.paid_at, new.created_at, now())
      );
    end if;
    return new;
  end if;

  if new.paid_at is distinct from old.paid_at and new.paid_at is not null then
    v_suffix := substring(old.reference from '^TRX-[0-9]{8}-([A-Z0-9]{8})$');
    if v_suffix is null then
      new.reference := public.payment_reference(new.tenant_id, new.paid_at);
    else
      v_day := to_char(new.paid_at at time zone public.payment_tenant_timezone(new.tenant_id), 'YYYYMMDD');
      new.reference := 'TRX-' || v_day || '-' || v_suffix;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists payment_orders_reference_trigger on public.payment_orders;
create trigger payment_orders_reference_trigger
  before insert or update of paid_at, reference on public.payment_orders
  for each row execute function public.set_payment_order_reference();

do $$
declare
  r record;
begin
  for r in
    select id, tenant_id, paid_at, created_at
    from public.payment_orders
    where reference is null or reference !~ '^TRX-[0-9]{8}-[A-Z0-9]{8}$'
  loop
    update public.payment_orders
    set reference = public.payment_reference(r.tenant_id, coalesce(r.paid_at, r.created_at))
    where id = r.id;
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payment_orders_reference_key'
  ) then
    alter table public.payment_orders add constraint payment_orders_reference_key unique (reference);
  end if;
end $$;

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
      'reference', v_existing.reference,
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
    'reference', v_order.reference,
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
