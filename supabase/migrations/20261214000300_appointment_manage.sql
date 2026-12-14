-- The customer's own link to one booking. Nothing used manage_token, so no
-- appointment had one. A default mints it in the database, so every booking
-- path gets a long random value without a second write, and the unique index
-- keeps one token on one appointment.

create extension if not exists pgcrypto;

alter table public.appointments
  alter column manage_token set default encode(gen_random_bytes(24), 'hex');

-- A customer has no login, so the audit row for a change made from the link
-- names a role and no person. Every other row still names its actor.
alter table public.audit_log alter column actor_id drop not null;
alter table public.audit_log drop constraint if exists audit_log_actor_check;
alter table public.audit_log add constraint audit_log_actor_check
  check (actor_id is not null or actor_role = 'customer');

-- How late a customer may still change or cancel. Twelve hours is one working
-- day, so a business has time to give the slot to someone else.
insert into public.system_settings (key, value)
values ('booking_manage_cutoff_hours', '12')
on conflict (key) do nothing;

-- A move keeps the same appointment, so it checks the tenant's own limits
-- without counting itself, and it takes the same locks as a new booking. A
-- second customer can therefore not take the seat while this one moves into it.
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
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour, booking_max_per_day
    into v_timezone, v_max_hour, v_max_day
    from public.tenants
   where id = p_tenant_id;

  if not found then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
      from public.appointments
     where id = p_appointment_id
       and tenant_id = p_tenant_id
       and deleted_at is null
       and status in ('booked', 'confirmed')
  ) then
    raise exception 'CRM_APPOINTMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_starts_at is null then
    raise exception 'CRM_BOOKING_DATE_REQUIRED' using errcode = 'P0001';
  end if;

  v_booking_date := (p_starts_at at time zone v_timezone)::date;
  v_hour_start := date_trunc('hour', p_starts_at at time zone v_timezone) at time zone v_timezone;
  v_slot_hour := extract(hour from p_starts_at at time zone v_timezone)::integer;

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
