-- Pending invites on the Team screen (Owner request 25 Dec 2026). An Owner
-- can resend an open or expired invite and cancel it. Resend sends a fresh
-- code before the row is touched, so a failed send leaves the old invite
-- exactly as it was. Every function checks the Owner role itself.

create or replace function public.team_invite_resend_prepare(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  inv public.tenant_invites;
  v_code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
  v_business text;
  v_inviter text;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into inv
  from public.tenant_invites
  where id = p_invite_id
    and tenant_id = actor_tenant
    and accepted_at is null
  for update;

  if not found then
    raise exception 'CRM_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id
    where m.tenant_id = actor_tenant and lower(p.email) = lower(inv.email)
  ) then
    raise exception 'CRM_USER_ALREADY_HAS_ROLE: this person is already in the team'
      using errcode = '22023';
  end if;

  select t.business_name into v_business from public.tenants t where t.id = actor_tenant;
  select coalesce(nullif(btrim(p.full_name), ''), p.email) into v_inviter
  from public.profiles p where p.id = actor;

  return jsonb_build_object(
    'invite_id', inv.id,
    'email', inv.email,
    'role', inv.role,
    'code', v_code,
    'expires_at', now() + interval '7 days',
    'business_name', v_business,
    'inviter_name', v_inviter,
    'expired', inv.expires_at <= now()
  );
end;
$$;

revoke all on function public.team_invite_resend_prepare(uuid) from public, anon;
grant execute on function public.team_invite_resend_prepare(uuid) to authenticated, service_role;

-- Called only after the resend mail leaves. It rotates the code and token,
-- sets the new seven-day window, clears any lock and records the resend.
create or replace function public.team_invite_resend_commit(p_invite_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  v_email text;
  v_expires_at timestamptz;
  v_sent_at timestamptz;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_code is null or p_code !~ '^[0-9]{6}$' then
    raise exception 'CRM_VALIDATION_FAILED: the code is not valid' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.tenant_invites i
    join public.profiles p on lower(p.email) = lower(i.email)
    join public.tenant_members m on m.user_id = p.id and m.tenant_id = i.tenant_id
    where i.id = p_invite_id and i.tenant_id = actor_tenant
  ) then
    raise exception 'CRM_USER_ALREADY_HAS_ROLE: this person is already in the team'
      using errcode = '22023';
  end if;

  update public.tenant_invites
  set token_hash = md5(random()::text) || md5(clock_timestamp()::text),
      code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex'),
      expires_at = now() + interval '7 days',
      sent_at = now(),
      failed_attempts = 0,
      locked_until = null,
      invited_by = actor
  where id = p_invite_id
    and tenant_id = actor_tenant
    and accepted_at is null
  returning email, expires_at, sent_at into v_email, v_expires_at, v_sent_at;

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
    'team.invite_resent',
    'tenant_invite',
    p_invite_id,
    jsonb_build_object('email', v_email, 'role', 'client_user')
  );

  return jsonb_build_object(
    'invite_id', p_invite_id,
    'email', v_email,
    'expires_at', v_expires_at,
    'sent_at', v_sent_at
  );
end;
$$;

revoke all on function public.team_invite_resend_commit(uuid, text) from public, anon;
grant execute on function public.team_invite_resend_commit(uuid, text) to authenticated, service_role;

-- Cancel deletes the row, so the link stops working at once. An already
-- accepted invite is not deleted.
create or replace function public.team_invite_cancel(p_invite_id uuid)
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

  delete from public.tenant_invites
  where id = p_invite_id
    and tenant_id = actor_tenant
    and accepted_at is null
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
    'team.invite_cancelled',
    'tenant_invite',
    p_invite_id,
    jsonb_build_object('email', v_email, 'role', 'client_user')
  );

  return v_email;
end;
$$;

revoke all on function public.team_invite_cancel(uuid) from public, anon;
grant execute on function public.team_invite_cancel(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
