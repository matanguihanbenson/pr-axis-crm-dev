-- The Reports age block and the Invoices filters it opens.
--
-- `customer_invoices_sent_owed_page` gains one optional lower bound, so an
-- age bucket can ask for the invoices due in a window and nothing else. The
-- old five-argument function is dropped, so only one overload exists.

drop function if exists public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid, date);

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

revoke all on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid, date, date)
  from public, anon;
grant execute on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid, date, date)
  to authenticated, service_role;

-- One read for the age block: every sent invoice past its due day with a
-- balance, split at 7 days, 8 to 30 days and over 30 days. `p_today` is the
-- business day, so "days late" is measured in the business time zone.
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
  with owed as (
    select
      (p_today - i.due_date) as days_late,
      greatest(i.total_cents - coalesce(sum(p.amount_cents), 0), 0)::bigint as owed_cents
    from public.customer_invoices i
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

revoke all on function public.customer_invoices_owed_by_age(uuid, date)
  from public, anon;
grant execute on function public.customer_invoices_owed_by_age(uuid, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
