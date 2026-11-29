-- A login with no usable active membership must choose a business. The database
-- no longer falls back to another membership, so RLS and the screen agree on
-- "nothing selected" until the switcher writes one.
--
-- Every statement is idempotent. Supabase runs the file in one transaction.

-- A legacy auth ban was an account-wide suspension before memberships carried
-- the flag. Backfill it onto every membership, preserving the ban itself.
update public.tenant_members m
set suspended_at = now()
from auth.users u
where u.id = m.user_id
  and u.banned_until is not null
  and u.banned_until > now()
  and m.suspended_at is null;

-- 01200 already drops the profile flag after its own backfill. This guard keeps
-- the migration correct if that drop has not run yet, and the drop below stays
-- after both backfills either way.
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

alter table public.profiles drop column if exists suspended_at;

-- The active tenant is only the stored one, and only while its membership is
-- usable. A suspended or missing active membership resolves to null, which is
-- the gate signal; no other membership is selected on the user's behalf.
create or replace function public.app_current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.active_tenant_id
  from public.profiles p
  join public.tenant_members m
    on m.user_id = p.id
   and m.tenant_id = p.active_tenant_id
  where p.id = auth.uid()
    and m.suspended_at is null;
$$;

-- The role follows the resolved tenant. A praxis_admin has no membership and
-- keeps the role on their profile; a client with no active business has none.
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
        and m.tenant_id = public.app_current_tenant_id()
    ),
    (select role from public.profiles where id = auth.uid() and role = 'praxis_admin')
  );
$$;

-- The switcher and the choose-business gate offer only usable memberships. None
-- is marked active while the stored active membership is unusable.
create or replace function public.list_my_tenants()
returns table (tenant_id uuid, business_name text, role text, is_active boolean)
language sql
stable
security definer
set search_path = public
as $$
  select m.tenant_id, t.business_name, m.role, coalesce(p.active_tenant_id = m.tenant_id, false)
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid()
    and m.suspended_at is null
  order by (p.active_tenant_id = m.tenant_id) desc, t.business_name;
$$;

-- No caller reads the fallback helper after this migration.
drop function if exists public.app_effective_tenant_id(uuid);
