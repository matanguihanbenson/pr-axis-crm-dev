-- Booking capacity (booking capacity spec, 1 Dec 2026).
--
-- Default 1 means one booking per slot, which is today's behaviour. A limit
-- above 1 caps the clock hour, and no limit allows more than one booking at a
-- start. The spec's gates 2, 3 and 4 cannot all hold under one clock-hour rule,
-- so the model is recorded in DECISIONS.md.

alter table public.tenants
  add column if not exists booking_slot_minutes integer not null default 30,
  add column if not exists booking_max_per_hour integer default 1,
  add column if not exists booking_max_per_day integer,
  add column if not exists booking_window_start time,
  add column if not exists booking_window_end time;

alter table public.tenants alter column booking_max_per_hour set default 1;
update public.tenants set booking_max_per_hour = 1 where booking_max_per_hour is null;

alter table public.tenants drop constraint if exists tenants_booking_slot_check;
alter table public.tenants add constraint tenants_booking_slot_check
  check (booking_slot_minutes in (30, 60));

alter table public.tenants drop constraint if exists tenants_booking_max_hour_check;
alter table public.tenants add constraint tenants_booking_max_hour_check
  check (booking_max_per_hour is null or booking_max_per_hour > 0);

alter table public.tenants drop constraint if exists tenants_booking_max_day_check;
alter table public.tenants add constraint tenants_booking_max_day_check
  check (booking_max_per_day is null or booking_max_per_day > 0);

alter table public.tenants drop constraint if exists tenants_booking_window_check;
alter table public.tenants add constraint tenants_booking_window_check
  check (
    (booking_window_start is null and booking_window_end is null)
    or (
      booking_window_start is not null
      and booking_window_end is not null
      and booking_window_end > booking_window_start
    )
  );

-- A date-only booking stores no time, so the date it belongs to has its own
-- column. The spec says no time is stored and the Calendar shows a day booking;
-- remembering which day needs one field.
alter table public.appointments
  add column if not exists booking_date date;

alter table public.appointments alter column starts_at drop not null;
alter table public.appointments alter column ends_at drop not null;

alter table public.appointments drop constraint if exists appointments_check;
alter table public.appointments drop constraint if exists appointments_time_order_check;
alter table public.appointments add constraint appointments_time_order_check
  check (
    (starts_at is null and ends_at is null)
    or (starts_at is not null and ends_at is not null and ends_at > starts_at)
  );

alter table public.appointments drop constraint if exists appointments_time_or_date_check;
alter table public.appointments add constraint appointments_time_or_date_check
  check (starts_at is not null or booking_date is not null);

-- One slot, one live booking was the whole rule before capacity existed. An
-- hourly limit above one has to allow more than one booking at the same start,
-- so the unique index can no longer state the rule. create_capacity_booking
-- serializes on the tenant's hour and checks the slot when no hourly limit is
-- set, which is the same rule with the capacity check in the same transaction.
drop index if exists public.appointments_tenant_slot_unique;

create index if not exists appointments_tenant_booking_date_idx
  on public.appointments (tenant_id, booking_date)
  where booking_date is not null and deleted_at is null;

create table if not exists public.booking_presence (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  booking_date date not null,
  slot_hour integer not null check (slot_hour between 0 and 23),
  visitor_token text not null check (char_length(visitor_token) between 16 and 64),
  status text not null check (status in ('inside', 'waiting')),
  joined_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (tenant_id, booking_date, slot_hour, visitor_token)
);

create index if not exists booking_presence_queue_idx
  on public.booking_presence (tenant_id, booking_date, slot_hour, status, joined_at);

create index if not exists booking_presence_expiry_idx
  on public.booking_presence (expires_at)
  where expires_at is not null;

alter table public.booking_presence enable row level security;

drop policy if exists booking_presence_tenant_read on public.booking_presence;
create policy booking_presence_tenant_read on public.booking_presence
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.booking_presence from authenticated;
grant select, insert, update, delete on public.booking_presence to service_role;

-- The booking write and both counts are one transaction. The advisory lock is
-- per tenant and local hour, so two requests for the last seat serialize and
-- the second reads the first one's committed row.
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
  else
    v_booking_date := p_booking_date;
  end if;

  if v_booking_date is null then
    raise exception 'CRM_BOOKING_DATE_REQUIRED' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_tenant_id::text || ':' || v_booking_date::text || ':' || coalesce(v_hour_start::text, 'day'),
      0
    )
  );

  if not p_is_test then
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

-- The queue exists only for an hour with a limit. A place inside lasts five
-- minutes; waiters have no expiry until they are let in.
create or replace function public.booking_queue_promote(
  p_tenant_id uuid,
  p_booking_date date,
  p_slot_hour integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_max_hour integer;
  v_hour_start timestamptz;
  v_booked integer;
  v_capacity integer;
  v_inside integer;
  v_next uuid;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour
    into v_timezone, v_max_hour
    from public.tenants
   where id = p_tenant_id;

  if v_max_hour is null or v_max_hour <= 1 then
    return;
  end if;

  delete from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and expires_at is not null
     and expires_at <= now();

  v_hour_start := (p_booking_date + make_interval(hours => p_slot_hour)) at time zone v_timezone;

  select count(*)
    into v_booked
    from public.appointments
   where tenant_id = p_tenant_id
     and is_test = false
     and deleted_at is null
     and status in ('booked', 'confirmed')
     and starts_at >= v_hour_start
     and starts_at < v_hour_start + interval '1 hour';

  v_capacity := greatest(v_max_hour - v_booked, 0);

  loop
    select count(*)
      into v_inside
      from public.booking_presence
     where tenant_id = p_tenant_id
       and booking_date = p_booking_date
       and slot_hour = p_slot_hour
       and status = 'inside';

    exit when v_inside >= v_capacity;

    select id
      into v_next
      from public.booking_presence
     where tenant_id = p_tenant_id
       and booking_date = p_booking_date
       and slot_hour = p_slot_hour
       and status = 'waiting'
     order by joined_at, id
     limit 1;

    exit when v_next is null;

    update public.booking_presence
       set status = 'inside',
           joined_at = now(),
           expires_at = now() + interval '5 minutes'
     where id = v_next;
  end loop;
end;
$$;

revoke all on function public.booking_queue_promote(uuid, date, integer) from public;
grant execute on function public.booking_queue_promote(uuid, date, integer) to service_role;

create or replace function public.booking_queue_enter(
  p_tenant_id uuid,
  p_booking_date date,
  p_slot_hour integer,
  p_visitor_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_max_hour integer;
  v_hour_start timestamptz;
  v_booked integer;
  v_spots integer;
  v_inside integer;
  v_row public.booking_presence;
  v_position integer;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour
    into v_timezone, v_max_hour
    from public.tenants
   where id = p_tenant_id;

  if v_max_hour is null or v_max_hour <= 1 then
    return jsonb_build_object('status', 'none');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || p_booking_date::text || ':' || p_slot_hour::text, 0)
  );

  perform public.booking_queue_promote(p_tenant_id, p_booking_date, p_slot_hour);

  v_hour_start := (p_booking_date + make_interval(hours => p_slot_hour)) at time zone v_timezone;

  select count(*)
    into v_booked
    from public.appointments
   where tenant_id = p_tenant_id
     and is_test = false
     and deleted_at is null
     and status in ('booked', 'confirmed')
     and starts_at >= v_hour_start
     and starts_at < v_hour_start + interval '1 hour';

  v_spots := greatest(v_max_hour - v_booked, 0);

  select *
    into v_row
    from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and visitor_token = p_visitor_token;

  if v_row.id is null then
    if v_spots <= 0 then
      return jsonb_build_object(
        'status', 'full',
        'position', 0,
        'inside', 0,
        'spotsLeft', 0,
        'expiresAt', null
      );
    end if;

    select count(*)
      into v_inside
      from public.booking_presence
     where tenant_id = p_tenant_id
       and booking_date = p_booking_date
       and slot_hour = p_slot_hour
       and status = 'inside';

    if v_inside < v_spots then
      insert into public.booking_presence (
        tenant_id, booking_date, slot_hour, visitor_token, status, joined_at, expires_at
      )
      values (
        p_tenant_id, p_booking_date, p_slot_hour, p_visitor_token, 'inside', now(), now() + interval '5 minutes'
      )
      returning * into v_row;
    else
      insert into public.booking_presence (
        tenant_id, booking_date, slot_hour, visitor_token, status, joined_at, expires_at
      )
      values (
        p_tenant_id, p_booking_date, p_slot_hour, p_visitor_token, 'waiting', now(), null
      )
      returning * into v_row;
    end if;
  end if;

  select count(*)
    into v_inside
    from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and status = 'inside';

  v_position := 0;
  if v_row.status = 'waiting' then
    select count(*) + 1
      into v_position
      from public.booking_presence w
     where w.tenant_id = p_tenant_id
       and w.booking_date = p_booking_date
       and w.slot_hour = p_slot_hour
       and w.status = 'waiting'
       and (w.joined_at < v_row.joined_at or (w.joined_at = v_row.joined_at and w.id < v_row.id));
  end if;

  return jsonb_build_object(
    'status', v_row.status,
    'position', v_position,
    'inside', v_inside,
    'spotsLeft', v_spots,
    'expiresAt', v_row.expires_at
  );
end;
$$;

revoke all on function public.booking_queue_enter(uuid, date, integer, text) from public;
grant execute on function public.booking_queue_enter(uuid, date, integer, text) to service_role;

create or replace function public.booking_queue_status(
  p_tenant_id uuid,
  p_booking_date date,
  p_slot_hour integer,
  p_visitor_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_max_hour integer;
  v_hour_start timestamptz;
  v_booked integer;
  v_spots integer;
  v_inside integer;
  v_row public.booking_presence;
  v_position integer;
begin
  select coalesce(timezone, 'UTC'), booking_max_per_hour
    into v_timezone, v_max_hour
    from public.tenants
   where id = p_tenant_id;

  if v_max_hour is null or v_max_hour <= 1 then
    return jsonb_build_object('status', 'none');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || p_booking_date::text || ':' || p_slot_hour::text, 0)
  );

  perform public.booking_queue_promote(p_tenant_id, p_booking_date, p_slot_hour);

  v_hour_start := (p_booking_date + make_interval(hours => p_slot_hour)) at time zone v_timezone;

  select count(*)
    into v_booked
    from public.appointments
   where tenant_id = p_tenant_id
     and is_test = false
     and deleted_at is null
     and status in ('booked', 'confirmed')
     and starts_at >= v_hour_start
     and starts_at < v_hour_start + interval '1 hour';

  v_spots := greatest(v_max_hour - v_booked, 0);

  select count(*)
    into v_inside
    from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and status = 'inside';

  select *
    into v_row
    from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and visitor_token = p_visitor_token;

  if v_row.id is null then
    return jsonb_build_object(
      'status', case when v_spots <= 0 then 'full' else 'gone' end,
      'position', 0,
      'inside', v_inside,
      'spotsLeft', v_spots,
      'expiresAt', null
    );
  end if;

  -- The hour filled while this visitor was waiting: the queue closes and the
  -- waiter gets the full-hour notice rather than an indefinite place.
  if v_row.status = 'waiting' and v_spots <= 0 then
    delete from public.booking_presence where id = v_row.id;
    return jsonb_build_object(
      'status', 'full',
      'position', 0,
      'inside', v_inside,
      'spotsLeft', 0,
      'expiresAt', null
    );
  end if;

  v_position := 0;
  if v_row.status = 'waiting' then
    select count(*) + 1
      into v_position
      from public.booking_presence w
     where w.tenant_id = p_tenant_id
       and w.booking_date = p_booking_date
       and w.slot_hour = p_slot_hour
       and w.status = 'waiting'
       and (w.joined_at < v_row.joined_at or (w.joined_at = v_row.joined_at and w.id < v_row.id));
  end if;

  return jsonb_build_object(
    'status', v_row.status,
    'position', v_position,
    'inside', v_inside,
    'spotsLeft', v_spots,
    'expiresAt', v_row.expires_at
  );
end;
$$;

revoke all on function public.booking_queue_status(uuid, date, integer, text) from public;
grant execute on function public.booking_queue_status(uuid, date, integer, text) to service_role;

create or replace function public.booking_queue_leave(
  p_tenant_id uuid,
  p_booking_date date,
  p_slot_hour integer,
  p_visitor_token text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || p_booking_date::text || ':' || p_slot_hour::text, 0)
  );

  delete from public.booking_presence
   where tenant_id = p_tenant_id
     and booking_date = p_booking_date
     and slot_hour = p_slot_hour
     and visitor_token = p_visitor_token;

  perform public.booking_queue_promote(p_tenant_id, p_booking_date, p_slot_hour);
end;
$$;

revoke all on function public.booking_queue_leave(uuid, date, integer, text) from public;
grant execute on function public.booking_queue_leave(uuid, date, integer, text) to service_role;

create or replace function public.cleanup_booking_presence()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed integer;
begin
  delete from public.booking_presence
   where expires_at is not null
     and expires_at <= now();

  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;

revoke all on function public.cleanup_booking_presence() from public;
grant execute on function public.cleanup_booking_presence() to service_role;
