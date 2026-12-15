-- The business word for the work (visit, session, call, project, booking) and
-- the way the work happens on a calendar entry. The word is stored as a key,
-- never as copy; every screen reads the copy from lib/visit-words.ts.

alter table public.tenants
  add column if not exists work_word text not null default 'visit';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tenants_work_word_check'
      and conrelid = 'public.tenants'::regclass
  ) then
    alter table public.tenants
      add constraint tenants_work_word_check
      check (work_word in ('visit', 'session', 'call', 'project', 'booking'));
  end if;
end;
$$;

drop function if exists public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text
);

create function public.update_tenant_settings(
  p_tenant_id uuid,
  p_business_name text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_notify_email text,
  p_notify_phone text,
  p_booking_link text,
  p_review_link text,
  p_brand_color text,
  p_theme text default null,
  p_mode text default null,
  p_business_address text default null,
  p_business_phone text default null,
  p_business_hours jsonb default null,
  p_message_name text default null,
  p_timezone text default null,
  p_work_word text default null
)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.tenants;
begin
  if auth.uid() is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not public.is_praxis_admin()
     and (
       public.app_current_tenant_id() is distinct from p_tenant_id
       or public.app_current_role() <> 'client_admin'
     ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_brand_color is not null and p_brand_color !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_theme is not null and p_theme not in ('charcoal', 'midnight', 'sand', 'forest') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_mode is not null and p_mode not in ('light', 'dark') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_work_word is not null and p_work_word not in ('visit', 'session', 'call', 'project', 'booking') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  update public.tenants set
    business_name = coalesce(nullif(trim(p_business_name), ''), business_name),
    contact_name = nullif(trim(p_contact_name), ''),
    contact_email = nullif(trim(p_contact_email), ''),
    contact_phone = nullif(trim(p_contact_phone), ''),
    notify_email = nullif(trim(p_notify_email), ''),
    notify_phone = nullif(trim(p_notify_phone), ''),
    booking_link = nullif(trim(p_booking_link), ''),
    review_link = nullif(trim(p_review_link), ''),
    brand_color = coalesce(p_brand_color, brand_color),
    theme = coalesce(p_theme, theme),
    mode = coalesce(p_mode, mode),
    business_address = nullif(trim(p_business_address), ''),
    business_phone = nullif(trim(p_business_phone), ''),
    business_hours = coalesce(p_business_hours, business_hours),
    message_name = nullif(trim(p_message_name), ''),
    timezone = coalesce(nullif(trim(p_timezone), ''), timezone),
    work_word = coalesce(p_work_word, work_word),
    updated_at = now()
  where id = p_tenant_id
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return updated;
end;
$$;

revoke all on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text, text
) from public, anon;
grant execute on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text, text
) to authenticated, service_role;

drop function if exists public.save_visits(uuid, uuid, uuid, text, jsonb, jsonb, uuid);

create function public.save_visits(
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

  for i in 0..v_count - 1 loop
    v_start := (p_starts_at ->> i)::timestamptz;
    v_end := (p_ends_at ->> i)::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start then
      raise exception 'CRM_VALIDATION_FAILED: a visit must end after it starts'
        using errcode = '22023';
    end if;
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

notify pgrst, 'reload schema';
