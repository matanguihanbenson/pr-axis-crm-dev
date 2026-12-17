-- Peso card fee rates, accurate per-order money fees, and the start-of-month
-- churn base.
--
-- 1. Seed the PayMongo peso fee only when the key is empty: 5 percent plus a
--    fixed 15 pesos (1500 centavos) per paid order. The USD keys stay as saved.
-- 2. admin_report_totals returns each paid order's currency and amount so the
--    reports page can apply the saved rate of that order's own currency.
-- 3. report_churn_bases stores the paying-account count at the start of a
--    month. A month with no base row is reported as missing, never divided by
--    the current count.

insert into public.system_settings (key, value)
values
  ('payment_fee_percent_php', '5'),
  ('payment_fee_fixed_php', '1500')
on conflict (key) do update
  set value = excluded.value,
      updated_at = now()
  where nullif(btrim(public.system_settings.value), '') is null;

create table if not exists public.report_churn_bases (
  month_key text primary key check (month_key ~ '^\d{4}-\d{2}$'),
  month_start timestamptz not null unique,
  paying_accounts integer not null check (paying_accounts >= 0),
  captured_at timestamptz not null default now()
);

alter table public.report_churn_bases enable row level security;

revoke all on public.report_churn_bases from public, anon, authenticated;
grant select, insert, update, delete on public.report_churn_bases to service_role;

-- Capture the count of active paid accounts. With no argument it runs only on
-- the first day of the month in Manila, so a late run never saves a mid-month
-- count as the month's starting base. An explicit month start is for a manual
-- service-role backfill.
create or replace function public.capture_report_churn_base(
  p_month_start timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamp := now() at time zone 'Asia/Manila';
  v_start timestamptz;
  v_key text;
  v_count integer;
  v_inserted integer;
begin
  if p_month_start is null then
    if extract(day from v_now) <> 1 then
      return jsonb_build_object(
        'ok', true,
        'inserted', false,
        'reason', 'not_month_start'
      );
    end if;
    v_start := date_trunc('month', v_now) at time zone 'Asia/Manila';
  else
    v_start := p_month_start;
  end if;

  v_key := to_char(v_start at time zone 'Asia/Manila', 'YYYY-MM');

  select count(*)
  into v_count
  from public.tenants
  where deleted_at is null
    and status = 'active'
    and plan in ('crm_system', 'full_automate');

  insert into public.report_churn_bases (month_key, month_start, paying_accounts, captured_at)
  values (v_key, v_start, v_count, now())
  on conflict (month_key) do nothing;

  get diagnostics v_inserted = row_count;

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted > 0,
    'month_key', v_key,
    'paying_accounts', v_count
  );
end;
$$;

revoke all on function public.capture_report_churn_base(timestamptz)
  from public, anon, authenticated;
grant execute on function public.capture_report_churn_base(timestamptz) to service_role;

create or replace function public.admin_report_totals(
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_previous_start timestamptz,
  p_previous_end timestamptz,
  p_month_keys text[],
  p_month_starts timestamptz[],
  p_month_ends timestamptz[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_praxis_admin() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'plans', (
      select jsonb_build_object(
        'starter', count(*) filter (where plan = 'starter'),
        'crm_system', count(*) filter (where plan = 'crm_system'),
        'full_automate', count(*) filter (where plan = 'full_automate')
      )
      from public.tenants
      where deleted_at is null and status = 'active'
    ),
    'active_slots', (
      select count(*) from public.business_slots where closed_at is null
    ),
    'period', jsonb_build_object(
      'paid', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'paid'
            and paid_at >= p_period_start and paid_at < p_period_end
          group by currency
        ) rows
      ),
      'paid_orders', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('currency', upper(currency), 'amount_cents', amount_cents)
          ),
          '[]'::jsonb
        )
        from public.payment_orders
        where status = 'paid'
          and paid_at >= p_period_start and paid_at < p_period_end
      ),
      'slots_bought', (
        select count(*)
        from public.payment_orders
        where status = 'paid' and kind = 'slot'
          and paid_at >= p_period_start and paid_at < p_period_end
      ),
      'slots_paid', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'paid' and kind = 'slot'
            and paid_at >= p_period_start and paid_at < p_period_end
          group by currency
        ) rows
      ),
      'upgrades', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('plan', plan, 'paid_at', paid_at)
            order by paid_at
          ),
          '[]'::jsonb
        )
        from public.payment_orders
        where status = 'paid' and kind = 'plan_upgrade'
          and paid_at >= p_period_start and paid_at < p_period_end
      ),
      'failed_count', (
        select count(*)
        from public.payment_orders
        where status = 'failed'
          and failed_at >= p_period_start and failed_at < p_period_end
      ),
      'failed', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'failed'
            and failed_at >= p_period_start and failed_at < p_period_end
          group by currency
        ) rows
      )
    ),
    'previous', jsonb_build_object(
      'paid', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'paid'
            and paid_at >= p_previous_start and paid_at < p_previous_end
          group by currency
        ) rows
      ),
      'paid_orders', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('currency', upper(currency), 'amount_cents', amount_cents)
          ),
          '[]'::jsonb
        )
        from public.payment_orders
        where status = 'paid'
          and paid_at >= p_previous_start and paid_at < p_previous_end
      ),
      'slots_bought', (
        select count(*)
        from public.payment_orders
        where status = 'paid' and kind = 'slot'
          and paid_at >= p_previous_start and paid_at < p_previous_end
      ),
      'slots_paid', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'paid' and kind = 'slot'
            and paid_at >= p_previous_start and paid_at < p_previous_end
          group by currency
        ) rows
      ),
      'upgrades', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('plan', plan, 'paid_at', paid_at)
            order by paid_at
          ),
          '[]'::jsonb
        )
        from public.payment_orders
        where status = 'paid' and kind = 'plan_upgrade'
          and paid_at >= p_previous_start and paid_at < p_previous_end
      ),
      'failed_count', (
        select count(*)
        from public.payment_orders
        where status = 'failed'
          and failed_at >= p_previous_start and failed_at < p_previous_end
      ),
      'failed', (
        select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
        from (
          select currency, sum(amount_cents) as total
          from public.payment_orders
          where status = 'failed'
            and failed_at >= p_previous_start and failed_at < p_previous_end
          group by currency
        ) rows
      )
    ),
    'months', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'key', month_row.key,
            'paid', coalesce((
              select jsonb_object_agg(currency, total)
              from (
                select currency, sum(amount_cents) as total
                from public.payment_orders
                where status = 'paid'
                  and paid_at >= month_row.start_at
                  and paid_at < month_row.end_at
                group by currency
              ) rows
            ), '{}'::jsonb),
            'churn_lost', (
              select count(distinct h.tenant_id)
              from public.subscription_history h
              where h.kind in ('cancellation', 'revocation')
                and h.occurred_at >= month_row.start_at
                and h.occurred_at < month_row.end_at
            ),
            'churn_base', (
              select b.paying_accounts
              from public.report_churn_bases b
              where b.month_key = month_row.key
              limit 1
            )
          )
          order by month_row.ordinality
        ),
        '[]'::jsonb
      )
      from unnest(p_month_keys, p_month_starts, p_month_ends)
        with ordinality as month_row(key, start_at, end_at, ordinality)
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_report_totals(
  timestamptz, timestamptz, timestamptz, timestamptz, text[], timestamptz[], timestamptz[]
) from public, anon, authenticated;

grant execute on function public.admin_report_totals(
  timestamptz, timestamptz, timestamptz, timestamptz, text[], timestamptz[], timestamptz[]
) to authenticated;

notify pgrst, 'reload schema';
