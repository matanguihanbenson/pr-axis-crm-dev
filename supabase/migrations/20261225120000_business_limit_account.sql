-- The business allowance belongs to the person, not to the business they are
-- standing in. An owner with one Agency business and one Growth business was
-- allowed more in the Agency one and fewer in the Growth one, because the
-- limit came from the active business's plan. The count of owned businesses
-- and of open slots was already shared, so only the plan number changes: it
-- now comes from the best plan among the businesses the owner owns.

create or replace function public.business_owned_plan(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select t.plan
      from public.tenant_members m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = p_user_id
        and m.role = 'client_admin'
        and t.deleted_at is null
      order by public.plan_rank(t.plan) desc
      limit 1
    ),
    'starter'
  );
$$;

revoke all on function public.business_owned_plan(uuid) from public, anon, authenticated;
grant execute on function public.business_owned_plan(uuid) to service_role;

create or replace function public.business_add_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  parent public.tenants;
  v_plan text;
  v_limit integer;
  v_price integer;
  v_monthly integer;
  v_owned integer;
  v_slots integer;
  v_empty integer;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform public.settle_payment_grace(actor_tenant);

  select * into parent
  from public.tenants
  where id = actor_tenant
    and deleted_at is null
    and status = 'active';
  if parent.id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  v_plan := public.business_owned_plan(actor);
  v_limit := public.business_plan_limit(v_plan);
  v_price := public.business_setting_int('business_slot_price');
  v_monthly := public.business_setting_int('business_slot_monthly');

  select count(*) into v_owned
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = actor
    and m.role = 'client_admin'
    and t.deleted_at is null;

  select count(*) into v_slots
  from public.business_slots
  where user_id = actor
    and closed_at is null;

  select count(*) into v_empty
  from public.business_slots
  where user_id = actor
    and closed_at is null
    and used_by_tenant_id is null;

  return jsonb_build_object(
    'plan', v_plan,
    'limit_plan', v_plan,
    'active_plan', parent.plan,
    'limit', v_limit,
    'owned', v_owned,
    'slots', v_slots,
    'empty_slots', v_empty,
    'available', greatest(v_limit + v_slots - v_owned, 0),
    'slot_price_cents', v_price,
    'slot_monthly_cents', v_monthly
  );
end;
$$;

revoke all on function public.business_add_state() from public, anon;
grant execute on function public.business_add_state() to authenticated, service_role;

create or replace function public.create_business(
  p_business_name text,
  p_address_name text,
  p_modules text[] default '{}',
  p_features jsonb default '[]'::jsonb,
  p_booking_link text default null,
  p_meeting_methods jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  parent public.tenants;
  v_name text := btrim(coalesce(p_business_name, ''));
  v_slug text := lower(btrim(coalesce(p_address_name, '')));
  v_plan text;
  v_limit integer;
  v_owned integer;
  v_slots integer;
  v_slot_id uuid;
  v_created public.tenants;
  v_modules text[] := coalesce(p_modules, '{}'::text[]);
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform public.settle_payment_grace(actor_tenant);

  select * into parent
  from public.tenants
  where id = actor_tenant
    and deleted_at is null
    and status = 'active';
  if parent.id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('business-add:' || actor::text, 0));

  if v_name = '' then
    raise exception 'CRM_VALIDATION_FAILED:businessName:Enter a business name.'
      using errcode = '22023';
  end if;
  if char_length(v_name) > 120 then
    raise exception 'CRM_VALIDATION_FAILED:businessName:Business name is too long.'
      using errcode = '22023';
  end if;
  if v_slug = '' then
    raise exception 'CRM_VALIDATION_FAILED:addressName:Enter an address name.'
      using errcode = '22023';
  end if;
  if char_length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'CRM_VALIDATION_FAILED:addressName:Use lowercase letters, numbers and single hyphens for the address name.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = actor
      and m.role = 'client_admin'
      and t.deleted_at is null
      and lower(btrim(t.business_name)) = lower(v_name)
  ) then
    raise exception 'CRM_VALIDATION_FAILED:businessName:You already have a business with this name.'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.tenants where slug = v_slug) then
    raise exception 'CRM_VALIDATION_FAILED:addressName:That address name is already used. Choose another one.'
      using errcode = '22023';
  end if;

  v_plan := public.business_owned_plan(actor);
  v_limit := public.business_plan_limit(v_plan);

  select count(*) into v_owned
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = actor
    and m.role = 'client_admin'
    and t.deleted_at is null;

  select count(*) into v_slots
  from public.business_slots
  where user_id = actor
    and closed_at is null;

  if v_owned >= v_limit + v_slots then
    raise exception 'CRM_BUSINESS_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  if v_owned >= v_limit then
    select id into v_slot_id
    from public.business_slots
    where user_id = actor
      and closed_at is null
      and used_by_tenant_id is null
    order by opened_at asc
    for update
    limit 1;
    if v_slot_id is null then
      raise exception 'CRM_BUSINESS_LIMIT_REACHED' using errcode = 'P0001';
    end if;
  end if;

  insert into public.tenants (
    business_name,
    slug,
    timezone,
    currency_code,
    contact_name,
    contact_email,
    contact_phone,
    notify_email,
    notify_phone,
    booking_link,
    booking_meeting_methods,
    status,
    plan,
    provider
  )
  values (
    v_name,
    v_slug,
    parent.timezone,
    parent.currency_code,
    parent.contact_name,
    parent.contact_email,
    parent.contact_phone,
    parent.notify_email,
    parent.notify_phone,
    coalesce(nullif(btrim(p_booking_link), ''), '/booking/' || v_slug),
    coalesce(
      p_meeting_methods,
      '[{"id":"phone","label":"Phone call","details":""}]'::jsonb
    ),
    'active',
    parent.plan,
    parent.provider
  )
  returning * into v_created;

  if array_length(v_modules, 1) is not null then
    insert into public.tenant_modules (
      tenant_id, module_id, enabled, enabled_at, enabled_by
    )
    select v_created.id, module_id, true, now(), actor
    from unnest(v_modules) as module_id
    where module_id is not null and btrim(module_id) <> ''
    on conflict (tenant_id, module_id) do update set
      enabled = true,
      enabled_at = now(),
      enabled_by = actor,
      updated_at = now();
  end if;

  if p_features is not null and jsonb_typeof(p_features) = 'array' then
    insert into public.tenant_module_features (
      tenant_id, module_id, feature_id, enabled, enabled_at, enabled_by, updated_at
    )
    select
      v_created.id,
      f->>'module_id',
      f->>'feature_id',
      coalesce((f->>'enabled')::boolean, false),
      case when coalesce((f->>'enabled')::boolean, false) then now() else null end,
      case when coalesce((f->>'enabled')::boolean, false) then actor else null end,
      now()
    from jsonb_array_elements(p_features) as f
    where coalesce(f->>'module_id', '') <> ''
      and coalesce(f->>'feature_id', '') <> ''
    on conflict (tenant_id, module_id, feature_id) do update set
      enabled = excluded.enabled,
      enabled_at = excluded.enabled_at,
      enabled_by = excluded.enabled_by,
      updated_at = now();
  end if;

  insert into public.tenant_members (user_id, tenant_id, role)
  values (actor, v_created.id, 'client_admin');

  if v_slot_id is not null then
    update public.business_slots
    set used_by_tenant_id = v_created.id
    where id = v_slot_id;
  end if;

  update public.profiles
  set active_tenant_id = v_created.id,
      updated_at = now()
  where id = actor;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    v_created.id,
    actor,
    actor_role,
    'tenant.created',
    'tenant',
    v_created.id,
    jsonb_build_object(
      'source', 'self_serve',
      'parent_tenant_id', actor_tenant,
      'plan', v_created.plan,
      'limit_plan', v_plan,
      'slug', v_created.slug,
      'used_slot', v_slot_id is not null,
      'slot_id', v_slot_id
    )
  );

  return jsonb_build_object(
    'tenant_id', v_created.id,
    'business_name', v_created.business_name,
    'slug', v_created.slug,
    'plan', v_created.plan,
    'status', v_created.status,
    'used_slot', v_slot_id is not null,
    'slot_id', v_slot_id
  );
end;
$$;

revoke all on function public.create_business(text, text, text[], jsonb, text, jsonb)
  from public, anon;
grant execute on function public.create_business(text, text, text[], jsonb, text, jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
