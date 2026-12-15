-- Who serves a visit (T-173). A visit may name one person of the business. The
-- id is held to the business's own membership by a composite foreign key, so a
-- staff id from another business is refused by the database, not only by the
-- app. The name is kept as a snapshot: a removed person leaves the membership,
-- the key is cleared, and the old visit still reads the name it had.
--
-- Every statement is idempotent. Supabase runs the file in one transaction.

alter table public.appointments
  add column if not exists staff_user_id uuid,
  add column if not exists staff_name text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'appointments_staff_member_fkey'
  ) then
    alter table public.appointments
      add constraint appointments_staff_member_fkey
      foreign key (staff_user_id, tenant_id)
      references public.tenant_members (user_id, tenant_id)
      on delete set null (staff_user_id);
  end if;
end $$;

create index if not exists appointments_tenant_staff_idx
  on public.appointments (tenant_id, staff_user_id)
  where staff_user_id is not null;

-- The name is written from the person's profile, never from the caller, so the
-- app cannot put a different name on a visit. A person who is not an active
-- member of this business is refused here as well as by the key above.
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
  elsif new.staff_user_id is not distinct from old.staff_user_id then
    -- An unchanged person keeps the name the visit already holds. A status
    -- change or a later edit never erases it.
    if new.staff_user_id is null then
      return new;
    end if;
    new.staff_name := coalesce(new.staff_name, old.staff_name);
    return new;
  end if;

  if new.staff_user_id is null then
    -- The app set the visit to Nobody yet and sent staff_name null. A removed
    -- membership clears only the id through the key, so the name stays.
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

drop trigger if exists appointments_staff_name on public.appointments;
create trigger appointments_staff_name
before insert or update of staff_user_id, tenant_id, staff_name on public.appointments
for each row execute function public.appointments_set_staff_name();

notify pgrst, 'reload schema';
