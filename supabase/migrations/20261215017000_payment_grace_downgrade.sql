-- Failed-payment grace and plan-downgrade locking.
--
-- Grace lives on the tenant: payment_state is current, grace or dropped;
-- payment_failed_at is the first failure date; payment_restore_plan is the
-- plan to put back when a later payment succeeds. A duplicate past_due event
-- never moves the failure date or extends the seven day window.
--
-- On a downgrade the owner's active business and any business using a paid
-- slot stay active; businesses beyond the new plan limit plus open slots
-- become read-only. Every write to business data is refused while the tenant
-- is read-only, but reads and exports stay open. No row is deleted.

alter table public.tenants
  add column if not exists payment_state text not null default 'current',
  add column if not exists payment_failed_at timestamptz,
  add column if not exists payment_grace_ends_at timestamptz,
  add column if not exists payment_restore_plan text,
  add column if not exists read_only_at timestamptz,
  add column if not exists read_only_reason text;

alter table public.tenants drop constraint if exists tenants_payment_state_check;
alter table public.tenants
  add constraint tenants_payment_state_check
  check (payment_state in ('current', 'grace', 'dropped'));

alter table public.tenants drop constraint if exists tenants_payment_restore_plan_check;
alter table public.tenants
  add constraint tenants_payment_restore_plan_check
  check (payment_restore_plan is null or payment_restore_plan in ('starter', 'crm_system', 'full_automate'));

create index if not exists tenants_payment_grace_idx
  on public.tenants (payment_grace_ends_at)
  where payment_state = 'grace';

create index if not exists tenants_read_only_idx
  on public.tenants (read_only_at)
  where read_only_at is not null;

-- Keep the Starter-aware limit reader in this migration too, so re-running older
-- business-add setup cannot leave the function without the Starter plan.
create or replace function public.business_plan_limit(p_plan text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_plan = 'starter' then
    return public.business_setting_int('business_limit_starter');
  end if;
  if p_plan = 'crm_system' then
    return public.business_setting_int('business_limit_crm_system');
  end if;
  if p_plan = 'full_automate' then
    return public.business_setting_int('business_limit_full_automate');
  end if;
  raise exception 'CRM_CONFIG_MISSING: unknown plan %', coalesce(p_plan, 'null')
    using errcode = 'P0001';
end;
$$;

revoke all on function public.business_plan_limit(text) from public, anon, authenticated;

create or replace function public.plan_rank(p_plan text)
returns integer
language sql
immutable
as $$
  select case p_plan
    when 'starter' then 0
    when 'crm_system' then 1
    when 'full_automate' then 2
    else -1
  end;
$$;

create or replace function public.settle_payment_grace(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
  for update;

  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_tenant.payment_state = 'grace'
     and v_tenant.payment_grace_ends_at is not null
     and now() >= v_tenant.payment_grace_ends_at then
    update public.tenants
    set plan = 'starter',
        payment_state = 'dropped',
        updated_at = now()
    where id = p_tenant_id;

    v_tenant.plan := 'starter';
    v_tenant.payment_state := 'dropped';
  end if;

  return jsonb_build_object(
    'ok', true,
    'state', v_tenant.payment_state,
    'plan', v_tenant.plan,
    'failed_at', v_tenant.payment_failed_at,
    'grace_ends_at', v_tenant.payment_grace_ends_at,
    'restore_plan', v_tenant.payment_restore_plan
  );
end;
$$;

revoke all on function public.settle_payment_grace(uuid) from public, anon, authenticated;
grant execute on function public.settle_payment_grace(uuid) to service_role;

create or replace function public.settle_due_payment_grace()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select id
    from public.tenants
    where payment_state = 'grace'
      and payment_grace_ends_at is not null
      and payment_grace_ends_at <= now()
      and deleted_at is null
    for update skip locked
  loop
    perform public.settle_payment_grace(v_row.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.settle_due_payment_grace() from public, anon, authenticated;
grant execute on function public.settle_due_payment_grace() to service_role;

create or replace function public.start_payment_grace(
  p_tenant_id uuid,
  p_failed_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_failed timestamptz := coalesce(p_failed_at, now());
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
  for update;

  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_tenant.plan = 'starter' then
    return jsonb_build_object(
      'ok', true,
      'changed', false,
      'state', v_tenant.payment_state,
      'plan', v_tenant.plan,
      'reason', 'starter'
    );
  end if;

  -- A duplicate or later failure in the same grace period is a no-op. The
  -- first failure date and the plan to restore never move.
  if v_tenant.payment_state in ('grace', 'dropped')
     and v_tenant.payment_failed_at is not null then
    return jsonb_build_object(
      'ok', true,
      'changed', false,
      'duplicate', true,
      'state', v_tenant.payment_state,
      'plan', v_tenant.plan,
      'failed_at', v_tenant.payment_failed_at,
      'grace_ends_at', v_tenant.payment_grace_ends_at,
      'restore_plan', v_tenant.payment_restore_plan
    );
  end if;

  update public.tenants
  set payment_state = 'grace',
      payment_failed_at = v_failed,
      payment_grace_ends_at = v_failed + interval '7 days',
      payment_restore_plan = v_tenant.plan,
      updated_at = now()
  where id = p_tenant_id;

  -- If the first failure is already seven days old, settle now so a late
  -- webhook cannot leave an expired account on the old plan.
  perform public.settle_payment_grace(p_tenant_id);

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'duplicate', false,
    'state', v_tenant.payment_state,
    'plan', v_tenant.plan,
    'failed_at', v_tenant.payment_failed_at,
    'grace_ends_at', v_tenant.payment_grace_ends_at,
    'restore_plan', v_tenant.payment_restore_plan
  );
end;
$$;

revoke all on function public.start_payment_grace(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.start_payment_grace(uuid, timestamptz) to service_role;

create or replace function public.restore_payment_grace(
  p_tenant_id uuid,
  p_plan text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_target text := nullif(btrim(coalesce(p_plan, '')), '');
  v_restored text;
begin
  if p_tenant_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_target is not null and public.plan_rank(v_target) < 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_plan');
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null
  for update;

  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_tenant.payment_state = 'current' then
    return jsonb_build_object(
      'ok', true,
      'changed', false,
      'state', 'current',
      'plan', v_tenant.plan
    );
  end if;

  v_restored := coalesce(v_target, v_tenant.payment_restore_plan, v_tenant.plan);
  if public.plan_rank(v_restored) < 0 then
    v_restored := v_tenant.plan;
  end if;

  update public.tenants
  set plan = v_restored,
      payment_state = 'current',
      payment_failed_at = null,
      payment_grace_ends_at = null,
      payment_restore_plan = null,
      updated_at = now()
  where id = p_tenant_id;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'state', 'current',
    'plan', v_restored
  );
end;
$$;

revoke all on function public.restore_payment_grace(uuid, text) from public, anon, authenticated;
grant execute on function public.restore_payment_grace(uuid, text) to service_role;

create or replace function public.payment_grace_state(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_days integer := 0;
begin
  if p_tenant_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() is not null
     and p_tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform public.settle_payment_grace(p_tenant_id);

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null;
  if v_tenant.id is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_tenant.payment_state = 'grace' and v_tenant.payment_grace_ends_at is not null then
    v_days := greatest(
      ceil(extract(epoch from (v_tenant.payment_grace_ends_at - now())) / 86400.0),
      0
    )::integer;
  end if;

  return jsonb_build_object(
    'state', v_tenant.payment_state,
    'plan', v_tenant.plan,
    'failed_at', v_tenant.payment_failed_at,
    'grace_ends_at', v_tenant.payment_grace_ends_at,
    'restore_plan', v_tenant.payment_restore_plan,
    'days_left', v_days,
    'read_only_at', v_tenant.read_only_at
  );
end;
$$;

revoke all on function public.payment_grace_state(uuid) from public, anon;
grant execute on function public.payment_grace_state(uuid) to authenticated, service_role;

-- Admin impact read for the one-line plan confirmation.
create or replace function public.plan_change_impact(
  p_tenant_id uuid,
  p_new_plan text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_owner uuid;
  v_businesses integer := 1;
  v_slots integer := 0;
  v_limit integer;
  v_allowance integer;
  v_downgrade boolean;
  v_read_only integer;
  v_seats_used integer := 0;
  v_seat_limit integer;
  v_seats_over integer := 0;
begin
  if p_new_plan is null or public.plan_rank(p_new_plan) < 0 then
    raise exception 'CRM_CONFIG_MISSING: unknown plan %', coalesce(p_new_plan, 'null')
      using errcode = 'P0001';
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id
    and deleted_at is null;
  if v_tenant.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select m.user_id into v_owner
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.role = 'client_admin'
  order by m.created_at
  limit 1;

  if v_owner is not null then
    select count(*) into v_businesses
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = v_owner
      and m.role = 'client_admin'
      and t.deleted_at is null;

    select count(*) into v_slots
    from public.business_slots s
    where s.user_id = v_owner
      and s.closed_at is null;
  end if;

  v_limit := public.business_plan_limit(p_new_plan);
  v_allowance := v_limit + v_slots;
  v_downgrade := public.plan_rank(p_new_plan) < public.plan_rank(v_tenant.plan);
  v_read_only := greatest(v_businesses - v_allowance, 0);

  select count(*) into v_seats_used
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.suspended_at is null;
  select v_seats_used + count(*) into v_seats_used
  from public.tenant_invites i
  where i.tenant_id = p_tenant_id
    and i.accepted_at is null
    and i.expires_at > now();

  v_seat_limit := public.plan_setting_limit('staff_seat_limit_' || p_new_plan);
  if v_seat_limit is not null and v_seat_limit >= 0 then
    v_seats_over := greatest(v_seats_used - v_seat_limit, 0);
  end if;

  return jsonb_build_object(
    'ok', true,
    'tenant_id', p_tenant_id,
    'owner_id', v_owner,
    'current_plan', v_tenant.plan,
    'new_plan', p_new_plan,
    'downgrade', v_downgrade,
    'business_count', v_businesses,
    'open_slots', v_slots,
    'new_limit', v_limit,
    'allowance', v_allowance,
    'read_only_count', v_read_only,
    'seats_used', v_seats_used,
    'seats_over', v_seats_over
  );
end;
$$;

revoke all on function public.plan_change_impact(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_change_impact(uuid, text) to service_role;

create or replace function public.reconcile_owner_business_access(
  p_owner uuid,
  p_plan text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
  v_limit integer;
  v_slots integer := 0;
  v_allowance integer;
  v_active uuid;
  v_business_count integer := 0;
  v_index integer := 0;
  v_locked integer := 0;
  v_unlocked integer := 0;
  v_read_only integer := 0;
  v_row record;
begin
  if p_owner is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_plan is null or public.plan_rank(v_plan) < 0 then
    select t.plan into v_plan
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = p_owner
      and m.role = 'client_admin'
      and t.deleted_at is null
    order by (t.id = (select active_tenant_id from public.profiles where id = p_owner)) desc,
             t.created_at asc
    limit 1;
  end if;
  if v_plan is null then
    return jsonb_build_object('ok', true, 'business_count', 0, 'read_only_count', 0);
  end if;

  v_limit := public.business_plan_limit(v_plan);
  select count(*) into v_slots
  from public.business_slots
  where user_id = p_owner
    and closed_at is null;
  v_allowance := v_limit + v_slots;
  select active_tenant_id into v_active
  from public.profiles
  where id = p_owner;

  -- Keep the active business first, then businesses using a paid slot, then
  -- the oldest businesses. Every business beyond the allowance is read-only.
  for v_row in
    select t.id, t.read_only_at
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = p_owner
      and m.role = 'client_admin'
      and t.deleted_at is null
    order by (t.id = v_active) desc,
             exists (
               select 1 from public.business_slots s
               where s.user_id = p_owner
                 and s.closed_at is null
                 and s.used_by_tenant_id = t.id
             ) desc,
             t.created_at asc,
             t.id asc
  loop
    v_business_count := v_business_count + 1;
    v_index := v_index + 1;
    if v_index <= v_allowance then
      if v_row.read_only_at is not null then
        update public.tenants
        set read_only_at = null,
            read_only_reason = null,
            updated_at = now()
        where id = v_row.id;
        v_unlocked := v_unlocked + 1;
      end if;
    else
      if v_row.read_only_at is null then
        update public.tenants
        set read_only_at = now(),
            read_only_reason = 'plan_downgrade',
            updated_at = now()
        where id = v_row.id;
        v_locked := v_locked + 1;
      end if;
    end if;
  end loop;

  select count(*) into v_read_only
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = p_owner
    and m.role = 'client_admin'
    and t.deleted_at is null
    and t.read_only_at is not null;

  return jsonb_build_object(
    'ok', true,
    'owner_id', p_owner,
    'plan', v_plan,
    'allowance', v_allowance,
    'business_count', v_business_count,
    'read_only_count', v_read_only,
    'locked', v_locked,
    'unlocked', v_unlocked
  );
end;
$$;

revoke all on function public.reconcile_owner_business_access(uuid, text) from public, anon, authenticated;
grant execute on function public.reconcile_owner_business_access(uuid, text) to service_role;

-- Adding a slot unlocks one read-only business and ties the new slot to it.
create or replace function public.business_slot_reconcile_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_locked_id uuid;
begin
  if new.closed_at is not null then
    return new;
  end if;

  select t.plan into v_plan
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = new.user_id
    and m.role = 'client_admin'
    and t.deleted_at is null
  order by (t.id = (select active_tenant_id from public.profiles where id = new.user_id)) desc,
           t.created_at asc
  limit 1;
  if v_plan is null then
    return new;
  end if;

  select t.id into v_locked_id
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = new.user_id
    and m.role = 'client_admin'
    and t.deleted_at is null
    and t.read_only_at is not null
  order by t.created_at asc
  limit 1;

  perform public.reconcile_owner_business_access(new.user_id, v_plan);

  if v_locked_id is not null
     and new.used_by_tenant_id is null
     and exists (select 1 from public.tenants where id = v_locked_id and read_only_at is null) then
    update public.business_slots
    set used_by_tenant_id = v_locked_id
    where id = new.id
      and used_by_tenant_id is null;
  end if;

  return new;
end;
$$;

revoke all on function public.business_slot_reconcile_access() from public, anon, authenticated;

drop trigger if exists business_slots_reconcile_access on public.business_slots;
create trigger business_slots_reconcile_access
after insert on public.business_slots
for each row execute function public.business_slot_reconcile_access();

-- A new paid plan order restores a grace account at once. Slot orders do not
-- pay a failed subscription, so only plan upgrades restore here.
create or replace function public.payment_order_paid_restore_grace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'paid'
     and old.status is distinct from 'paid'
     and new.kind = 'plan_upgrade' then
    perform public.restore_payment_grace(new.tenant_id, new.plan);
  end if;
  return new;
end;
$$;

revoke all on function public.payment_order_paid_restore_grace() from public, anon, authenticated;

drop trigger if exists payment_orders_paid_restore_grace on public.payment_orders;
create trigger payment_orders_paid_restore_grace
after update of status on public.payment_orders
for each row execute function public.payment_order_paid_restore_grace();

-- Refuse writes to business data while a business is read-only. Reads and
-- exports are not touched, and service-role maintenance has no auth.uid().
create or replace function public.tenant_read_only_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
begin
  if tg_op = 'DELETE' then
    v_tenant := old.tenant_id;
  else
    v_tenant := new.tenant_id;
  end if;

  if v_tenant is not null and auth.uid() is not null then
    if exists (
      select 1 from public.tenants
      where id = v_tenant
        and read_only_at is not null
    ) then
      raise exception 'CRM_BUSINESS_READ_ONLY: This business is read-only until a slot is added.'
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.tenant_read_only_guard() from public, anon, authenticated;

do $$
declare
  v_table text;
  v_tables text[] := array[
    'appointments', 'companies', 'contacts', 'custom_field_defs', 'custom_field_values',
    'customer_invoice_counters', 'customer_invoice_files', 'customer_invoice_lines',
    'customer_invoice_payments', 'customer_invoice_reminder_settings', 'customer_invoice_reminders',
    'customer_invoice_repeat_lines', 'customer_invoice_repeat_runs', 'customer_invoice_repeats',
    'customer_invoices', 'email_templates', 'form_submissions', 'forms',
    'lead_found_places', 'lead_found_search_cache', 'lead_found_search_usage', 'lead_sources',
    'mail_messages', 'mail_sending_domains', 'messages', 'opportunities', 'opportunity_archive',
    'pipeline_stages', 'pipelines', 'project_events', 'projects', 'quotes', 'reviews',
    'services', 'task_history', 'tasks', 'team_messages', 'workflow_runs'
  ];
begin
  foreach v_table in array v_tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = v_table
    ) then
      execute format('drop trigger if exists tenant_read_only_guard on public.%I', v_table);
      execute format(
        'create trigger tenant_read_only_guard before insert or update or delete on public.%I for each row execute function public.tenant_read_only_guard()',
        v_table
      );
    end if;
  end loop;
end;
$$;

-- plan_limits_state settles an expired grace before reading the plan, so every
-- limit, seat and feature gate sees Starter on day seven.
create or replace function public.plan_limits_state(
  p_tenant_id uuid,
  p_day date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_owner uuid;
  v_usage jsonb;
  v_limits jsonb;
  v_features jsonb;
  v_businesses integer := 0;
  v_business_slots integer := 0;
  v_staff_seats integer := 0;
  v_pending_invites integer := 0;
  v_contacts integer := 0;
  v_invoices_month integer := 0;
  v_find_searches_day integer := 0;
  v_custom_person integer := 0;
  v_custom_deal integer := 0;
  v_custom_company integer := 0;
  v_files_bytes bigint := 0;
  v_emails_month integer := 0;
  v_month_start timestamptz := date_trunc('month', now());
  v_month_end timestamptz := date_trunc('month', now()) + interval '1 month';
begin
  if p_tenant_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if auth.uid() is not null
     and p_tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  perform public.settle_payment_grace(p_tenant_id);

  select t.plan into v_plan
  from public.tenants t
  where t.id = p_tenant_id
    and t.deleted_at is null;
  if v_plan is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select m.user_id into v_owner
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.role = 'client_admin'
  order by m.created_at
  limit 1;

  if v_owner is not null then
    select count(*) into v_businesses
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = v_owner
      and m.role = 'client_admin'
      and t.deleted_at is null;

    select count(*) into v_business_slots
    from public.business_slots s
    where s.user_id = v_owner
      and s.closed_at is null;
  end if;

  select count(*) into v_staff_seats
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.suspended_at is null;

  select count(*) into v_pending_invites
  from public.tenant_invites i
  where i.tenant_id = p_tenant_id
    and i.accepted_at is null
    and i.expires_at > now();
  v_staff_seats := v_staff_seats + v_pending_invites;

  select count(*) into v_contacts
  from public.contacts c
  where c.tenant_id = p_tenant_id
    and c.deleted_at is null;

  select count(*) into v_invoices_month
  from public.customer_invoices inv
  where inv.tenant_id = p_tenant_id
    and inv.created_at >= v_month_start
    and inv.created_at < v_month_end;

  select coalesce(sum(u.used), 0)::integer into v_find_searches_day
  from public.lead_found_search_usage u
  where u.tenant_id = p_tenant_id
    and u.used_on = coalesce(p_day, current_date);

  select
    count(*) filter (where f.record_type = 'person' and f.retired_at is null),
    count(*) filter (where f.record_type = 'deal' and f.retired_at is null),
    count(*) filter (where f.record_type = 'company' and f.retired_at is null)
  into v_custom_person, v_custom_deal, v_custom_company
  from public.custom_field_defs f
  where f.tenant_id = p_tenant_id;

  select coalesce(sum(f.size_bytes), 0) into v_files_bytes
  from public.customer_invoice_files f
  where f.tenant_id = p_tenant_id;

  select count(*) into v_emails_month
  from public.mail_send_ledger l
  where l.tenant_id = p_tenant_id
    and l.created_at >= v_month_start
    and l.created_at < v_month_end;

  v_limits := public.plan_definition(v_plan) -> 'limits';
  v_features := public.plan_definition(v_plan) -> 'features';

  v_usage := jsonb_build_object(
    'businesses', v_businesses,
    'business_slots', v_business_slots,
    'staff_seats', v_staff_seats,
    'contacts', v_contacts,
    'invoices_month', v_invoices_month,
    'find_searches_day', v_find_searches_day,
    'custom_fields', jsonb_build_object(
      'person', v_custom_person,
      'deal', v_custom_deal,
      'company', v_custom_company
    ),
    'files_bytes', v_files_bytes,
    'emails_month', v_emails_month
  );

  return jsonb_build_object(
    'plan', v_plan,
    'limits', v_limits,
    'features', v_features,
    'plans', jsonb_build_object(
      'starter', public.plan_definition('starter'),
      'crm_system', public.plan_definition('crm_system'),
      'full_automate', public.plan_definition('full_automate')
    ),
    'usage', v_usage
  );
end;
$$;

revoke all on function public.plan_limits_state(uuid, date) from public, anon;
grant execute on function public.plan_limits_state(uuid, date) to authenticated, service_role;

-- Business add reads and writes settle grace too, so a day-seven business
-- cannot add past Starter ceilings without first touching a limit gate.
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
