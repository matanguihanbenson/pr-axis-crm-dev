-- Money at a glance for the dashboard and a company page. Draft invoices are
-- not owed yet, so only sent invoices count toward what a customer owes.
-- Run after 20261215005000_customer_invoice_payments.sql.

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
    ), 0)
  order by i.due_date asc, i.created_at asc, i.id asc
  limit greatest(0, least(coalesce(p_limit, 3), 10));
$$;

revoke all on function public.customer_invoice_money_summary(date, date, uuid) from public, anon;
revoke all on function public.customer_invoice_money_rows(integer) from public, anon;
grant execute on function public.customer_invoice_money_summary(date, date, uuid)
  to authenticated, service_role;
grant execute on function public.customer_invoice_money_rows(integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
