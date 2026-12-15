-- One press saves one visit or a repeat of visits (T-174). The write is one
-- function, so a failure on any visit leaves none of them behind. The rule
-- that one person cannot have two live visits at the same moment is checked
-- here for the whole press; the refusal names the moment the caller formats.
--
-- Security invoker: the caller's RLS and grants still apply to every read and
-- write inside the function. Each statement is idempotent on re-run.

create or replace function public.save_visits(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_service_id uuid,
  p_title text,
  p_starts_at jsonb,
  p_ends_at jsonb,
  p_staff_user_id uuid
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
      'booked',
      false
    )
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  return v_ids;
end;
$$;

revoke all on function public.save_visits(uuid, uuid, uuid, text, jsonb, jsonb, uuid)
  from public, anon;
grant execute on function public.save_visits(uuid, uuid, uuid, text, jsonb, jsonb, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
