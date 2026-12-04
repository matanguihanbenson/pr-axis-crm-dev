-- The capacity writer locked the tenant and the local hour as a timestamptz,
-- while every queue function locked the same hour as an integer. Two requests
-- for the same hour therefore took different locks: a booking could commit
-- between the queue's count and its admission, or an admission could happen
-- between the capacity count and the insert. Timed bookings now take the same
-- tenant:date:hour lock as the queue. A daily limit also takes tenant:date:day,
-- because a date-only booking and a timed booking would otherwise check the
-- same day count under different locks.

create or replace function public.create_capacity_booking(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_date date,
  p_is_test boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_max_hour integer;
  v_max_day integer;
  v_hour_start timestamptz;
  v_slot_hour integer;
  v_booking_date date;
  v_count integer;
  v_id uuid;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour, booking_max_per_day
    into v_timezone, v_max_hour, v_max_day
    from public.tenants
   where id = p_tenant_id;

  if not found then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_starts_at is not null then
    v_booking_date := (p_starts_at at time zone v_timezone)::date;
    v_hour_start := date_trunc('hour', p_starts_at at time zone v_timezone) at time zone v_timezone;
    v_slot_hour := extract(hour from p_starts_at at time zone v_timezone)::integer;
  else
    v_booking_date := p_booking_date;
  end if;

  if v_booking_date is null then
    raise exception 'CRM_BOOKING_DATE_REQUIRED' using errcode = 'P0001';
  end if;

  if not p_is_test then
    if v_max_day is not null then
      perform pg_advisory_xact_lock(
        hashtextextended(p_tenant_id::text || ':' || v_booking_date::text || ':day', 0)
      );
    end if;

    if v_slot_hour is not null then
      perform pg_advisory_xact_lock(
        hashtextextended(
          p_tenant_id::text || ':' || v_booking_date::text || ':' || v_slot_hour::text,
          0
        )
      );
    end if;

    if v_max_day is not null then
      select count(*)
        into v_count
        from public.appointments
       where tenant_id = p_tenant_id
         and is_test = false
         and deleted_at is null
         and status in ('booked', 'confirmed')
         and coalesce((starts_at at time zone v_timezone)::date, booking_date) = v_booking_date;

      if v_count >= v_max_day then
        raise exception 'CRM_BOOKING_CAPACITY_DAY' using errcode = 'P0001';
      end if;
    end if;

    if p_starts_at is not null then
      if v_max_hour is not null and v_max_hour > 1 then
        select count(*)
          into v_count
          from public.appointments
         where tenant_id = p_tenant_id
           and is_test = false
           and deleted_at is null
           and status in ('booked', 'confirmed')
           and starts_at >= v_hour_start
           and starts_at < v_hour_start + interval '1 hour';

        if v_count >= v_max_hour then
          raise exception 'CRM_BOOKING_CAPACITY_HOUR' using errcode = 'P0001';
        end if;
      elsif v_max_hour = 1 then
        select count(*)
          into v_count
          from public.appointments
         where tenant_id = p_tenant_id
           and is_test = false
           and deleted_at is null
           and status in ('booked', 'confirmed')
           and starts_at = p_starts_at;

        if v_count >= 1 then
          raise exception 'CRM_BOOKING_SLOT_TAKEN' using errcode = 'P0001';
        end if;
      end if;
    end if;
  end if;

  insert into public.appointments (
    tenant_id,
    contact_id,
    title,
    starts_at,
    ends_at,
    status,
    is_test,
    booking_date
  )
  values (
    p_tenant_id,
    p_contact_id,
    p_title,
    p_starts_at,
    p_ends_at,
    'booked',
    p_is_test,
    case when p_starts_at is null then p_booking_date else null end
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_capacity_booking(uuid, uuid, text, timestamptz, timestamptz, date, boolean) from public;
grant execute on function public.create_capacity_booking(uuid, uuid, text, timestamptz, timestamptz, date, boolean) to service_role;

-- Queue functions hold the slot lock before calling this, so the app must not
-- call it directly.
revoke execute on function public.booking_queue_promote(uuid, date, integer) from service_role;

-- The lazy delete in booking_queue_promote already removes expired holds; no
-- scheduler exists for this function.
drop function if exists public.cleanup_booking_presence();
