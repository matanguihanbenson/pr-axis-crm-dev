-- The booking page builds slots with businessHoursFrom, which reads a missing
-- weekday as a normal 9 to 5 day. The rule guard treated a missing weekday as
-- closed, so it refused slots the page had just offered. This restates the same
-- reading in the database: only a day marked closed, an unreadable clock or an
-- availability rule with no key closes a day.

create or replace function public.booking_slot_allowed(
  p_tenant_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_date date,
  p_exclude_appointment_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_availability jsonb;
  v_business_hours jsonb;
  v_buffer integer;
  v_notice integer;
  v_days_off jsonb;
  v_window_start time;
  v_window_end time;
  v_booking_date date;
  v_local_start timestamp;
  v_local_end timestamp;
  v_day_key text;
  v_rule jsonb;
  v_open_text text;
  v_close_text text;
  v_open time;
  v_close time;
begin
  select coalesce(timezone, 'UTC'),
         booking_availability,
         business_hours,
         coalesce(booking_buffer_minutes, 0),
         coalesce(booking_min_notice_minutes, 30),
         coalesce(booking_days_off, '[]'::jsonb),
         booking_window_start,
         booking_window_end
    into v_timezone, v_availability, v_business_hours, v_buffer,
         v_notice, v_days_off, v_window_start, v_window_end
    from public.tenants
   where id = p_tenant_id;

  if not found then
    return false;
  end if;

  if p_starts_at is not null then
    if p_ends_at is null or p_ends_at <= p_starts_at then
      return false;
    end if;
    v_booking_date := (p_starts_at at time zone v_timezone)::date;
    if p_starts_at < now() + make_interval(mins => v_notice) then
      return false;
    end if;
    v_local_start := p_starts_at at time zone v_timezone;
    v_local_end := p_ends_at at time zone v_timezone;
  else
    v_booking_date := p_booking_date;
    if v_booking_date is null then
      return false;
    end if;
    if v_booking_date < (now() at time zone v_timezone)::date then
      return false;
    end if;
  end if;

  if exists (
    select 1
      from jsonb_array_elements(v_days_off) d
     where d->>'date' = v_booking_date::text
  ) then
    return false;
  end if;

  v_day_key := lower(btrim(to_char(v_booking_date::timestamp, 'Day')));
  if v_availability is not null then
    v_rule := v_availability -> v_day_key;
    if v_rule is null then
      return false;
    end if;
    if coalesce((v_rule->>'closed')::boolean, false) then
      return false;
    end if;
    v_open_text := v_rule->>'open';
    v_close_text := v_rule->>'close';
  else
    v_rule := v_business_hours -> v_day_key;
    if v_rule is not null and coalesce((v_rule->>'closed')::boolean, false) then
      return false;
    end if;
    v_open_text := coalesce(v_rule->>'open', '09:00');
    v_close_text := coalesce(v_rule->>'close', '17:00');
  end if;

  if v_open_text is null or v_close_text is null
     or v_open_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or v_close_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return false;
  end if;
  v_open := v_open_text::time;
  v_close := v_close_text::time;
  if v_close <= v_open then
    return false;
  end if;
  if p_starts_at is not null then
    if v_local_start < v_booking_date + v_open then
      return false;
    end if;
    if v_local_end + make_interval(mins => v_buffer) > v_booking_date + v_close then
      return false;
    end if;
  end if;

  if p_starts_at is not null then
    if v_window_start is not null and v_window_end is not null then
      if v_local_start < v_booking_date + v_window_start then
        return false;
      end if;
      if v_local_end + make_interval(mins => v_buffer) > v_booking_date + v_window_end then
        return false;
      end if;
    end if;

    if v_buffer > 0 then
      if exists (
        select 1
          from public.appointments a
         where a.tenant_id = p_tenant_id
           and a.is_test = false
           and a.deleted_at is null
           and a.status in ('booked', 'confirmed')
           and a.starts_at is not null
           and a.ends_at is not null
           and (p_exclude_appointment_id is null or a.id <> p_exclude_appointment_id)
           and a.starts_at < p_ends_at + make_interval(mins => v_buffer)
           and a.ends_at + make_interval(mins => v_buffer) > p_starts_at
      ) then
        return false;
      end if;
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.booking_slot_allowed(uuid, timestamptz, timestamptz, date, uuid)
  from public, anon, authenticated;

notify pgrst, 'reload schema';
