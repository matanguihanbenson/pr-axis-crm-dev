-- The owed sums count the business currency only.
--
-- `reports_owed` backs the Invoices age summary and `customer_invoices_owed_by_age`
-- backs the Reports age block. Both summed every sent invoice with a balance,
-- so one euro invoice quietly became part of a dollar total. Each now joins the
-- business row and keeps only invoices in `tenants.currency_code`; a business
-- with no currency set has no owed total to report. Nothing is converted.
--
-- A business that works in one currency sees the same figures as before, and
-- the invoice list itself still shows every currency, because a list may hold
-- more than one and it shows the currency on each row.

create or replace function public.reports_owed(
  p_tenant uuid,
  p_today date,
  p_limit integer,
  p_offset integer
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with business as (
  select currency_code
  from public.tenants
  where id = p_tenant
),
owed as (
  select
    i.id,
    i.number,
    i.due_date,
    coalesce(i.due_date, i.issue_date) as anchor,
    coalesce(c.name, co.name) as customer_name,
    greatest(
      i.total_cents - coalesce((
        select sum(p.amount_cents)
        from public.customer_invoice_payments p
        where p.invoice_id = i.id and p.tenant_id = i.tenant_id
      ), 0),
      0
    ) as owed_cents
  from public.customer_invoices i
  join business b
    on b.currency_code is not null
   and i.currency = b.currency_code
  left join public.contacts c on c.id = i.contact_id and c.tenant_id = i.tenant_id
  left join public.companies co on co.id = i.company_id and co.tenant_id = i.tenant_id
  where i.tenant_id = p_tenant
    and i.state = 'sent'
),
aged as (
  select
    owed.*,
    (p_today - owed.anchor) as days_late,
    case
      when (p_today - owed.anchor) <= 0 then 'not_due'
      when (p_today - owed.anchor) <= 30 then 'late_1_30'
      when (p_today - owed.anchor) <= 60 then 'late_31_60'
      else 'late_over_60'
    end as band
  from owed
  where owed.owed_cents > 0
)
select jsonb_build_object(
  'count', (select count(*) from aged),
  'owedCents', (select coalesce(sum(owed_cents), 0) from aged),
  'lateCents', (select coalesce(sum(owed_cents), 0) from aged where days_late >= 1),
  'lateCount', (select count(*) from aged where days_late >= 1),
  'lateDaysTotal', (select coalesce(sum(days_late), 0) from aged where days_late >= 1),
  'bands', coalesce((
    select jsonb_agg(
      jsonb_build_object('band', band, 'count', count, 'owedCents', owed_cents)
      order by band
    )
    from (
      select band, count(*)::integer as count, coalesce(sum(owed_cents), 0) as owed_cents
      from aged
      group by band
    ) grouped
  ), '[]'::jsonb),
  'rows', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', id,
        'number', number,
        'name', customer_name,
        'dueDate', due_date,
        'anchor', anchor,
        'daysLate', days_late,
        'owedCents', owed_cents
      )
      order by anchor asc, id asc
    )
    from (
      select *
      from aged
      order by anchor asc, id asc
      limit p_limit
      offset p_offset
    ) page
  ), '[]'::jsonb)
);
$$;

create or replace function public.customer_invoices_owed_by_age(
  p_tenant_id uuid,
  p_today date
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with business as (
    select currency_code
    from public.tenants
    where id = p_tenant_id
  ),
  owed as (
    select
      (p_today - i.due_date) as days_late,
      greatest(i.total_cents - coalesce(sum(p.amount_cents), 0), 0)::bigint as owed_cents
    from public.customer_invoices i
    join business b
      on b.currency_code is not null
     and i.currency = b.currency_code
    left join public.customer_invoice_payments p
      on p.invoice_id = i.id and p.tenant_id = i.tenant_id
    where i.tenant_id = p_tenant_id
      and i.state = 'sent'
      and i.due_date is not null
      and i.due_date < p_today
    group by i.id, i.due_date, i.total_cents
    having greatest(i.total_cents - coalesce(sum(p.amount_cents), 0), 0) > 0
  )
  select jsonb_build_object(
    'owedCents', coalesce(sum(owed_cents), 0),
    'count', count(*),
    'oldestDaysLate', coalesce(max(days_late), 0),
    'bands', jsonb_build_array(
      jsonb_build_object(
        'band', 'late_1_7',
        'count', count(*) filter (where days_late between 1 and 7),
        'owedCents', coalesce(sum(owed_cents) filter (where days_late between 1 and 7), 0)
      ),
      jsonb_build_object(
        'band', 'late_8_30',
        'count', count(*) filter (where days_late between 8 and 30),
        'owedCents', coalesce(sum(owed_cents) filter (where days_late between 8 and 30), 0)
      ),
      jsonb_build_object(
        'band', 'late_over_30',
        'count', count(*) filter (where days_late > 30),
        'owedCents', coalesce(sum(owed_cents) filter (where days_late > 30), 0)
      )
    )
  )
  from owed;
$$;

notify pgrst, 'reload schema';
