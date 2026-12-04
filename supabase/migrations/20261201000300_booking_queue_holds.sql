-- A place inside the queue is a real place in the hour. The capacity writer
-- now requires the visitor's live inside row above the per-slot default and
-- counts every live inside row with the appointments. A successful booking
-- converts that place into an appointment, so it deletes the hold.
--
-- D-167 removed cleanup because no scheduler existed. pg_cron is available on
-- the dev database, so cleanup runs every minute again.

drop function if exists public.create_capacity_booking(
  uuid, uuid, text, timestamptz, timestamptz, date, boolean
);

create or replace function public.create_capacity_booking(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_date date,
  p_is_test boolean,
  p_visitor_token text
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

        -- The visitor's own hold is one of these places and becomes the
        -- appointment below, so both requests can still fill the last seat.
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
      -- A date-only booking has no hour to hold, and the queue only exists
      -- above the per-slot default.
      raise exception 'CRM_BOOKING_HOLD_REQUIRED' using errcode = 'P0001';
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
  uuid, uuid, text, timestamptz, timestamptz, date, boolean, text
) from public;
grant execute on function public.create_capacity_booking(
  uuid, uuid, text, timestamptz, timestamptz, date, boolean, text
) to service_role;

-- Cleanup removes expired inside holds, then admits waiters for each hour it
-- changed. Taking the queue's advisory lock keeps it from racing a poll or a
-- booking for the same hour.
create or replace function public.cleanup_booking_presence()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group record;
  v_removed integer := 0;
  v_deleted integer;
begin
  for v_group in
    select tenant_id, booking_date, slot_hour
      from public.booking_presence
     where expires_at is not null
       and expires_at <= now()
     group by tenant_id, booking_date, slot_hour
     order by tenant_id, booking_date, slot_hour
  loop
    perform pg_advisory_xact_lock(
      hashtextextended(
        v_group.tenant_id::text || ':' || v_group.booking_date::text || ':' || v_group.slot_hour::text,
        0
      )
    );

    delete from public.booking_presence
     where tenant_id = v_group.tenant_id
       and booking_date = v_group.booking_date
       and slot_hour = v_group.slot_hour
       and expires_at is not null
       and expires_at <= now();

    get diagnostics v_deleted = row_count;
    v_removed := v_removed + v_deleted;

    perform public.booking_queue_promote(
      v_group.tenant_id,
      v_group.booking_date,
      v_group.slot_hour
    );
  end loop;

  return v_removed;
end;
$$;

revoke all on function public.cleanup_booking_presence() from public;
grant execute on function public.cleanup_booking_presence() to service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'cleanup-booking-presence';

select cron.schedule(
  'cleanup-booking-presence',
  '* * * * *',
  'select public.cleanup_booking_presence()'
);
