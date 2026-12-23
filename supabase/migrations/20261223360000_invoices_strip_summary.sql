-- The Invoices strip reads sent invoices with a balance, overdue sent invoices
-- in the business day, payments received in the business month and draft
-- invoices, grouped per currency. The balance and overdue rules match
-- reports_owed and customer_invoice_money_summary: a sent invoice owes its
-- total minus its payments, floored at zero, and is overdue when its due date
-- is before the business day. The function runs with the caller's own rights,
-- so the same row rules apply.
--
-- The sent-with-balance page also takes an optional due date so the overdue
-- tile can filter the same rows without loading them in the app.

create or replace function public.invoices_strip_summary(
  p_tenant uuid,
  p_today date,
  p_month_start date,
  p_next_month_start date
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with paid as (
    select
      p.invoice_id,
      sum(p.amount_cents)::bigint as paid_cents
    from public.customer_invoice_payments p
    where p.tenant_id = p_tenant
    group by p.invoice_id
  ),
  sent as (
    select
      i.id,
      i.currency,
      i.due_date,
      greatest(i.total_cents - coalesce(paid.paid_cents, 0), 0)::bigint as owed_cents
    from public.customer_invoices i
    left join paid on paid.invoice_id = i.id
    where i.tenant_id = p_tenant
      and i.state = 'sent'
  ),
  waiting as (
    select currency, sum(owed_cents)::bigint as cents, count(*)::bigint as invoice_count
    from sent
    where owed_cents > 0
    group by currency
  ),
  overdue as (
    select currency, sum(owed_cents)::bigint as cents, count(*)::bigint as invoice_count
    from sent
    where owed_cents > 0
      and p_today is not null
      and due_date < p_today
    group by currency
  ),
  drafts as (
    select currency, sum(total_cents)::bigint as cents, count(*)::bigint as invoice_count
    from public.customer_invoices i
    where i.tenant_id = p_tenant
      and i.state = 'draft'
    group by currency
  ),
  received as (
    select i.currency, sum(p.amount_cents)::bigint as cents
    from public.customer_invoice_payments p
    join public.customer_invoices i
      on i.id = p.invoice_id and i.tenant_id = p.tenant_id
    where p.tenant_id = p_tenant
      and p_month_start is not null
      and p_next_month_start is not null
      and p.paid_on >= p_month_start
      and p.paid_on < p_next_month_start
    group by i.currency
  )
  select jsonb_build_object(
    'waiting', jsonb_build_object(
      'count', coalesce((select sum(invoice_count) from waiting), 0),
      'totals', coalesce((
        select jsonb_agg(
          jsonb_build_object('currency', currency, 'cents', cents)
          order by currency
        )
        from waiting
      ), '[]'::jsonb)
    ),
    'overdue', jsonb_build_object(
      'count', coalesce((select sum(invoice_count) from overdue), 0),
      'totals', coalesce((
        select jsonb_agg(
          jsonb_build_object('currency', currency, 'cents', cents)
          order by currency
        )
        from overdue
      ), '[]'::jsonb)
    ),
    'paidMonth', jsonb_build_object(
      'totals', coalesce((
        select jsonb_agg(
          jsonb_build_object('currency', currency, 'cents', cents)
          order by currency
        )
        from received
        where cents > 0
      ), '[]'::jsonb)
    ),
    'drafts', jsonb_build_object(
      'count', coalesce((select sum(invoice_count) from drafts), 0),
      'totals', coalesce((
        select jsonb_agg(
          jsonb_build_object('currency', currency, 'cents', cents)
          order by currency
        )
        from drafts
      ), '[]'::jsonb)
    )
  );
$$;

revoke all on function public.invoices_strip_summary(uuid, date, date, date)
  from public, anon;
grant execute on function public.invoices_strip_summary(uuid, date, date, date)
  to authenticated, service_role;

drop function if exists public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid);

create or replace function public.customer_invoices_sent_owed_page(
  p_tenant_id uuid,
  p_limit integer,
  p_offset integer,
  p_contact_id uuid default null,
  p_due_before date default null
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

revoke all on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid, date)
  from public, anon;
grant execute on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
