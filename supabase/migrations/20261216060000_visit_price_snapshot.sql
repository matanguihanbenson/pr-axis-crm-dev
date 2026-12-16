-- Each visit keeps the service price it was saved at, so a later service price
-- change does not rewrite the money of visits already done. Existing rows take
-- the service's current price once as their starting snapshot.
--
-- Security invoker on the read functions keeps RLS and tenant filters in force.
-- Idempotent on re-run.

alter table public.appointments
  add column if not exists price_cents integer
  check (price_cents between 0 and 100000000);

update public.appointments a
set price_cents = s.price_cents
from public.services s
where s.id = a.service_id
  and s.tenant_id = a.tenant_id
  and a.price_cents is null;

create or replace function public.appointments_set_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.service_id is null then
      new.price_cents := null;
      return new;
    end if;
  elsif new.service_id is not distinct from old.service_id then
    return new;
  elsif new.service_id is null then
    new.price_cents := null;
    return new;
  end if;

  select s.price_cents
  into new.price_cents
  from public.services s
  where s.id = new.service_id
    and s.tenant_id = new.tenant_id;

  if not found then
    raise exception 'CRM_SERVICE_NOT_OFFERED:not_in_tenant' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_price_snapshot on public.appointments;
create trigger appointments_price_snapshot
before insert or update of service_id on public.appointments
for each row execute function public.appointments_set_price();

revoke all on function public.appointments_set_price() from public, anon, authenticated;
revoke all on function public.appointments_set_staff_name() from public, anon, authenticated;

create or replace function public.services_booking_money(
  p_tenant_id uuid,
  p_after timestamptz,
  p_before timestamptz,
  p_start_day date,
  p_end_day date
)
returns table (service_id uuid, money_cents bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select
    a.service_id,
    coalesce(sum(a.price_cents), 0)::bigint as money_cents
  from public.appointments a
  where a.tenant_id = p_tenant_id
    and a.service_id is not null
    and a.deleted_at is null
    and a.is_test = false
    and (
      (a.starts_at >= p_after and a.starts_at < p_before)
      or (a.starts_at is null and a.booking_date >= p_start_day and a.booking_date < p_end_day)
    )
  group by a.service_id
$$;

revoke all on function public.services_booking_money(uuid, timestamptz, timestamptz, date, date)
  from public, anon;
grant execute on function public.services_booking_money(uuid, timestamptz, timestamptz, date, date)
  to authenticated, service_role;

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
      a.price_cents,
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
