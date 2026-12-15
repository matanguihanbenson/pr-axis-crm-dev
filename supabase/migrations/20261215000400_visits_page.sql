-- The Visits page reads one view (upcoming or past) with its filters, the
-- money and next/last moment across the matching rows, and one page of rows.
-- Security invoker: the caller's RLS and grants still apply to every read.
-- Idempotent on re-run.

create or replace function public.visits_page(
  p_tenant_id uuid,
  p_view text,
  p_today timestamptz,
  p_staff_user_id uuid,
  p_service_id uuid,
  p_query text,
  p_limit integer,
  p_offset integer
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
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'CRM_VALIDATION_FAILED: visits page limit or offset is out of range'
      using errcode = '22023';
  end if;

  if coalesce(trim(p_query), '') = '' then
    v_pattern := null;
  else
    v_pattern := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtered as (
    select
      a.id,
      a.starts_at,
      a.contact_id,
      c.name as contact_name,
      a.title,
      a.service_id,
      s.name as service_name,
      s.price_cents,
      a.status,
      a.staff_user_id,
      a.staff_name
    from public.appointments a
    join public.contacts c
      on c.id = a.contact_id and c.tenant_id = a.tenant_id
    left join public.services s
      on s.id = a.service_id and s.tenant_id = a.tenant_id
    where a.tenant_id = p_tenant_id
      and a.deleted_at is null
      and a.is_test = false
      and a.starts_at is not null
      and (
        (p_view = 'upcoming' and a.starts_at >= p_today)
        or (p_view = 'past' and a.starts_at < p_today)
      )
      and (p_staff_user_id is null or a.staff_user_id = p_staff_user_id)
      and (p_service_id is null or a.service_id = p_service_id)
      and (v_pattern is null or c.name ilike v_pattern or s.name ilike v_pattern)
  ),
  summary as (
    select
      count(*) filter (where status <> 'cancelled')::bigint as live_count,
      coalesce(sum(price_cents) filter (where status <> 'cancelled'), 0)::bigint as total_cents,
      count(*) filter (where status = 'cancelled')::bigint as cancelled_count,
      case
        when p_view = 'upcoming' then min(starts_at) filter (where status <> 'cancelled')
        else max(starts_at) filter (where status <> 'cancelled')
      end as marker
    from filtered
  ),
  page_rows as (
    select *
    from filtered
    order by
      case when p_view = 'upcoming' then starts_at end asc nulls last,
      case when p_view = 'past' then starts_at end desc nulls last,
      id asc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'count', (select live_count from summary),
    'totalCents', (select total_cents from summary),
    'cancelled', (select cancelled_count from summary),
    'marker', (select marker from summary),
    'hasAny', exists (
      select 1
      from public.appointments a
      where a.tenant_id = p_tenant_id
        and a.deleted_at is null
        and a.is_test = false
        and a.starts_at is not null
    ),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'startsAt', r.starts_at,
          'contactId', r.contact_id,
          'contactName', r.contact_name,
          'title', r.title,
          'serviceName', r.service_name,
          'priceCents', r.price_cents,
          'status', r.status,
          'staffName', r.staff_name
        )
        order by
          case when p_view = 'upcoming' then r.starts_at end asc nulls last,
          case when p_view = 'past' then r.starts_at end desc nulls last,
          r.id asc
      )
      from page_rows r
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer)
  from public, anon;
grant execute on function public.visits_page(uuid, text, timestamptz, uuid, uuid, text, integer, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
