-- The Visits page needs status filters, company links on each row, and lower
-- summary counts that stay on the chosen range while the status filter narrows
-- the table. The report range still defaults to completed visits for callers
-- that do not pass a status filter.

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
  p_status_filter text default null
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

revoke all on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text, text)
  from public, anon;
grant execute on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer, timestamptz, timestamptz, date, date, text, text)
  to authenticated, service_role;

notify pgrst, 'reload schema';
