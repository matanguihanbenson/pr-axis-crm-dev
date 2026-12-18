-- Enforce the saved booking hours, days off, notice, window and buffer inside
-- the booking and move transactions, so two concurrent requests cannot both
-- pass an application check and land inside each other's buffer. A test
-- booking has no real contact, so contact_id may be null only when is_test.

alter table public.appointments
  alter column contact_id drop not null;

alter table public.appointments drop constraint if exists appointments_contact_or_test_check;
alter table public.appointments add constraint appointments_contact_or_test_check
  check (is_test or contact_id is not null);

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

  if v_availability is not null or v_business_hours is not null then
    v_day_key := lower(btrim(to_char(v_booking_date::timestamp, 'Day')));
    if v_availability is not null then
      v_rule := v_availability -> v_day_key;
    else
      v_rule := v_business_hours -> v_day_key;
    end if;
    if v_rule is null then
      return false;
    end if;
    if coalesce((v_rule->>'closed')::boolean, false) then
      return false;
    end if;
    v_open_text := v_rule->>'open';
    v_close_text := v_rule->>'close';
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

create or replace function public.create_capacity_booking(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_date date,
  p_is_test boolean,
  p_visitor_token text,
  p_meeting_method jsonb default null,
  p_notes text default null,
  p_service_id uuid default null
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
  v_booked integer;
  v_inside integer;
  v_has_hold boolean;
  v_id uuid;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour, booking_max_per_day
    into v_timezone, v_max_hour, v_max_day
    from public.tenants
   where id = p_tenant_id;

  if not found then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_service_id is not null then
    if not exists (
      select 1 from public.services s
      where s.id = p_service_id
        and s.tenant_id = p_tenant_id
        and s.is_active = true
    ) then
      raise exception 'CRM_SERVICE_NOT_OFFERED:not_bookable' using errcode = 'P0002';
    end if;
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
    perform pg_advisory_xact_lock(
      hashtextextended(p_tenant_id::text || ':booking-rules', 0)
    );

    if not public.booking_slot_allowed(
      p_tenant_id, p_starts_at, p_ends_at, v_booking_date, null
    ) then
      raise exception 'CRM_BOOKING_RULE_VIOLATION' using errcode = 'P0001';
    end if;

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
        into v_booked
        from public.appointments
       where tenant_id = p_tenant_id
         and is_test = false
         and deleted_at is null
         and status in ('booked', 'confirmed')
         and coalesce((starts_at at time zone v_timezone)::date, booking_date) = v_booking_date;

      if v_booked >= v_max_day then
        raise exception 'CRM_BOOKING_CAPACITY_DAY' using errcode = 'P0001';
      end if;
    end if;

    if p_starts_at is not null then
      if v_max_hour is not null and v_max_hour > 1 then
        delete from public.booking_presence
         where tenant_id = p_tenant_id
           and booking_date = v_booking_date
           and slot_hour = v_slot_hour
           and expires_at is not null
           and expires_at <= now();

        select exists (
          select 1
            from public.booking_presence
           where tenant_id = p_tenant_id
             and booking_date = v_booking_date
             and slot_hour = v_slot_hour
             and visitor_token = p_visitor_token
             and status = 'inside'
             and expires_at > now()
        )
        into v_has_hold;

        if not v_has_hold then
          raise exception 'CRM_BOOKING_HOLD_REQUIRED' using errcode = 'P0001';
        end if;

        select count(*)
          into v_booked
          from public.appointments
         where tenant_id = p_tenant_id
           and is_test = false
           and deleted_at is null
           and status in ('booked', 'confirmed')
           and starts_at >= v_hour_start
           and starts_at < v_hour_start + interval '1 hour';

        select count(*)
          into v_inside
          from public.booking_presence
         where tenant_id = p_tenant_id
           and booking_date = v_booking_date
           and slot_hour = v_slot_hour
           and status = 'inside'
           and expires_at > now();

        if v_booked + v_inside > v_max_hour then
          raise exception 'CRM_BOOKING_CAPACITY_HOUR' using errcode = 'P0001';
        end if;
      elsif v_max_hour = 1 then
        select count(*)
          into v_booked
          from public.appointments
         where tenant_id = p_tenant_id
           and is_test = false
           and deleted_at is null
           and status in ('booked', 'confirmed')
           and starts_at = p_starts_at;

        if v_booked >= 1 then
          raise exception 'CRM_BOOKING_SLOT_TAKEN' using errcode = 'P0001';
        end if;
      end if;
    elsif v_max_hour is not null then
      raise exception 'CRM_BOOKING_HOLD_REQUIRED' using errcode = 'P0001';
    end if;
  end if;

  insert into public.appointments (
    tenant_id,
    contact_id,
    title,
    starts_at,
    ends_at,
    service_id,
    status,
    is_test,
    booking_date,
    meeting_method,
    notes
  )
  values (
    p_tenant_id,
    p_contact_id,
    p_title,
    p_starts_at,
    p_ends_at,
    p_service_id,
    'booked',
    p_is_test,
    case when p_starts_at is null then p_booking_date else null end,
    p_meeting_method,
    p_notes
  )
  returning id into v_id;

  if not p_is_test and v_max_hour is not null and v_max_hour > 1 and p_starts_at is not null then
    delete from public.booking_presence
     where tenant_id = p_tenant_id
       and booking_date = v_booking_date
       and slot_hour = v_slot_hour
       and visitor_token = p_visitor_token
       and status = 'inside';
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_capacity_booking(
  uuid, uuid, text, timestamptz, timestamptz, date, boolean, text, jsonb, text, uuid
) from public;
grant execute on function public.create_capacity_booking(
  uuid, uuid, text, timestamptz, timestamptz, date, boolean, text, jsonb, text, uuid
) to service_role;

create or replace function public.move_capacity_booking(
  p_appointment_id uuid,
  p_tenant_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns void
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
  v_is_test boolean;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour, booking_max_per_day
    into v_timezone, v_max_hour, v_max_day
    from public.tenants
   where id = p_tenant_id;

  if not found then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select is_test
    into v_is_test
    from public.appointments
   where id = p_appointment_id
     and tenant_id = p_tenant_id
     and deleted_at is null
     and status in ('booked', 'confirmed');

  if not found then
    raise exception 'CRM_APPOINTMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_starts_at is null then
    raise exception 'CRM_BOOKING_DATE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'CRM_BOOKING_RULE_VIOLATION' using errcode = 'P0001';
  end if;

  v_booking_date := (p_starts_at at time zone v_timezone)::date;
  v_hour_start := date_trunc('hour', p_starts_at at time zone v_timezone) at time zone v_timezone;
  v_slot_hour := extract(hour from p_starts_at at time zone v_timezone)::integer;

  if not coalesce(v_is_test, false) then
    perform pg_advisory_xact_lock(
      hashtextextended(p_tenant_id::text || ':booking-rules', 0)
    );

    if not public.booking_slot_allowed(
      p_tenant_id, p_starts_at, p_ends_at, v_booking_date, p_appointment_id
    ) then
      raise exception 'CRM_BOOKING_RULE_VIOLATION' using errcode = 'P0001';
    end if;
  end if;

  if v_max_day is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(p_tenant_id::text || ':' || v_booking_date::text || ':day', 0)
    );
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_tenant_id::text || ':' || v_booking_date::text || ':' || v_slot_hour::text,
      0
    )
  );

  if v_max_day is not null then
    select count(*)
      into v_count
      from public.appointments
     where tenant_id = p_tenant_id
       and is_test = false
       and deleted_at is null
       and status in ('booked', 'confirmed')
       and id <> p_appointment_id
       and coalesce((starts_at at time zone v_timezone)::date, booking_date) = v_booking_date;

    if v_count >= v_max_day then
      raise exception 'CRM_BOOKING_CAPACITY_DAY' using errcode = 'P0001';
    end if;
  end if;

  if v_max_hour is not null and v_max_hour > 1 then
    select count(*)
      into v_count
      from public.appointments
     where tenant_id = p_tenant_id
       and is_test = false
       and deleted_at is null
       and status in ('booked', 'confirmed')
       and id <> p_appointment_id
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
       and id <> p_appointment_id
       and starts_at = p_starts_at;

    if v_count >= 1 then
      raise exception 'CRM_BOOKING_SLOT_TAKEN' using errcode = 'P0001';
    end if;
  end if;

  update public.appointments
     set starts_at = p_starts_at,
         ends_at = p_ends_at,
         booking_date = null,
         updated_at = now()
   where id = p_appointment_id
     and tenant_id = p_tenant_id;
end;
$$;

revoke all on function public.move_capacity_booking(uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.move_capacity_booking(uuid, uuid, timestamptz, timestamptz)
  to service_role;

notify pgrst, 'reload schema';
