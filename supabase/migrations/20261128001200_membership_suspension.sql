-- Suspension moves from the shared login to the membership (tenant membership
-- spec extension). Being suspended in one business must not lock the login out
-- of its other businesses; the auth ban is kept only for a login with no usable
-- membership left, which the admin action applies.
--
-- Everything here is idempotent. Supabase runs the file in one transaction.

alter table public.tenant_members
  add column if not exists suspended_at timestamptz;

-- Every suspension before this migration was an account-wide ban, so it applies
-- to every membership that login holds. Nothing is cleared here: the ban is
-- lifted by an admin unsuspending them, not silently by a migration. The guard
-- keeps a re-run after the column is dropped below from failing.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'suspended_at'
  ) then
    update public.tenant_members m
    set suspended_at = p.suspended_at
    from public.profiles p
    where p.id = m.user_id
      and p.suspended_at is not null
      and m.suspended_at is null;
  end if;
end $$;

-- The tenant every policy and every screen must agree on: the stored active
-- tenant while it is usable, otherwise the login's oldest usable membership.
-- Resolving the fallback here, not in the app, keeps RLS and the UI on the same
-- business when the active membership is suspended.
create or replace function public.app_effective_tenant_id(p_user_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.active_tenant_id
      from public.profiles p
      join public.tenant_members m
        on m.user_id = p.id and m.tenant_id = p.active_tenant_id
      where p.id = p_user_id
        and m.suspended_at is null
    ),
    (
      select m.tenant_id
      from public.tenant_members m
      where m.user_id = p_user_id
        and m.suspended_at is null
      order by m.created_at, m.tenant_id
      limit 1
    )
  );
$$;

-- Only the functions below call this, always with auth.uid(), so it is not
-- exposed to a client that could name another user's id.
revoke all on function public.app_effective_tenant_id(uuid) from public, anon, authenticated;

create or replace function public.app_current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select public.app_effective_tenant_id(auth.uid());
$$;

-- The role follows the effective membership, so the same person can be an owner
-- in one business and staff in another. A praxis_admin has no membership and
-- keeps the role on their profile.
create or replace function public.app_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select m.role
      from public.tenant_members m
      where m.user_id = auth.uid()
        and m.tenant_id = public.app_effective_tenant_id(auth.uid())
    ),
    (select role from public.profiles where id = auth.uid() and role = 'praxis_admin')
  );
$$;

-- The switcher offers only businesses this login can enter, and marks the one
-- the database resolves as active.
create or replace function public.list_my_tenants()
returns table (tenant_id uuid, business_name text, role text, is_active boolean)
language sql
stable
security definer
set search_path = public
as $$
  with effective as (
    select public.app_effective_tenant_id(auth.uid()) as tenant_id
  )
  select m.tenant_id, t.business_name, m.role, (effective.tenant_id = m.tenant_id)
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  cross join effective
  where m.user_id = auth.uid()
    and m.suspended_at is null
  order by (effective.tenant_id = m.tenant_id) desc, t.business_name;
$$;

-- The business the app had to move away from, so the client layout can name it
-- instead of switching silently. Returns a row only when the stored active
-- membership is suspended.
create or replace function public.my_suspended_active_tenant()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select t.business_name
  from public.profiles p
  join public.tenant_members m
    on m.user_id = p.id and m.tenant_id = p.active_tenant_id
  join public.tenants t on t.id = m.tenant_id
  where p.id = auth.uid()
    and m.suspended_at is not null;
$$;

revoke all on function public.my_suspended_active_tenant() from public, anon;
grant execute on function public.my_suspended_active_tenant() to authenticated;

-- Switching into a suspended business is refused here as well as in the app.
create or replace function public.set_active_tenant(p_tenant_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.tenant_members m
    where m.user_id = actor
      and m.tenant_id = p_tenant_id
      and m.suspended_at is null
  ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.profiles set active_tenant_id = p_tenant_id where id = actor;
  return p_tenant_id;
end;
$$;

revoke all on function public.set_active_tenant(uuid) from public, anon;
grant execute on function public.set_active_tenant(uuid) to authenticated, service_role;

-- The backstop refuses a suspended membership too, not only a missing one.
create or replace function public.profiles_active_tenant_must_be_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.active_tenant_id is not null
     and not exists (
       select 1 from public.tenant_members m
       where m.user_id = new.id
         and m.tenant_id = new.active_tenant_id
         and m.suspended_at is null
     ) then
    raise exception 'CRM_UNAUTHORIZED: tenant % is not a usable membership of this user', new.active_tenant_id
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_active_tenant_membership on public.profiles;
create trigger profiles_active_tenant_membership
before insert or update of active_tenant_id on public.profiles
for each row execute function public.profiles_active_tenant_must_be_membership();

-- Beta providers follow the same effective tenant as every other policy, so a
-- suspended active business does not hide a provider the fallback business has.
drop policy if exists providers_client_read on public.providers;
create policy providers_client_read on public.providers
  for select to authenticated
  using (
    status = 'available'
    or (status = 'beta' and (enabled_for is null or enabled_for = '{}'))
    or (status = 'beta' and public.app_current_tenant_id() = any (enabled_for))
  );

-- The Users table shows Suspended for this business, not for every business the
-- login holds.
create or replace function public.admin_list_tenant_users(p_tenant_id uuid)
returns table (
  id uuid,
  email text,
  full_name text,
  role text,
  suspended_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.email, p.full_name, m.role, m.suspended_at, u.last_sign_in_at
  from public.tenant_members m
  join public.profiles p on p.id = m.user_id
  join auth.users u on u.id = p.id
  where m.tenant_id = p_tenant_id
  order by (m.role = 'client_admin') desc, p.email;
$$;

revoke all on function public.admin_list_tenant_users(uuid) from public, anon, authenticated;
grant execute on function public.admin_list_tenant_users(uuid) to service_role;

-- The membership column is the only suspension state now. The rows above hold
-- every legacy suspension, so the old profile flag has no reader left to keep.
alter table public.profiles drop column if exists suspended_at;
