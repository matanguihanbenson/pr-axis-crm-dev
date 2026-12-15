-- Payment fee rates and subscription lifecycle history.
--
-- Fee rates are server settings, never guessed in code. The real Polar USD
-- card fee is seeded here: 5 percent and $0.50 per charge. The PHP keys are
-- reserved for PayMongo and are not seeded until a real PHP rate is known.
--
-- Subscription history stores one row per lifecycle event with the account,
-- plan, amount when there is one and event time. A unique provider event key
-- makes a webhook replay a no-op. Store purchases stay in module_entitlements
-- and feed the same admin read function.

insert into public.system_settings (key, value)
values
  ('payment_fee_percent_usd', '5'),
  ('payment_fee_fixed_usd', '50')
on conflict (key) do nothing;

create table if not exists public.subscription_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null,
  plan text,
  amount_cents integer,
  currency text,
  occurred_at timestamptz not null default now(),
  provider text not null default 'polar',
  event_key text not null,
  created_at timestamptz not null default now(),
  constraint subscription_history_kind_check
    check (kind in ('renewal', 'cancellation', 'revocation', 'failed_retry', 'grace_recovery')),
  constraint subscription_history_plan_check
    check (plan is null or plan in ('starter', 'crm_system', 'full_automate')),
  constraint subscription_history_amount_check
    check (amount_cents is null or amount_cents > 0),
  constraint subscription_history_currency_check
    check (currency is null or currency ~ '^[A-Z]{3}$'),
  constraint subscription_history_amount_pair_check
    check ((amount_cents is null) = (currency is null)),
  constraint subscription_history_provider_event_key_key
    unique (provider, event_key)
);

create index if not exists subscription_history_kind_time_idx
  on public.subscription_history (kind, occurred_at);

create index if not exists subscription_history_tenant_time_idx
  on public.subscription_history (tenant_id, occurred_at);

alter table public.subscription_history enable row level security;

drop policy if exists subscription_history_admin_select on public.subscription_history;
create policy subscription_history_admin_select
  on public.subscription_history
  for select
  to authenticated
  using (public.is_praxis_admin());

revoke all on public.subscription_history from public, anon, authenticated;
grant select, insert, update, delete on public.subscription_history to service_role;

-- restore_payment_grace now also reports the state before the restore so the
-- webhook can record a grace recovery only when the account was in grace.
create or replace function public.restore_payment_grace(
  p_tenant_id uuid,
  p_plan text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_target text := nullif(btrim(coalesce(p_plan, '')), '');
  v_restored text;
  v_previous text;
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_target is not null and public.plan_rank(v_target) < 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_plan');
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
  for update;

  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_tenant.payment_state = 'current' then
    return jsonb_build_object(
      'ok', true,
      'changed', false,
      'state', 'current',
      'previous_state', 'current',
      'plan', v_tenant.plan
    );
  end if;

  v_previous := v_tenant.payment_state;
  v_restored := coalesce(v_target, v_tenant.payment_restore_plan, v_tenant.plan);
  if public.plan_rank(v_restored) < 0 then
    v_restored := v_tenant.plan;
  end if;

  update public.tenants
  set plan = v_restored,
      payment_state = 'current',
      payment_failed_at = null,
      payment_grace_ends_at = null,
      payment_restore_plan = null,
      updated_at = now()
  where id = p_tenant_id;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'state', 'current',
    'previous_state', v_previous,
    'plan', v_restored
  );
end;
$$;

revoke all on function public.restore_payment_grace(uuid, text) from public, anon, authenticated;
grant execute on function public.restore_payment_grace(uuid, text) to service_role;

-- A paid plan order restores grace through this trigger. Save one grace
-- recovery row here before the state changes, keyed by the order id so a
-- repeated trigger or webhook writes nothing twice.
create or replace function public.payment_order_paid_restore_grace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
  v_plan text;
begin
  if new.status = 'paid'
     and old.status is distinct from 'paid'
     and new.kind = 'plan_upgrade' then
    select payment_state into v_state
    from public.tenants
    where id = new.tenant_id;

    perform public.restore_payment_grace(new.tenant_id, new.plan);

    if v_state = 'grace' then
      select coalesce(new.plan, plan) into v_plan
      from public.tenants
      where id = new.tenant_id;
      insert into public.subscription_history (
        tenant_id,
        kind,
        plan,
        amount_cents,
        currency,
        occurred_at,
        provider,
        event_key
      )
      values (
        new.tenant_id,
        'grace_recovery',
        v_plan,
        new.amount_cents,
        upper(new.currency),
        coalesce(new.paid_at, now()),
        lower(coalesce(nullif(new.provider, ''), 'polar')),
        'grace_recovery:' || lower(coalesce(nullif(new.provider, ''), 'polar')) || ':order:' || new.id::text
      )
      on conflict (provider, event_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.payment_order_paid_restore_grace() from public, anon, authenticated;

drop trigger if exists payment_orders_paid_restore_grace on public.payment_orders;
create trigger payment_orders_paid_restore_grace
after update of status on public.payment_orders
for each row execute function public.payment_order_paid_restore_grace();

create or replace function public.record_subscription_history(
  p_tenant_id uuid,
  p_kind text,
  p_plan text default null,
  p_amount_cents integer default null,
  p_currency text default null,
  p_occurred_at timestamptz default null,
  p_provider text default 'polar',
  p_event_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_kind text := lower(btrim(coalesce(p_kind, '')));
  v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
  v_currency text := nullif(upper(btrim(coalesce(p_currency, ''))), '');
  v_amount integer := p_amount_cents;
  v_provider text := lower(coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'polar'));
  v_key text := nullif(btrim(coalesce(p_event_key, '')), '');
  v_id uuid;
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'tenant_not_found');
  end if;
  if v_kind not in ('renewal', 'cancellation', 'revocation', 'failed_retry', 'grace_recovery') then
    raise exception 'CRM_VALIDATION_FAILED: kind' using errcode = 'P0001';
  end if;
  if v_key is null then
    return jsonb_build_object('ok', false, 'reason', 'missing_event_key');
  end if;

  if v_amount is not null and v_amount <= 0 then
    v_amount := null;
  end if;
  if v_amount is null then
    v_currency := null;
  elsif v_currency is null or v_currency !~ '^[A-Z]{3}$' then
    raise exception 'CRM_VALIDATION_FAILED: currency' using errcode = 'P0001';
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null;
  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'tenant_not_found');
  end if;

  if v_plan is null or v_plan not in ('starter', 'crm_system', 'full_automate') then
    v_plan := v_tenant.plan;
  end if;

  insert into public.subscription_history (
    tenant_id,
    kind,
    plan,
    amount_cents,
    currency,
    occurred_at,
    provider,
    event_key
  )
  values (
    p_tenant_id,
    v_kind,
    v_plan,
    v_amount,
    v_currency,
    coalesce(p_occurred_at, now()),
    v_provider,
    v_key
  )
  on conflict (provider, event_key) do nothing
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'inserted', v_id is not null,
    'id', v_id
  );
end;
$$;

revoke all on function public.record_subscription_history(
  uuid, text, text, integer, text, timestamptz, text, text
) from public, anon, authenticated;
grant execute on function public.record_subscription_history(
  uuid, text, text, integer, text, timestamptz, text, text
) to service_role;

-- Counts and money only for one history kind in a half-open time range.
create or replace function public.subscription_history_summary(
  p_kind text,
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_amounts jsonb := '{}'::jsonb;
  v_plans jsonb := '{}'::jsonb;
begin
  if p_kind = 'store_purchase' then
    select count(*)
    into v_count
    from public.module_entitlements
    where paid_at >= p_from and paid_at < p_to;

    select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
    into v_amounts
    from (
      select upper(currency) as currency, sum(amount_cents) as total
      from public.module_entitlements
      where paid_at >= p_from and paid_at < p_to
        and currency is not null
      group by upper(currency)
    ) rows;

    select coalesce(jsonb_object_agg(plan, total), '{}'::jsonb)
    into v_plans
    from (
      select t.plan as plan, count(*) as total
      from public.module_entitlements e
      join public.tenants t on t.id = e.tenant_id
      where e.paid_at >= p_from and e.paid_at < p_to
      group by t.plan
    ) rows;
  else
    select count(*)
    into v_count
    from public.subscription_history
    where kind = p_kind
      and occurred_at >= p_from and occurred_at < p_to;

    select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
    into v_amounts
    from (
      select upper(currency) as currency, sum(amount_cents) as total
      from public.subscription_history
      where kind = p_kind
        and occurred_at >= p_from and occurred_at < p_to
        and currency is not null
      group by upper(currency)
    ) rows;

    select coalesce(jsonb_object_agg(plan, total), '{}'::jsonb)
    into v_plans
    from (
      select coalesce(plan, 'unknown') as plan, count(*) as total
      from public.subscription_history
      where kind = p_kind
        and occurred_at >= p_from and occurred_at < p_to
      group by coalesce(plan, 'unknown')
    ) rows;
  end if;

  return jsonb_build_object(
    'kind', p_kind,
    'count', v_count,
    'amounts', v_amounts,
    'plans', v_plans
  );
end;
$$;

revoke all on function public.subscription_history_summary(text, timestamptz, timestamptz)
  from public, anon, authenticated;

create or replace function public.admin_subscription_history(
  p_kind text,
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_kind text := lower(btrim(coalesce(p_kind, 'all')));
  v_kinds constant text[] := array[
    'renewal',
    'cancellation',
    'revocation',
    'failed_retry',
    'grace_recovery',
    'store_purchase'
  ];
  v_entry text;
  v_result jsonb;
begin
  if not public.is_praxis_admin() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'CRM_VALIDATION_FAILED: range' using errcode = 'P0001';
  end if;
  if v_kind <> 'all' and not (v_kind = any(v_kinds)) then
    raise exception 'CRM_VALIDATION_FAILED: kind' using errcode = 'P0001';
  end if;

  if v_kind = 'all' then
    v_result := jsonb_build_object(
      'kind', 'all',
      'from', p_from,
      'to', p_to,
      'kinds', '{}'::jsonb
    );
    foreach v_entry in array v_kinds loop
      v_result := jsonb_set(
        v_result,
        array['kinds', v_entry],
        public.subscription_history_summary(v_entry, p_from, p_to),
        true
      );
    end loop;
    return v_result;
  end if;

  return public.subscription_history_summary(v_kind, p_from, p_to);
end;
$$;

revoke all on function public.admin_subscription_history(text, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_subscription_history(text, timestamptz, timestamptz)
  to authenticated;
