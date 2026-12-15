-- Fix two visit guards from code review 6.
--
-- save_visits now checks the service belongs to the business and is still
-- active, and refuses a repeated start inside one batch before any insert.
--
-- appointments_set_staff_name now always takes the name from the staff row
-- and ignores any staff_name the caller sends. A removed member's name stays
-- when the membership key clears staff_user_id, and an explicit clear sets it
-- to null.

create or replace function public.save_visits(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_service_id uuid,
  p_title text,
  p_starts_at jsonb,
  p_ends_at jsonb,
  p_staff_user_id uuid,
  p_meeting_method jsonb default null
)
returns uuid[]
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_count integer := coalesce(jsonb_array_length(p_starts_at), 0);
  v_start timestamptz;
  v_end timestamptz;
  v_seen timestamptz[] := '{}';
  v_id uuid;
  v_ids uuid[] := '{}';
  i integer;
begin
  if v_count < 1 or v_count > 26 then
    raise exception 'CRM_VALIDATION_FAILED: a visit save holds from 1 to 26 visits'
      using errcode = '22023';
  end if;
  if coalesce(jsonb_array_length(p_ends_at), 0) <> v_count then
    raise exception 'CRM_VALIDATION_FAILED: each visit needs a start and an end'
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.contacts c
    where c.id = p_contact_id
      and c.tenant_id = p_tenant_id
      and c.deleted_at is null
  ) then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if p_service_id is not null then
    if not exists (
      select 1 from public.services s
      where s.id = p_service_id
        and s.tenant_id = p_tenant_id
    ) then
      raise exception 'CRM_SERVICE_NOT_OFFERED:not_in_tenant' using errcode = 'P0002';
    end if;
    if exists (
      select 1 from public.services s
      where s.id = p_service_id
        and s.tenant_id = p_tenant_id
        and s.is_active = false
    ) then
      raise exception 'CRM_SERVICE_NOT_OFFERED:inactive' using errcode = '22023';
    end if;
  end if;

  for i in 0..v_count - 1 loop
    v_start := (p_starts_at ->> i)::timestamptz;
    v_end := (p_ends_at ->> i)::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start then
      raise exception 'CRM_VALIDATION_FAILED: a visit must end after it starts'
        using errcode = '22023';
    end if;
    if v_start = any(v_seen) then
      raise exception 'CRM_VISIT_SLOT_TAKEN:%',
        to_char(v_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        using errcode = '23505';
    end if;
    v_seen := array_append(v_seen, v_start);
    if exists (
      select 1 from public.appointments a
      where a.tenant_id = p_tenant_id
        and a.contact_id = p_contact_id
        and a.starts_at = v_start
        and a.deleted_at is null
        and a.is_test = false
        and a.status <> 'cancelled'
    ) then
      raise exception 'CRM_VISIT_SLOT_TAKEN:%',
        to_char(v_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        using errcode = '23505';
    end if;
  end loop;

  for i in 0..v_count - 1 loop
    insert into public.appointments (
      tenant_id,
      contact_id,
      title,
      starts_at,
      ends_at,
      service_id,
      staff_user_id,
      staff_name,
      meeting_method,
      status,
      is_test
    )
    values (
      p_tenant_id,
      p_contact_id,
      p_title,
      (p_starts_at ->> i)::timestamptz,
      (p_ends_at ->> i)::timestamptz,
      p_service_id,
      p_staff_user_id,
      null,
      p_meeting_method,
      'booked',
      false
    )
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  return v_ids;
end;
$$;

revoke all on function public.save_visits(uuid, uuid, uuid, text, jsonb, jsonb, uuid, jsonb)
  from public, anon;
grant execute on function public.save_visits(uuid, uuid, uuid, text, jsonb, jsonb, uuid, jsonb)
  to authenticated, service_role;

create or replace function public.appointments_set_staff_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    if new.staff_user_id is null then
      new.staff_name := null;
      return new;
    end if;

    select coalesce(nullif(btrim(p.full_name), ''), p.email)
    into v_name
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id
    where m.user_id = new.staff_user_id
      and m.tenant_id = new.tenant_id
      and m.suspended_at is null;

    if v_name is null then
      raise exception 'CRM_STAFF_NOT_AVAILABLE: the person does not serve this business'
        using errcode = '23503';
    end if;

    new.staff_name := v_name;
    return new;
  end if;

  if new.staff_user_id is null then
    if old.staff_user_id is null then
      new.staff_name := null;
      return new;
    end if;
    -- A removed member clears only the key, so the old name stays. Any other
    -- name the caller sends with an empty key is ignored and cleared.
    if new.staff_name is distinct from old.staff_name then
      new.staff_name := null;
    end if;
    return new;
  end if;

  if old.staff_user_id is not null and new.staff_user_id = old.staff_user_id then
    -- The name stays the snapshot it was, never the caller's text.
    new.staff_name := old.staff_name;
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), p.email)
  into v_name
  from public.tenant_members m
  join public.profiles p on p.id = m.user_id
  where m.user_id = new.staff_user_id
    and m.tenant_id = new.tenant_id
    and m.suspended_at is null;

  if v_name is null then
    raise exception 'CRM_STAFF_NOT_AVAILABLE: the person does not serve this business'
      using errcode = '23503';
  end if;

  new.staff_name := v_name;
  return new;
end;
$$;

notify pgrst, 'reload schema';
