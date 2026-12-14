-- The client team screen (agents/specs/users-and-roles.md, batch 1). The
-- tenant_members policy lets a person read only their own row, so the Owner
-- needs one read that returns the people of the session's tenant, and one
-- writer for a role change and one for an invite. Each function guards the
-- role itself, so the page check is not the only lock.

create or replace function public.team_list_people()
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
begin
  if actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return query
    select m.user_id, p.full_name, p.email, m.role, m.created_at
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id
    where m.tenant_id = actor_tenant
    order by (m.role = 'client_admin') desc,
             lower(coalesce(nullif(btrim(p.full_name), ''), p.email));
end;
$$;

revoke all on function public.team_list_people() from public, anon;
grant execute on function public.team_list_people() to authenticated, service_role;

-- One Owner per business is a rule of this write path. The new Owner is
-- written first and the actor second inside one transaction, so a business
-- never holds no Owner and a half-done change cannot be stored. The actor can
-- never demote themselves alone, which is the last Owner rule.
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

  update public.tenant_members
  set role = 'client_admin'
  where user_id = p_user_id and tenant_id = actor_tenant;

  update public.tenant_members
  set role = 'client_user'
  where user_id = actor and tenant_id = actor_tenant;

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

  return target_email;
end;
$$;

revoke all on function public.team_make_owner(uuid) from public, anon;
grant execute on function public.team_make_owner(uuid) to authenticated, service_role;

-- An invite is a row, not a mail, in batch 1. The mail set belongs to another
-- chat, so the token hash is a random value that no link uses yet; the send
-- step must write the real one. The unique index tenant_invites_one_live_idx
-- is the backstop for two presses at once.
create or replace function public.team_invite(p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  v_email text := lower(btrim(p_email));
  v_id uuid;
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

  insert into public.tenant_invites (tenant_id, email, role, invited_by, token_hash)
  values (
    actor_tenant,
    v_email,
    'client_user',
    actor,
    md5(random()::text) || md5(clock_timestamp()::text)
  )
  returning id into v_id;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'team.invited',
    'tenant_invite',
    v_id,
    jsonb_build_object('email', v_email, 'role', 'client_user')
  );

  return v_id;
end;
$$;

revoke all on function public.team_invite(text) from public, anon;
grant execute on function public.team_invite(text) to authenticated, service_role;

notify pgrst, 'reload schema';
