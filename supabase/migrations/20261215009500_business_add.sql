-- Self-serve Add a business (agents/specs/businesses.md sections 2 and 3).
-- The limits and prices live in system_settings. A slot belongs to the owner,
-- not to one business, and records its price without taking a payment.

insert into public.system_settings (key, value)
values
  ('business_limit_crm_system', '1'),
  ('business_limit_full_automate', '3'),
  ('business_slot_price', '2500'),
  ('business_slot_monthly', '1500')
on conflict (key) do nothing;

create table if not exists public.business_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  request_key uuid not null default gen_random_uuid(),
  used_by_tenant_id uuid references public.tenants (id) on delete set null,
  price_cents integer not null check (price_cents >= 0),
  monthly_cents integer not null check (monthly_cents >= 0),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (user_id, request_key)
);

create index if not exists business_slots_user_open_idx
  on public.business_slots (user_id)
  where closed_at is null;

create unique index if not exists business_slots_used_by_tenant_idx
  on public.business_slots (used_by_tenant_id)
  where used_by_tenant_id is not null;

alter table public.business_slots enable row level security;

drop policy if exists business_slots_owner_read on public.business_slots;
create policy business_slots_owner_read on public.business_slots
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists business_slots_admin_all on public.business_slots;
create policy business_slots_admin_all on public.business_slots
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.business_slots from public, anon;
grant select on table public.business_slots to authenticated;
grant select, insert, update, delete on table public.business_slots to service_role;

create or replace function public.business_setting_int(p_key text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  raw text;
  parsed integer;
begin
  select value into raw from public.system_settings where key = p_key;
  if raw is null or btrim(raw) !~ '^[0-9]+$' then
    raise exception 'CRM_CONFIG_MISSING: % is not set in system_settings', p_key
      using errcode = 'P0001';
  end if;
  parsed := btrim(raw)::integer;
  if parsed < 0 then
    raise exception 'CRM_CONFIG_MISSING: % must not be negative', p_key
      using errcode = 'P0001';
  end if;
  return parsed;
end;
$$;

revoke all on function public.business_setting_int(text) from public, anon, authenticated;

create or replace function public.business_plan_limit(p_plan text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_plan = 'full_automate' then
    return public.business_setting_int('business_limit_full_automate');
  end if;
  if p_plan = 'crm_system' then
    return public.business_setting_int('business_limit_crm_system');
  end if;
  raise exception 'CRM_CONFIG_MISSING: unknown plan %', coalesce(p_plan, 'null')
    using errcode = 'P0001';
end;
$$;

revoke all on function public.business_plan_limit(text) from public, anon, authenticated;

create or replace function public.business_add_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_tenant uuid := public.app_current_tenant_id();
  actor_role text := public.app_current_role();
  parent public.tenants;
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

  select * into parent
  from public.tenants
  where id = actor_tenant
    and deleted_at is null
    and status = 'active';
  if parent.id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  v_limit := public.business_plan_limit(parent.plan);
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
    'plan', parent.plan,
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

create or replace function public.add_business_slot(p_request_key uuid default gen_random_uuid())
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
  v_key uuid := coalesce(p_request_key, gen_random_uuid());
  v_existing public.business_slots;
  v_price integer;
  v_monthly integer;
  v_slot public.business_slots;
begin
  if actor is null or actor_tenant is null or actor_role <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into parent
  from public.tenants
  where id = actor_tenant
    and deleted_at is null
    and status = 'active';
  if parent.id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('business-add:' || actor::text, 0));

  select * into v_existing
  from public.business_slots
  where user_id = actor and request_key = v_key;
  if v_existing.id is not null then
    return jsonb_build_object(
      'id', v_existing.id,
      'price_cents', v_existing.price_cents,
      'monthly_cents', v_existing.monthly_cents
    );
  end if;

  v_price := public.business_setting_int('business_slot_price');
  v_monthly := public.business_setting_int('business_slot_monthly');

  insert into public.business_slots (user_id, request_key, price_cents, monthly_cents)
  values (actor, v_key, v_price, v_monthly)
  returning * into v_slot;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    'tenant.business_slot_added',
    'business_slot',
    v_slot.id,
    jsonb_build_object(
      'price_cents', v_slot.price_cents,
      'monthly_cents', v_slot.monthly_cents,
      'request_key', v_key
    )
  );

  return jsonb_build_object(
    'id', v_slot.id,
    'price_cents', v_slot.price_cents,
    'monthly_cents', v_slot.monthly_cents
  );
end;
$$;

revoke all on function public.add_business_slot(uuid) from public, anon;
grant execute on function public.add_business_slot(uuid) to authenticated, service_role;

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

  v_limit := public.business_plan_limit(parent.plan);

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
