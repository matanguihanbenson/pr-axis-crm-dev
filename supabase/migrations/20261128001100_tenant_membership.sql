-- Tenant membership: one login, several businesses (tenant membership spec §3).
-- Supabase runs each migration file inside one transaction, so a failure here
-- leaves the database exactly as it was. Every statement is idempotent.
--
-- The shared tenant functions app_current_tenant_id() and app_current_role()
-- are replaced here rather than each policy, because every tenant-scoped
-- policy resolves through them; changing the functions changes every policy in
-- one place and cannot skip one. No policy is widened.

create table if not exists public.tenant_members (
  user_id uuid not null references auth.users (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  role text not null check (role in ('client_admin', 'client_user')),
  created_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);

create index if not exists tenant_members_tenant_idx on public.tenant_members (tenant_id);

alter table public.tenant_members enable row level security;

drop policy if exists tenant_members_self_read on public.tenant_members;
create policy tenant_members_self_read on public.tenant_members
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists tenant_members_admin_all on public.tenant_members;
create policy tenant_members_admin_all on public.tenant_members
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.tenant_members to authenticated;
grant select, insert, update, delete on public.tenant_members to service_role;

-- One membership per existing profile that already has a tenant. A profile
-- with no tenant (every profile in dev before this migration) creates none.
insert into public.tenant_members (user_id, tenant_id, role)
select p.id, p.tenant_id,
       case when p.role = 'client_user' then 'client_user' else 'client_admin' end
from public.profiles p
where p.tenant_id is not null
  and p.role in ('client_admin', 'client_user')
on conflict (user_id, tenant_id) do nothing;

alter table public.profiles
  add column if not exists active_tenant_id uuid references public.tenants (id) on delete set null;

update public.profiles p
set active_tenant_id = p.tenant_id
where p.active_tenant_id is null
  and p.tenant_id is not null
  and exists (
    select 1 from public.tenant_members m
    where m.user_id = p.id and m.tenant_id = p.tenant_id
  );

-- The switcher checks membership itself; this trigger is the backstop that
-- stops any other write path pointing a profile at a business it does not
-- belong to.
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
       where m.user_id = new.id and m.tenant_id = new.active_tenant_id
     ) then
    raise exception 'CRM_UNAUTHORIZED: tenant % is not a membership of this user', new.active_tenant_id
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_active_tenant_membership on public.profiles;
create trigger profiles_active_tenant_membership
before insert or update of active_tenant_id on public.profiles
for each row execute function public.profiles_active_tenant_must_be_membership();

create or replace function public.app_current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select active_tenant_id from public.profiles where id = auth.uid();
$$;

-- The active membership decides the role, so the same person can be an owner
-- in one business and staff in another. A praxis_admin has no active tenant
-- and keeps the role on their profile.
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
      from public.profiles p
      join public.tenant_members m
        on m.user_id = p.id and m.tenant_id = p.active_tenant_id
      where p.id = auth.uid()
    ),
    (select role from public.profiles where id = auth.uid())
  );
$$;

-- The business list for the switcher. Security definer because a client's
-- tenants policy returns only the active tenant row, and the switcher needs
-- the names of the others the same login belongs to.
create or replace function public.list_my_tenants()
returns table (tenant_id uuid, business_name text, role text, is_active boolean)
language sql
stable
security definer
set search_path = public
as $$
  select m.tenant_id, t.business_name, m.role, (p.active_tenant_id = m.tenant_id)
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid()
  order by (p.active_tenant_id = m.tenant_id) desc, t.business_name;
$$;

grant execute on function public.list_my_tenants() to authenticated, service_role;

-- The only writer of profiles.active_tenant_id. The membership check is the
-- same one the switcher action makes; the trigger above repeats it as a
-- backstop.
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
    where m.user_id = actor and m.tenant_id = p_tenant_id
  ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.profiles set active_tenant_id = p_tenant_id where id = actor;
  return p_tenant_id;
end;
$$;

revoke all on function public.set_active_tenant(uuid) from public, anon;
grant execute on function public.set_active_tenant(uuid) to authenticated, service_role;

-- Beta providers are enabled per tenant, so this is the same tenant the app is
-- showing, not the login's home tenant.
drop policy if exists providers_client_read on public.providers;
create policy providers_client_read on public.providers
  for select to authenticated
  using (
    status = 'available'
    or (status = 'beta' and (enabled_for is null or enabled_for = '{}'))
    or (
      status = 'beta'
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.active_tenant_id = any (providers.enabled_for)
      )
    )
  );

-- The client contact delete resolves the actor from the active tenant now. The
-- body is unchanged otherwise, including the audit row it writes.
create or replace function public.set_tenant_contact_deleted(
  p_contact_id uuid,
  p_deleted boolean
)
returns public.contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_tenant uuid;
  updated public.contacts;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();
  actor_tenant := public.app_current_tenant_id();

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.contacts as c
     set deleted_at = case when p_deleted then now() else null end
   where c.id = p_contact_id
     and c.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    case when p_deleted then 'contact.deleted' else 'contact.restored' end,
    'contact',
    updated.id,
    jsonb_build_object('name', updated.name)
  );

  return updated;
end;
$$;

revoke all on function public.set_tenant_contact_deleted(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_contact_deleted(uuid, boolean)
  to authenticated, service_role;

-- The Users table lists the tenant's members, which is now a membership fact,
-- not a profiles.tenant_id fact.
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
  select p.id, p.email, p.full_name, m.role, p.suspended_at, u.last_sign_in_at
  from public.tenant_members m
  join public.profiles p on p.id = m.user_id
  join auth.users u on u.id = p.id
  where m.tenant_id = p_tenant_id
  order by (m.role = 'client_admin') desc, p.email;
$$;

revoke all on function public.admin_list_tenant_users(uuid) from public, anon, authenticated;
grant execute on function public.admin_list_tenant_users(uuid) to service_role;
