-- Quotes, invoices and visits can be narrowed to one contact. The visits page
-- and the sent-with-balance invoice page read through RPCs, so both take an
-- optional contact id and keep their existing behaviour when it is null.

drop function if exists public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text);
drop function if exists public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text, text);

create or replace function public.visits_page(
  p_tenant_id uuid,
  p_view text,
  p_today timestamptz,
  p_staff_user_id uuid,
  p_service_id uuid,
  p_query text,
  p_limit integer,
  p_offset integer,
  p_range_start timestamptz default null,
  p_range_end timestamptz default null,
  p_range_from date default null,
  p_range_to date default null,
  p_status text default null,
  p_status_filter text default null,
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
  if p_view not in ('upcoming', 'past') then
    raise exception 'CRM_VALIDATION_FAILED: visits view must be upcoming or past'
      using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('completed') then
    raise exception 'CRM_VALIDATION_FAILED: visits report status must be completed'
      using errcode = '22023';
  end if;
  if p_status_filter is not null and p_status_filter not in ('completed', 'upcoming', 'cancelled') then
    raise exception 'CRM_VALIDATION_FAILED: visits status filter must be completed, upcoming or cancelled'
      using errcode = '22023';
  end if;
  if p_range_start is not null
    and (p_range_end is null or p_range_from is null or p_range_to is null) then
    raise exception 'CRM_VALIDATION_FAILED: visits report range is incomplete'
      using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'CRM_VALIDATION_FAILED: visits page limit or offset is out of range'
      using errcode = '22023';
  end if;

  if coalesce(trim(p_query), '') = '' then
    v_pattern := null;
  else
    v_pattern := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with base as (
    select
      a.id,
      a.starts_at,
      a.booking_date,
      a.contact_id,
      c.name as contact_name,
      c.company_id,
      co.name as company_name,
      a.title,
      a.service_id,
      s.name as service_name,
      a.price_cents,
      a.status,
      a.staff_user_id,
      a.staff_name
    from public.appointments a
    join public.contacts c
      on c.id = a.contact_id and c.tenant_id = a.tenant_id
    left join public.companies co
      on co.id = c.company_id and co.tenant_id = a.tenant_id
    left join public.services s
      on s.id = a.service_id and s.tenant_id = a.tenant_id
    where a.tenant_id = p_tenant_id
      and a.deleted_at is null
      and a.is_test = false
      and (
        (
          p_range_start is not null
          and (
            (a.starts_at is not null and a.starts_at >= p_range_start and a.starts_at < p_range_end)
            or (a.starts_at is null and a.booking_date >= p_range_from and a.booking_date <= p_range_to)
          )
        )
        or (
          p_range_start is null
          and (
            (p_view = 'upcoming' and a.starts_at >= p_today)
            or (p_view = 'past' and a.starts_at < p_today)
          )
        )
      )
      and (p_staff_user_id is null or a.staff_user_id = p_staff_user_id)
      and (p_service_id is null or a.service_id = p_service_id)
      and (p_contact_id is null or a.contact_id = p_contact_id)
      and (v_pattern is null or c.name ilike v_pattern or s.name ilike v_pattern)
  ),
  filtered as (
    select *
    from base
    where (p_status is null or status = p_status)
      and (
        p_status_filter is null
        or (p_status_filter = 'completed' and status = 'completed')
        or (p_status_filter = 'upcoming' and status in ('booked', 'confirmed'))
        or (p_status_filter = 'cancelled' and status = 'cancelled')
      )
  ),
  summary as (
    select
      count(*) filter (where status <> 'cancelled')::bigint as live_count,
      coalesce(sum(price_cents) filter (where status <> 'cancelled'), 0)::bigint as total_cents,
      count(*) filter (where status = 'cancelled')::bigint as cancelled_count,
      case
        when p_range_start is not null then max(coalesce(starts_at, booking_date::timestamptz)) filter (where status <> 'cancelled')
        when p_view = 'upcoming' then min(starts_at) filter (where status <> 'cancelled')
        else max(starts_at) filter (where status <> 'cancelled')
      end as marker
    from filtered
  ),
  overall_summary as (
    select
      count(*) filter (where status = 'completed')::bigint as completed_count,
      count(*) filter (where status in ('booked', 'confirmed'))::bigint as upcoming_count,
      count(*) filter (where status = 'cancelled')::bigint as cancelled_count,
      coalesce(sum(price_cents) filter (where status <> 'cancelled'), 0)::bigint as value_cents
    from base
  ),
  page_rows as (
    select *
    from filtered
    order by
      case when p_range_start is not null then coalesce(starts_at, booking_date::timestamptz) end desc nulls last,
      case when p_range_start is null and p_view = 'upcoming' then starts_at end asc nulls last,
      case when p_range_start is null and p_view = 'past' then starts_at end desc nulls last,
      id asc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'count', (select live_count from summary),
    'totalCents', (select total_cents from summary),
    'cancelled', (select cancelled_count from summary),
    'marker', (select marker from summary),
    'summary', jsonb_build_object(
      'completed', (select completed_count from overall_summary),
      'upcoming', (select upcoming_count from overall_summary),
      'cancelled', (select cancelled_count from overall_summary),
      'valueCents', (select value_cents from overall_summary)
    ),
    'hasAny', exists (
      select 1
      from public.appointments a
      where a.tenant_id = p_tenant_id
        and a.deleted_at is null
        and a.is_test = false
    ),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'startsAt', coalesce(r.starts_at, (r.booking_date::text || 'T12:00:00Z')::timestamptz),
          'contactId', r.contact_id,
          'contactName', r.contact_name,
          'companyId', r.company_id,
          'companyName', r.company_name,
          'title', r.title,
          'serviceName', r.service_name,
          'priceCents', r.price_cents,
          'status', r.status,
          'staffName', r.staff_name
        )
        order by
          case when p_range_start is not null then coalesce(r.starts_at, r.booking_date::timestamptz) end desc nulls last,
          case when p_range_start is null and p_view = 'upcoming' then r.starts_at end asc nulls last,
          case when p_range_start is null and p_view = 'past' then r.starts_at end desc nulls last,
          r.id asc
      )
      from page_rows r
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text, text, uuid)
  from public, anon;
grant execute on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text, text, uuid)
  to authenticated, service_role;

drop function if exists public.customer_invoices_sent_owed_page(uuid, integer, integer);

create or replace function public.customer_invoices_sent_owed_page(
  p_tenant_id uuid,
  p_limit integer,
  p_offset integer,
  p_contact_id uuid default null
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

revoke all on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid)
  from public, anon;
grant execute on function public.customer_invoices_sent_owed_page(uuid, integer, integer, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
