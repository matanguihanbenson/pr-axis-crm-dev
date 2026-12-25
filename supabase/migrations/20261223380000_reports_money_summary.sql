-- The Reports money block needs money in and money out for one range, split per
-- currency, in one read. Payments carry no currency of their own, so each one
-- takes the currency of its invoice. Expenses carry their own currency. The
-- currencies are never added together: each one is its own row.
--
-- The function runs with the caller's own rights, so the same row rules apply.

create or replace function public.reports_money_summary(
  p_tenant uuid,
  p_from date,
  p_to date
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with paid as (
    select
      upper(i.currency) as currency,
      sum(p.amount_cents)::bigint as in_cents,
      count(*)::bigint as in_count
    from public.customer_invoice_payments p
    join public.customer_invoices i
      on i.id = p.invoice_id and i.tenant_id = p.tenant_id
    where p.tenant_id = p_tenant
      and p_from is not null
      and p_to is not null
      and p.paid_on >= p_from
      and p.paid_on <= p_to
      and i.currency is not null
      and i.currency <> ''
    group by upper(i.currency)
  ),
  spent as (
    select
      upper(e.currency) as currency,
      sum(e.amount_cents)::bigint as out_cents,
      count(*)::bigint as out_count
    from public.expenses e
    where e.tenant_id = p_tenant
      and p_from is not null
      and p_to is not null
      and e.spent_on >= p_from
      and e.spent_on <= p_to
      and e.currency is not null
      and e.currency <> ''
    group by upper(e.currency)
  ),
  currencies as (
    select currency from paid
    union
    select currency from spent
  )
  select jsonb_build_object(
    'rows',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'currency', c.currency,
          'in_cents', coalesce(paid.in_cents, 0),
          'in_count', coalesce(paid.in_count, 0),
          'out_cents', coalesce(spent.out_cents, 0),
          'out_count', coalesce(spent.out_count, 0)
        )
        order by c.currency
      )
      from currencies c
      left join paid on paid.currency = c.currency
      left join spent on spent.currency = c.currency
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.reports_money_summary(uuid, date, date) from public, anon;
grant execute on function public.reports_money_summary(uuid, date, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
