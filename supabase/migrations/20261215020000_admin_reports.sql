-- Admin reporting totals. The function returns counts and money only, never a
-- tenant name, contact, message or note. A signed-in praxis_admin can call it;
-- every other caller gets CRM_UNAUTHORIZED.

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
            ), '{}'::jsonb)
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
