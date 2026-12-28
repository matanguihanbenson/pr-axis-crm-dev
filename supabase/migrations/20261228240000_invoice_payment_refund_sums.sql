-- The refunded rule for the money totals the database works out itself.
-- Each function below is the body from its last definition in this folder,
-- copied exactly, with one thing added: a payment row that was given back
-- (`refunded_at` is set) is not counted. Names, arguments and return
-- columns do not change. Run after 20261228230000_invoice_payment_refunds.sql.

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
      and p.refunded_at is null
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

create or replace function public.customer_invoice_money_summary(
  p_today date,
  p_paid_since date,
  p_company uuid default null
)
returns table (
  owed_cents bigint,
  owed_count bigint,
  past_due_cents bigint,
  past_due_count bigint,
  paid_recent_cents bigint,
  invoice_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with paid as (
    select p.invoice_id, sum(p.amount_cents) as paid_cents
    from public.customer_invoice_payments p
    join public.customer_invoices pi
      on pi.id = p.invoice_id and pi.tenant_id = p.tenant_id
    where p.tenant_id = public.app_current_tenant_id()
      and (p_company is null or pi.company_id = p_company)
      and p.refunded_at is null
    group by p.invoice_id
  ),
  sent as (
    select
      i.id,
      i.due_date,
      greatest(i.total_cents - coalesce(paid.paid_cents, 0), 0) as owed
    from public.customer_invoices i
    left join paid on paid.invoice_id = i.id
    where i.tenant_id = public.app_current_tenant_id()
      and i.state = 'sent'
      and (p_company is null or i.company_id = p_company)
  )
  select
    coalesce(sum(owed) filter (where owed > 0), 0)::bigint,
    count(*) filter (where owed > 0)::bigint,
    coalesce(
      sum(owed) filter (
        where owed > 0 and p_today is not null and due_date < p_today
      ),
      0
    )::bigint,
    count(*) filter (
      where owed > 0 and p_today is not null and due_date < p_today
    )::bigint,
    (
      select coalesce(sum(p.amount_cents), 0)
      from public.customer_invoice_payments p
      join public.customer_invoices pi
        on pi.id = p.invoice_id and pi.tenant_id = p.tenant_id
      where p.tenant_id = public.app_current_tenant_id()
        and (p_company is null or pi.company_id = p_company)
        and p_today is not null
        and p.paid_on <= p_today
        and (p_paid_since is null or p.paid_on >= p_paid_since)
        and p.refunded_at is null
    )::bigint,
    (
      select count(*)
      from public.customer_invoices i
      where i.tenant_id = public.app_current_tenant_id()
        and (p_company is null or i.company_id = p_company)
    )::bigint
  from sent;
$$;

create or replace function public.customer_invoice_money_rows(p_limit integer default 3)
returns table (
  id uuid,
  number text,
  customer_name text,
  owed_cents bigint,
  due_date date
)
language sql
stable
security definer
set search_path = public
as $$
  select
    i.id,
    i.number,
    coalesce(c.name, co.name) as customer_name,
    greatest(
      i.total_cents - coalesce((
        select sum(p.amount_cents)
        from public.customer_invoice_payments p
        where p.tenant_id = i.tenant_id and p.invoice_id = i.id
          and p.refunded_at is null
      ), 0),
      0
    )::bigint as owed_cents,
    i.due_date
  from public.customer_invoices i
  left join public.contacts c
    on c.id = i.contact_id and c.tenant_id = i.tenant_id
  left join public.companies co
    on co.id = i.company_id and co.tenant_id = i.tenant_id
  where i.tenant_id = public.app_current_tenant_id()
    and i.state = 'sent'
    and i.total_cents > coalesce((
      select sum(p.amount_cents)
      from public.customer_invoice_payments p
      where p.tenant_id = i.tenant_id and p.invoice_id = i.id
        and p.refunded_at is null
    ), 0)
  order by i.due_date asc, i.created_at asc, i.id asc
  limit greatest(0, least(coalesce(p_limit, 3), 10));
$$;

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
          and p.refunded_at is null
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

create or replace function public.customer_invoices_sent_owed_page(
  p_tenant_id uuid,
  p_limit integer,
  p_offset integer,
  p_contact_id uuid default null,
  p_due_before date default null,
  p_due_from date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'CRM_VALIDATION_FAILED: invoice page limit or offset is out of range'
      using errcode = '22023';
  end if;

  with filtered as (
    select
      i.id,
      i.number,
      i.issue_date,
      i.due_date,
      i.currency,
      i.state,
      i.total_cents,
      i.created_at,
      c.name as contact_name,
      co.name as company_name,
      coalesce(sum(p.amount_cents), 0)::bigint as paid_cents
    from public.customer_invoices i
    left join public.contacts c
      on c.id = i.contact_id and c.tenant_id = i.tenant_id
    left join public.companies co
      on co.id = i.company_id and co.tenant_id = i.tenant_id
    left join public.customer_invoice_payments p
      on p.invoice_id = i.id and p.tenant_id = i.tenant_id
    where i.tenant_id = p_tenant_id
      and i.state = 'sent'
      and (p_contact_id is null or i.contact_id = p_contact_id)
      and (p_due_before is null or i.due_date < p_due_before)
      and (p_due_from is null or i.due_date >= p_due_from)
      and p.refunded_at is null
    group by i.id, c.name, co.name
    having greatest(i.total_cents - coalesce(sum(p.amount_cents), 0), 0) > 0
  ),
  numbered as (
    select *, count(*) over() as total_count
    from filtered
  ),
  page_rows as (
    select *
    from numbered
    order by created_at desc, id desc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'total', coalesce((select max(total_count) from numbered), 0),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'number', r.number,
          'issue_date', r.issue_date,
          'due_date', r.due_date,
          'currency', r.currency,
          'state', r.state,
          'total_cents', r.total_cents,
          'created_at', r.created_at,
          'contact', jsonb_build_object('name', r.contact_name),
          'company', jsonb_build_object('name', r.company_name),
          'payments', coalesce((
            select jsonb_agg(jsonb_build_object('amount_cents', pay.amount_cents))
            from public.customer_invoice_payments pay
            where pay.invoice_id = r.id and pay.tenant_id = p_tenant_id
              and pay.refunded_at is null
          ), '[]'::jsonb)
        )
        order by r.created_at desc, r.id desc
      )
      from page_rows r
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;
