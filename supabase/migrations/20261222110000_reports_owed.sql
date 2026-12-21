-- The Owed to you report: every sent invoice with a balance, aged by its due
-- date in the business time zone. The rule is the one the invoice list already
-- uses: a sent invoice owes its total minus its part payments, floored at zero,
-- and a paid, cancelled or void invoice is not in the list.
--
-- The bands mirror lib/report-owed.ts: due today or later is not yet due, then
-- 1 to 30, 31 to 60, and more than 60 days late. The work runs in the database,
-- so the page reads the totals and one page of 25, never every invoice.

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
with owed as (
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

revoke all on function public.reports_owed(uuid, date, integer, integer) from public, anon;
grant execute on function public.reports_owed(uuid, date, integer, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
