-- One answer for the work every page shares: is the session still alive, who is
-- signed in, which business is active, what role the member holds, its plan and
-- its module and feature flags. The app makes one call per request instead of
-- five.
--
-- It takes no tenant id: the user comes from the session, and the business comes
-- only from that user's own membership rows. A dead or missing session returns
-- just `session_active: false`, and a member with no usable business gets no
-- business, no role and no flags. Tokens are stripped from the business row.

create or replace function public.app_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_session_id text;
  v_profile public.profiles;
  v_businesses jsonb;
  v_tenant_id uuid;
  v_role text;
  v_tenant public.tenants;
begin
  if v_uid is null then
    return jsonb_build_object('session_active', false);
  end if;

  begin
    v_session_id := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
  exception when others then
    v_session_id := null;
  end;

  -- SEC-101. A revoked session stops here, on this request.
  if v_session_id is null or not exists (
    select 1 from auth.sessions s where s.user_id = v_uid and s.id::text = v_session_id
  ) then
    return jsonb_build_object('session_active', false);
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    return jsonb_build_object('session_active', true, 'user_id', v_uid, 'profile', null);
  end if;

  v_businesses := coalesce(
    (select jsonb_agg(jsonb_build_object(
        'tenant_id', b.tenant_id,
        'business_name', b.business_name,
        'role', b.role,
        'is_active', b.is_active,
        'logo_url', t.logo_url))
      from public.list_my_tenants() b
      join public.tenants t on t.id = b.tenant_id),
    '[]'::jsonb
  );

  select b.tenant_id, b.role into v_tenant_id, v_role
    from public.list_my_tenants() b
   where b.is_active
   limit 1;

  if v_tenant_id is null then
    return jsonb_build_object(
      'session_active', true,
      'user_id', v_uid,
      'email', coalesce(auth.jwt() ->> 'email', v_profile.email),
      'profile', to_jsonb(v_profile),
      'tenant', null,
      'role', null,
      'businesses', v_businesses
    );
  end if;

  select * into v_tenant from public.tenants where id = v_tenant_id;
  if v_tenant.id is null then
    return jsonb_build_object(
      'session_active', true,
      'user_id', v_uid,
      'email', coalesce(auth.jwt() ->> 'email', v_profile.email),
      'profile', to_jsonb(v_profile),
      'tenant', null,
      'role', null,
      'businesses', v_businesses
    );
  end if;

  return jsonb_build_object(
    'session_active', true,
    'user_id', v_uid,
    'email', coalesce(auth.jwt() ->> 'email', v_profile.email),
    'profile', to_jsonb(v_profile),
    'tenant', to_jsonb(v_tenant) - 'review_token' - 'preview_token' - 'booking_token',
    'role', v_role,
    'businesses', v_businesses,
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object('module_id', tm.module_id, 'enabled', tm.enabled))
        from public.tenant_modules tm where tm.tenant_id = v_tenant_id), '[]'::jsonb),
    'features', coalesce((
      select jsonb_agg(jsonb_build_object(
          'module_id', tf.module_id, 'feature_id', tf.feature_id, 'enabled', tf.enabled))
        from public.tenant_module_features tf where tf.tenant_id = v_tenant_id), '[]'::jsonb),
    'entitlements', coalesce((
      select jsonb_agg(jsonb_build_object('module_code', me.module_code))
        from public.module_entitlements me where me.tenant_id = v_tenant_id), '[]'::jsonb),
    'platform_modules', coalesce((
      select jsonb_agg(jsonb_build_object(
          'module_id', pm.module_id,
          'platform_enabled', pm.platform_enabled,
          'default_enabled', pm.default_enabled))
        from public.platform_modules pm), '[]'::jsonb),
    'platform_features', coalesce((
      select jsonb_agg(jsonb_build_object(
          'module_id', pf.module_id,
          'feature_id', pf.feature_id,
          'platform_enabled', pf.platform_enabled,
          'default_enabled', pf.default_enabled))
        from public.platform_module_features pf), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.app_context() from public, anon;
grant execute on function public.app_context() to authenticated, service_role;
