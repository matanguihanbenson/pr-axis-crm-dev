-- Public booking link: a long random token on each business, an owner on/off
-- switch, and a service pointer on the public booking writer. The older slug
-- link and the stored booking_link value stay valid and untouched.

alter table public.tenants
  add column if not exists booking_token text,
  add column if not exists booking_link_active boolean not null default true;

update public.tenants
set booking_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
where booking_token is null;

alter table public.tenants
  alter column booking_token set default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  alter column booking_token set not null;

alter table public.tenants drop constraint if exists tenants_booking_token_check;
alter table public.tenants add constraint tenants_booking_token_check
  check (booking_token ~ '^[A-Za-z0-9_-]{32,128}$');

create unique index if not exists tenants_booking_token_idx
  on public.tenants (booking_token);

drop function if exists public.create_capacity_booking(
  uuid, uuid, text, timestamptz, timestamptz, date, boolean, text, jsonb, text
);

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

notify pgrst, 'reload schema';
