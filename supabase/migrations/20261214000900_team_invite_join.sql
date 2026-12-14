-- The invite becomes real (agents/specs/users-and-roles.md, batch 2). A row in
-- tenant_invites now carries a six-digit code and the join path that reads it.
-- The code is hashed, a wrong code is counted, and three wrong codes lock the
-- invite for fifteen minutes. Every function that writes checks the caller.

alter table public.tenant_invites
  add column if not exists code_hash text,
  add column if not exists sent_at timestamptz,
  add column if not exists failed_attempts integer not null default 0,
  add column if not exists locked_until timestamptz;

-- Batch 1 returned only the row id and no code. The return type changes, so the
-- old function is dropped rather than replaced.
drop function if exists public.team_invite(text);

-- The Owner's writer. It stores the code, never the plain code in clear text,
-- and returns what the caller needs to send the mail: the code, the business
-- name and the inviter's name. Nothing is audited here: a row that never got a
-- mail must not read as an invite that went out.
create or replace function public.team_invite(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  v_email text := lower(btrim(p_email));
  v_code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
  v_id uuid;
  v_business text;
  v_inviter text;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if v_email is null or v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'CRM_VALIDATION_FAILED: the email address is not valid'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id
    where m.tenant_id = actor_tenant and lower(p.email) = v_email
  ) then
    raise exception 'CRM_USER_ALREADY_HAS_ROLE: this person is already in the team'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.tenant_invites i
    where i.tenant_id = actor_tenant
      and lower(i.email) = v_email
      and i.accepted_at is null
  ) then
    raise exception 'CRM_INVITE_ALREADY_OPEN' using errcode = '23505';
  end if;

  insert into public.tenant_invites (
    tenant_id, email, role, invited_by, token_hash, code_hash
  )
  values (
    actor_tenant,
    v_email,
    'client_user',
    actor,
    md5(random()::text) || md5(clock_timestamp()::text),
    encode(sha256(convert_to(v_code, 'UTF8')), 'hex')
  )
  returning id into v_id;

  select t.business_name into v_business from public.tenants t where t.id = actor_tenant;
  select coalesce(nullif(btrim(p.full_name), ''), p.email) into v_inviter
  from public.profiles p where p.id = actor;

  return jsonb_build_object(
    'invite_id', v_id,
    'email', v_email,
    'code', v_code,
    'expires_at', now() + interval '7 days',
    'business_name', v_business,
    'inviter_name', v_inviter
  );
end;
$$;

revoke all on function public.team_invite(text) from public, anon;
grant execute on function public.team_invite(text) to authenticated, service_role;

-- The mail left, so the row is marked and the audit row is written. The action
-- calls this only after the sender reported success.
create or replace function public.team_invite_mark_sent(p_invite_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  v_email text;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.tenant_invites
  set sent_at = now()
  where id = p_invite_id and tenant_id = actor_tenant and accepted_at is null
  returning email into v_email;

  if v_email is null then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'team.invited',
    'tenant_invite',
    p_invite_id,
    jsonb_build_object('email', v_email, 'role', 'client_user')
  );

  return v_email;
end;
$$;

revoke all on function public.team_invite_mark_sent(uuid) from public, anon;
grant execute on function public.team_invite_mark_sent(uuid) to authenticated, service_role;

-- A mail that did not leave deletes its row, so no open link is left behind.
create or replace function public.team_invite_delete(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  delete from public.tenant_invites
  where id = p_invite_id and tenant_id = actor_tenant and accepted_at is null;
end;
$$;

revoke all on function public.team_invite_delete(uuid) from public, anon;
grant execute on function public.team_invite_delete(uuid) to authenticated, service_role;

-- The join page reads the one invite its link names. The caller is the server
-- with the service role: a visitor holds no session and no tenant.
create or replace function public.team_invite_for_join(p_invite_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  inv public.tenant_invites;
  v_business text;
  v_inviter text;
  v_status text;
begin
  select * into inv from public.tenant_invites where id = p_invite_id;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;

  v_status := case
    when inv.accepted_at is not null then 'accepted'
    when inv.expires_at <= now() then 'expired'
    when inv.locked_until is not null and inv.locked_until > now() then 'locked'
    else 'open'
  end;

  select t.business_name into v_business from public.tenants t where t.id = inv.tenant_id;
  select coalesce(nullif(btrim(p.full_name), ''), p.email) into v_inviter
  from public.profiles p where p.id = inv.invited_by;

  return jsonb_build_object(
    'status', v_status,
    'email', inv.email,
    'business_name', v_business,
    'inviter_name', v_inviter
  );
end;
$$;

revoke all on function public.team_invite_for_join(uuid) from public, anon, authenticated;
grant execute on function public.team_invite_for_join(uuid) to service_role;

-- The code check. A wrong code counts, and the third one locks the invite for
-- fifteen minutes. A used code and an expired code are refused by name, so the
-- page can say what to do.
create or replace function public.team_join_code(p_invite_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.tenant_invites;
  v_business text;
begin
  select * into inv from public.tenant_invites where id = p_invite_id for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if inv.accepted_at is not null then
    return jsonb_build_object('status', 'accepted');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if inv.locked_until is not null and inv.locked_until > now() then
    return jsonb_build_object('status', 'locked');
  end if;

  if inv.code_hash is null
     or inv.code_hash <> encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex') then
    update public.tenant_invites
    set failed_attempts = inv.failed_attempts + 1,
        locked_until = case
          when inv.failed_attempts + 1 >= 3 then now() + interval '15 minutes'
          else null
        end
    where id = inv.id;
    return jsonb_build_object(
      'status', case when inv.failed_attempts + 1 >= 3 then 'locked' else 'wrong' end
    );
  end if;

  update public.tenant_invites
  set failed_attempts = 0, locked_until = null
  where id = inv.id;

  select t.business_name into v_business from public.tenants t where t.id = inv.tenant_id;

  return jsonb_build_object(
    'status', 'ok',
    'email', inv.email,
    'tenant_id', inv.tenant_id,
    'role', inv.role,
    'business_name', v_business
  );
end;
$$;

revoke all on function public.team_join_code(uuid, text) from public, anon, authenticated;
grant execute on function public.team_join_code(uuid, text) to service_role;

-- The membership, the name and the used invite in one transaction. The Auth
-- user is made by the action first, because SQL cannot make a login; this
-- function is what makes that login a person of the business.
create or replace function public.team_join_accept(
  p_invite_id uuid,
  p_code text,
  p_name text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.tenant_invites;
  v_name text := nullif(btrim(p_name), '');
  v_exists boolean;
begin
  select * into inv from public.tenant_invites where id = p_invite_id for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if inv.accepted_at is not null then
    return jsonb_build_object('status', 'accepted');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if inv.locked_until is not null and inv.locked_until > now() then
    return jsonb_build_object('status', 'locked');
  end if;
  if inv.code_hash is null
     or inv.code_hash <> encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex') then
    return jsonb_build_object('status', 'wrong');
  end if;

  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = inv.tenant_id and m.user_id = p_user_id
  ) into v_exists;
  if v_exists then
    return jsonb_build_object('status', 'in_team');
  end if;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (inv.tenant_id, p_user_id, 'client_user');

  update public.profiles
  set full_name = coalesce(v_name, nullif(btrim(full_name), ''), full_name),
      tenant_id = coalesce(tenant_id, inv.tenant_id),
      active_tenant_id = coalesce(active_tenant_id, inv.tenant_id)
  where id = p_user_id;

  update public.tenant_invites
  set accepted_at = now()
  where id = inv.id;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    inv.tenant_id,
    p_user_id,
    'client_user',
    'team.joined',
    'user',
    p_user_id,
    jsonb_build_object('email', inv.email, 'role', 'client_user')
  );

  return jsonb_build_object('status', 'ok', 'tenant_id', inv.tenant_id);
end;
$$;

revoke all on function public.team_join_accept(uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.team_join_accept(uuid, text, text, uuid) to service_role;

-- Remove is a Member's press only. The Owner cannot be removed and cannot
-- remove themselves, so the business always keeps one Owner.
create or replace function public.team_remove(p_user_id uuid)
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
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_user_id = actor then
    raise exception 'CRM_CANNOT_REMOVE_OWNER' using errcode = '42501';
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
    jsonb_build_object('email', target_email)
  );

  return target_email;
end;
$$;

revoke all on function public.team_remove(uuid) from public, anon;
grant execute on function public.team_remove(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
