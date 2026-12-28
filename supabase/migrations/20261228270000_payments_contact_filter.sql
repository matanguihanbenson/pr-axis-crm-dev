-- One client filter for the payments list and its strip, so a filtered total
-- and the plain list can never use different money rules.
drop function if exists public.list_payments_page(uuid, date, date, text, text, uuid, integer, integer);

create or replace function public.list_payments_page(
  p_tenant_id uuid,
  p_from date default null,
  p_to date default null,
  p_method text default null,
  p_query text default null,
  p_invoice_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_contact_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_pattern text;
  v_result jsonb;
begin
  if p_method is not null and p_method not in ('bank_transfer', 'card', 'cash', 'cheque', 'other') then
    raise exception 'CRM_VALIDATION_FAILED: payment method is not valid'
      using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'CRM_VALIDATION_FAILED: payment page limit or offset is out of range'
      using errcode = '22023';
  end if;

  if coalesce(trim(p_query), '') = '' then
    v_pattern := null;
  else
    v_pattern := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtered as (
    select
      pay.id,
      pay.invoice_id,
      pay.amount_cents,
      pay.paid_on,
      pay.method,
      pay.note,
      pay.recorded_by,
      pay.created_at,
      i.number as invoice_number,
      i.currency,
      c.name as contact_name,
      co.name as company_name
    from public.customer_invoice_payments pay
    join public.customer_invoices i
      on i.id = pay.invoice_id and i.tenant_id = pay.tenant_id
    left join public.contacts c
      on c.id = i.contact_id and c.tenant_id = pay.tenant_id
    left join public.companies co
      on co.id = i.company_id and co.tenant_id = pay.tenant_id
    where pay.tenant_id = p_tenant_id
      and i.state in ('sent', 'paid')
      and pay.refunded_at is null
      and (p_from is null or pay.paid_on >= p_from)
      and (p_to is null or pay.paid_on <= p_to)
      and (p_method is null or pay.method = p_method)
      and (p_invoice_id is null or pay.invoice_id = p_invoice_id)
      and (p_contact_id is null or i.contact_id = p_contact_id)
      and (
        v_pattern is null
        or c.name ilike v_pattern
        or co.name ilike v_pattern
        or i.number ilike v_pattern
      )
  ),
  summary as (
    select
      count(*)::bigint as total,
      coalesce(sum(amount_cents), 0)::bigint as total_cents
    from filtered
  ),
  page_rows as (
    select *
    from filtered
    order by paid_on desc, created_at desc, id desc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'total', (select total from summary),
    'totalCents', (select total_cents from summary),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'invoiceId', r.invoice_id,
          'invoiceNumber', r.invoice_number,
          'amountCents', r.amount_cents,
          'currency', r.currency,
          'paidOn', r.paid_on,
          'method', r.method,
          'note', r.note,
          'recordedBy', r.recorded_by,
          'createdAt', r.created_at,
          'contactName', r.contact_name,
          'companyName', r.company_name
        )
        order by r.paid_on desc, r.created_at desc, r.id desc
      )
      from page_rows r
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.list_payments_page(uuid, date, date, text, text, uuid, integer, integer, uuid)
  from public, anon;
grant execute on function public.list_payments_page(uuid, date, date, text, text, uuid, integer, integer, uuid)
  to authenticated, service_role;

drop function if exists public.payments_strip_summary(uuid, text, date, date, date, date);

create or replace function public.payments_strip_summary(
  p_tenant_id uuid,
  p_currency text,
  p_this_from date,
  p_this_to date,
  p_last_from date,
  p_last_to date,
  p_contact_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with received as (
    select pay.amount_cents, pay.paid_on
    from public.customer_invoice_payments pay
    join public.customer_invoices i
      on i.id = pay.invoice_id and i.tenant_id = pay.tenant_id
    where pay.tenant_id = p_tenant_id
      and i.state in ('sent', 'paid')
      and pay.refunded_at is null
      and upper(i.currency) = upper(coalesce(p_currency, ''))
      and (p_contact_id is null or i.contact_id = p_contact_id)
  )
  select jsonb_build_object(
    'thisMonthCents', coalesce((
      select sum(amount_cents) from received
      where p_this_from is not null and paid_on between p_this_from and p_this_to
    ), 0),
    'lastMonthCents', coalesce((
      select sum(amount_cents) from received
      where p_last_from is not null and paid_on between p_last_from and p_last_to
    ), 0),
    'count', (select count(*) from received),
    'totalCents', coalesce((select sum(amount_cents) from received), 0)
  );
$$;

revoke all on function public.payments_strip_summary(uuid, text, date, date, date, date, uuid)
  from public, anon;
grant execute on function public.payments_strip_summary(uuid, text, date, date, date, date, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
