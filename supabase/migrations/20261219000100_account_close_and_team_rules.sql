-- Account close, owner leave, removal reasons and team notices (D-513).
-- Run after 20261219000000_public_abuse_limits.sql.
--
-- * profiles.closed_at closes a client login without deleting its rows or
--   removing its memberships. Support can restore it within 30 days.
-- * activity_log.reason stores the optional removal reason with the removal.
-- * team_notices holds one plain notice per recipient for the existing feed.
-- * team_remove takes an optional reason, team_leave_business lets an Owner
--   who is not the last one leave, and the last Owner can do neither. Make
--   Owner is additive, so the current Owner keeps the Owner role.

alter table public.profiles
  add column if not exists closed_at timestamptz;

alter table public.activity_log
  add column if not exists reason text check (reason is null or char_length(reason) between 1 and 240);

create table if not exists public.team_notices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('role_changed', 'handover', 'removed', 'left')),
  audience text not null check (audience in ('affected', 'owner')),
  business_name text not null check (char_length(business_name) between 1 and 200),
  role text check (role in ('client_admin', 'client_user')),
  reason text check (reason is null or char_length(reason) between 1 and 240),
  created_at timestamptz not null default now()
);

create index if not exists team_notices_user_created_idx
  on public.team_notices (user_id, created_at desc, id desc);

create index if not exists team_notices_tenant_created_idx
  on public.team_notices (tenant_id, created_at desc);

alter table public.team_notices enable row level security;

drop policy if exists team_notices_recipient_read on public.team_notices;
create policy team_notices_recipient_read on public.team_notices
  for select to authenticated
  using (user_id = auth.uid());

revoke all on public.team_notices from anon, authenticated;
grant select on public.team_notices to authenticated;
grant all on public.team_notices to service_role;

-- The feed reads only the signed-in recipient's notices, including after a
-- removal leaves them with no active business.
create or replace function public.my_team_notices()
returns table (
  id uuid,
  kind text,
  audience text,
  business_name text,
  role text,
  reason text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.kind, n.audience, n.business_name, n.role, n.reason, n.created_at
  from public.team_notices n
  where n.user_id = auth.uid()
  order by n.created_at desc, n.id desc
  limit 8;
$$;

revoke all on function public.my_team_notices() from public, anon;
grant execute on function public.my_team_notices() to authenticated, service_role;

-- One private helper: rows are only written by the security-definer team
-- functions below or the service role. It skips a deleted login safely.
create or replace function public.team_notice_insert(
  p_tenant_id uuid,
  p_user_id uuid,
  p_kind text,
  p_audience text,
  p_business_name text,
  p_role text default null,
  p_reason text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.team_notices (
    tenant_id, user_id, kind, audience, business_name, role, reason
  )
  select p_tenant_id, p_user_id, p_kind, p_audience, p_business_name, p_role, p_reason
  where exists (select 1 from auth.users u where u.id = p_user_id);
$$;

revoke all on function public.team_notice_insert(uuid, uuid, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.team_notice_insert(uuid, uuid, text, text, text, text, text)
  to service_role;

-- Close one's own account. Every business where the person is the last open
-- Owner stops the close with that business's plain line.
create or replace function public.account_close_self()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  v_closed_at timestamptz;
  v_business text;
  v_now timestamptz := now();
  v_count integer;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.closed_at into v_closed_at
  from public.profiles p
  where p.id = actor
  for update;

  if not found then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  select count(*) into v_count
  from public.tenant_members m
  where m.user_id = actor;

  if v_closed_at is not null then
    return jsonb_build_object(
      'closed_at', v_closed_at,
      'businesses', v_count,
      'already_closed', true
    );
  end if;

  select t.business_name into v_business
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = actor
    and m.role = 'client_admin'
    and t.deleted_at is null
    and not exists (
      select 1
      from public.tenant_members o
      join public.profiles op on op.id = o.user_id
      where o.tenant_id = m.tenant_id
        and o.role = 'client_admin'
        and o.user_id <> actor
        and op.closed_at is null
    )
  order by t.business_name
  limit 1;

  if v_business is not null then
    raise exception 'CRM_LAST_OWNER: %', v_business
      using errcode = '42501', detail = v_business;
  end if;

  update public.profiles
  set closed_at = v_now
  where id = actor;

  update auth.users
  set banned_until = v_now + interval '100 years'
  where id = actor;

  delete from auth.sessions where user_id = actor;

  return jsonb_build_object(
    'closed_at', v_now,
    'businesses', v_count,
    'already_closed', false
  );
end;
$$;

revoke all on function public.account_close_self() from public, anon;
grant execute on function public.account_close_self() to authenticated, service_role;

-- Support restores a closed account inside 30 days. Service role only: the
-- admin screen checks the praxis_admin session before calling this.
create or replace function public.account_restore_closed(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closed_at timestamptz;
  v_now timestamptz := now();
begin
  select p.closed_at into v_closed_at
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_closed_at is null then
    raise exception 'CRM_ACCOUNT_NOT_CLOSED' using errcode = 'P0001';
  end if;

  if v_now - v_closed_at > interval '30 days' then
    raise exception 'CRM_ACCOUNT_RESTORE_EXPIRED' using errcode = '42501';
  end if;

  update public.profiles
  set closed_at = null
  where id = p_user_id;

  update auth.users
  set banned_until = null
  where id = p_user_id;

  return jsonb_build_object(
    'restored_at', v_now,
    'user_id', p_user_id,
    'closed_at', v_closed_at
  );
end;
$$;

revoke all on function public.account_restore_closed(uuid) from public, anon, authenticated;
grant execute on function public.account_restore_closed(uuid) to service_role;

-- A closed login resolves no tenant and no tenant policy can read or write.
-- The active tenant stays the stored one only; there is no fallback business.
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
    and p.closed_at is null
    and m.suspended_at is null;
$$;

drop function if exists public.app_effective_tenant_id(uuid);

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
    and p.closed_at is null
  order by (p.active_tenant_id = m.tenant_id) desc, t.business_name;
$$;

grant execute on function public.list_my_tenants() to authenticated, service_role;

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
    select 1 from public.profiles p
    where p.id = actor and p.closed_at is null
  ) then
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

create or replace function public.profiles_active_tenant_must_be_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.active_tenant_id is not null then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.id and p.closed_at is null
    ) or not exists (
      select 1 from public.tenant_members m
      where m.user_id = new.id
        and m.tenant_id = new.active_tenant_id
        and m.suspended_at is null
    ) then
      raise exception 'CRM_UNAUTHORIZED: tenant % is not a usable membership of this user', new.active_tenant_id
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_active_tenant_membership on public.profiles;
create trigger profiles_active_tenant_membership
before insert or update of active_tenant_id on public.profiles
for each row execute function public.profiles_active_tenant_must_be_membership();

-- Make Owner is additive: the new Owner joins the existing Owners, and every
-- affected person and current Owner gets one notice.
create or replace function public.team_make_owner(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  target_role text;
  target_email text;
  v_business text;
  v_owner uuid;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select m.role, p.email into target_role, target_email
  from public.tenant_members m
  join public.profiles p on p.id = m.user_id
  where m.user_id = p_user_id and m.tenant_id = actor_tenant;

  if target_role is null then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_user_id = actor then
    raise exception 'CRM_CANNOT_DEMOTE_LAST_ADMIN' using errcode = '42501';
  end if;

  if target_role = 'client_admin' then
    raise exception 'CRM_USER_ALREADY_HAS_ROLE' using errcode = '22023';
  end if;

  select t.business_name into v_business
  from public.tenants t where t.id = actor_tenant;

  update public.tenant_members
  set role = 'client_admin'
  where user_id = p_user_id and tenant_id = actor_tenant;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'team.role_changed',
    'user',
    p_user_id,
    jsonb_build_object(
      'email', target_email,
      'old_role', 'client_user',
      'new_role', 'client_admin'
    )
  );

  perform public.team_notice_insert(
    actor_tenant, p_user_id, 'handover', 'affected', v_business, 'client_admin', null
  );

  for v_owner in
    select m.user_id
    from public.tenant_members m
    where m.tenant_id = actor_tenant
      and m.role = 'client_admin'
      and m.user_id <> p_user_id
  loop
    perform public.team_notice_insert(
      actor_tenant, v_owner, 'handover', 'owner', v_business, null, null
    );
  end loop;

  return target_email;
end;
$$;

revoke all on function public.team_make_owner(uuid) from public, anon;
grant execute on function public.team_make_owner(uuid) to authenticated, service_role;

-- A person with an active membership can leave. The last open Owner is refused.
create or replace function public.team_leave_business()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  v_business text;
  v_email text;
  v_others integer;
  v_owner uuid;
begin
  if actor is null or actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select t.business_name into v_business
  from public.tenants t where t.id = actor_tenant;

  select p.email into v_email
  from public.profiles p where p.id = actor;

  if actor_role = 'client_admin' then
    select count(*) into v_others
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id
    where m.tenant_id = actor_tenant
      and m.role = 'client_admin'
      and m.user_id <> actor
      and p.closed_at is null;

    if v_others = 0 then
      raise exception 'CRM_LAST_OWNER: %', v_business
        using errcode = '42501', detail = v_business;
    end if;
  end if;

  delete from public.tenant_members
  where user_id = actor and tenant_id = actor_tenant;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'team.left',
    'user',
    actor,
    jsonb_build_object('email', v_email, 'role', actor_role)
  );

  perform public.team_notice_insert(
    actor_tenant, actor, 'left', 'affected', v_business, actor_role, null
  );

  for v_owner in
    select m.user_id
    from public.tenant_members m
    where m.tenant_id = actor_tenant and m.role = 'client_admin'
  loop
    perform public.team_notice_insert(
      actor_tenant, v_owner, 'left', 'owner', v_business, null, null
    );
  end loop;

  return v_business;
end;
$$;

revoke all on function public.team_leave_business() from public, anon;
grant execute on function public.team_leave_business() to authenticated, service_role;

-- Removal takes an optional short reason, writes it to the activity log and
-- the removed person's notice, and tells the remaining Owners.
drop function if exists public.team_remove(uuid);

create or replace function public.team_remove(p_user_id uuid, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  target_role text;
  target_email text;
  v_business text;
  v_reason text := nullif(btrim(p_reason), '');
  v_actor_name text;
  v_target_name text;
  v_owner uuid;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_user_id = actor then
    raise exception 'CRM_CANNOT_REMOVE_OWNER' using errcode = '42501';
  end if;

  if v_reason is not null and char_length(v_reason) > 240 then
    raise exception 'CRM_VALIDATION_FAILED: the removal reason is too long'
      using errcode = '22023';
  end if;

  select m.role, p.email into target_role, target_email
  from public.tenant_members m
  join public.profiles p on p.id = m.user_id
  where m.user_id = p_user_id and m.tenant_id = actor_tenant;

  if target_role is null then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if target_role = 'client_admin' then
    raise exception 'CRM_CANNOT_REMOVE_OWNER' using errcode = '42501';
  end if;

  select t.business_name into v_business
  from public.tenants t where t.id = actor_tenant;

  select coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.email), ''), 'Team member')
  into v_actor_name
  from public.profiles p where p.id = actor;

  select coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.email), ''), 'Team member')
  into v_target_name
  from public.profiles p where p.id = p_user_id;

  delete from public.tenant_members
  where user_id = p_user_id and tenant_id = actor_tenant;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'team.removed',
    'user',
    p_user_id,
    jsonb_build_object('email', target_email, 'reason', v_reason)
  );

  insert into public.activity_log (
    tenant_id, actor_user_id, actor_name, action, target_type, target_label, reason
  )
  values (
    actor_tenant,
    actor,
    left(v_actor_name, 200),
    'team.removed',
    'team',
    left(v_target_name, 240),
    v_reason
  );

  perform public.team_notice_insert(
    actor_tenant, p_user_id, 'removed', 'affected', v_business, target_role, v_reason
  );

  for v_owner in
    select m.user_id
    from public.tenant_members m
    where m.tenant_id = actor_tenant and m.role = 'client_admin'
  loop
    perform public.team_notice_insert(
      actor_tenant, v_owner, 'removed', 'owner', v_business, null, null
    );
  end loop;

  return target_email;
end;
$$;

revoke all on function public.team_remove(uuid, text) from public, anon;
grant execute on function public.team_remove(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
