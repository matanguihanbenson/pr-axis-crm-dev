-- The outbound cap and the spend watch (T-105). Every allowed send takes one
-- row in mail_send_ledger before a message is built, so a refused send writes
-- no cost. Caps and the cost estimate are settings, never numbers in code.
-- Check order, from the rule: plan day, tenant minute, tenant day, global day,
-- tenant pause, global pause. Run after 20261211000400_open_runs.sql.

create table if not exists public.mail_send_ledger (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  cost_micros integer not null check (cost_micros >= 0),
  created_at timestamptz not null default now()
);

create index if not exists mail_send_ledger_tenant_idx
  on public.mail_send_ledger (tenant_id, created_at desc);
create index if not exists mail_send_ledger_time_idx
  on public.mail_send_ledger (created_at desc);

-- One warning a day per tenant. The primary key is the once-only guarantee.
create table if not exists public.mail_spend_alerts (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, day)
);

alter table public.mail_send_ledger enable row level security;

-- A client reads its own tenant's counter. There is no client write: only the
-- reservation function writes, under the service role.
drop policy if exists mail_send_ledger_client_select on public.mail_send_ledger;
create policy mail_send_ledger_client_select on public.mail_send_ledger
  for select
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.mail_send_ledger from anon;
grant select on public.mail_send_ledger to authenticated;
grant all on public.mail_send_ledger to service_role;

alter table public.mail_spend_alerts enable row level security;
revoke all on public.mail_spend_alerts from public, anon, authenticated, service_role;
grant select, insert, delete on public.mail_spend_alerts to service_role;

-- A missing or non-numeric setting is null, so the caller refuses the send.
create or replace function public.mail_setting_int(p_key text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when value ~ '^[0-9]{1,9}$' then value::integer
    else null
  end
  from public.system_settings
  where key = p_key;
$$;

revoke all on function public.mail_setting_int(text) from public, anon, authenticated;
grant execute on function public.mail_setting_int(text) to service_role;

create or replace function public.mail_setting_bool(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case lower(value)
    when 'true' then true
    when 'false' then false
    else null
  end
  from public.system_settings
  where key = p_key;
$$;

revoke all on function public.mail_setting_bool(text) from public, anon, authenticated;
grant execute on function public.mail_setting_bool(text) to service_role;

--
-- One reservation. The two advisory locks take the global count and the tenant
-- count in one order, so twenty parallel calls take exactly the limit and two
-- tenants cannot deadlock. A refusal returns a reason and writes no ledger row.
--
create or replace function public.reserve_mail_send(
  p_tenant_id uuid,
  p_cost_micros integer default null
)
returns table (
  allowed boolean,
  reason text,
  used_minute integer,
  used_tenant_day integer,
  used_global_day integer,
  ledger_id bigint,
  warned boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_paused boolean;
  v_deleted timestamptz;
  v_plan_limit integer;
  v_minute_limit integer;
  v_tenant_day_limit integer;
  v_global_day_limit integer;
  v_cost integer;
  v_warn integer;
  v_minute integer;
  v_tenant_day integer;
  v_global_day integer;
  v_new_id bigint;
  v_new_alert boolean := false;
  v_day_start timestamptz;
begin
  if p_tenant_id is null then
    return query select false, 'unknown_tenant', 0, 0, 0, null::bigint, false;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('mail_send_global')::bigint);
  perform pg_advisory_xact_lock(hashtext('mail_send:' || p_tenant_id::text)::bigint);

  select t.plan, t.workflows_paused, t.deleted_at
    into v_plan, v_paused, v_deleted
    from public.tenants t
   where t.id = p_tenant_id;

  if not found or v_deleted is not null then
    return query select false, 'unknown_tenant', 0, 0, 0, null::bigint, false;
    return;
  end if;

  v_plan_limit := public.mail_setting_int('mail_plan_day_' || v_plan);
  v_minute_limit := public.mail_setting_int('mail_minute_limit');
  v_tenant_day_limit := public.mail_setting_int('mail_tenant_day_limit');
  v_global_day_limit := public.mail_setting_int('mail_global_day_limit');
  v_cost := coalesce(p_cost_micros, public.mail_setting_int('mail_cost_micros'));

  if v_plan_limit is null or v_minute_limit is null
     or v_tenant_day_limit is null or v_global_day_limit is null
     or v_cost is null then
    return query select false, 'config', 0, 0, 0, null::bigint, false;
    return;
  end if;

  v_day_start := date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  select count(*)::integer into v_minute
    from public.mail_send_ledger
   where tenant_id = p_tenant_id
     and created_at >= date_trunc('minute', now());

  select count(*)::integer into v_tenant_day
    from public.mail_send_ledger
   where tenant_id = p_tenant_id
     and created_at >= v_day_start;

  select count(*)::integer into v_global_day
    from public.mail_send_ledger
   where created_at >= v_day_start;

  if v_tenant_day >= v_plan_limit then
    return query select false, 'plan', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  if v_minute >= v_minute_limit then
    return query select false, 'minute', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  if v_tenant_day >= v_tenant_day_limit then
    return query select false, 'tenant_day', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  if v_global_day >= v_global_day_limit then
    return query select false, 'global_day', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  if v_paused then
    return query select false, 'paused_tenant', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  if coalesce(public.mail_setting_bool('mail_global_paused'), false) then
    return query select false, 'paused_global', v_minute, v_tenant_day, v_global_day, null::bigint, false;
    return;
  end if;

  insert into public.mail_send_ledger (tenant_id, cost_micros)
  values (p_tenant_id, v_cost)
  returning id into v_new_id;

  v_warn := public.mail_setting_int('mail_warn_percent');
  if v_warn is not null and v_warn between 1 and 100 and v_plan_limit > 0
     and (v_tenant_day + 1) * 100 >= v_plan_limit * v_warn then
    with inserted as (
      insert into public.mail_spend_alerts (tenant_id, day)
      values (p_tenant_id, (now() at time zone 'utc')::date)
      on conflict do nothing
      returning 1
    )
    select exists (select 1 from inserted) into v_new_alert;

    if v_new_alert then
      insert into public.health_events
        (tenant_id, code, module, severity, message, detail)
      values (
        p_tenant_id,
        'CRM_MAIL_SPEND_WARNING',
        'mail',
        'warning',
        'This business has passed its daily sending warning share. Check the volume and the plan.',
        jsonb_build_object(
          'used', v_tenant_day + 1,
          'limit', v_plan_limit,
          'warnPercent', v_warn,
          'costMicros', v_cost
        )
      );
    end if;
  end if;

  return query select true, null::text, v_minute + 1, v_tenant_day + 1, v_global_day + 1, v_new_id, v_new_alert;
end;
$$;

revoke all on function public.reserve_mail_send(uuid, integer) from public, anon, authenticated;
grant execute on function public.reserve_mail_send(uuid, integer) to service_role;

--
-- One query for the spend watch: today and this month, for one tenant and for
-- all tenants. The day and the month use UTC, so the cap has one boundary.
--
create or replace function public.mail_spend_report(p_tenant_id uuid)
returns table (
  tenant_today_micros bigint,
  tenant_month_micros bigint,
  all_today_micros bigint,
  all_month_micros bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select
      date_trunc('day', now() at time zone 'utc') at time zone 'utc' as day_start,
      date_trunc('month', now() at time zone 'utc') at time zone 'utc' as month_start
  )
  select
    coalesce(sum(l.cost_micros) filter (
      where p_tenant_id is not null and l.tenant_id = p_tenant_id and l.created_at >= b.day_start
    ), 0)::bigint as tenant_today_micros,
    coalesce(sum(l.cost_micros) filter (
      where p_tenant_id is not null and l.tenant_id = p_tenant_id and l.created_at >= b.month_start
    ), 0)::bigint as tenant_month_micros,
    coalesce(sum(l.cost_micros) filter (where l.created_at >= b.day_start), 0)::bigint as all_today_micros,
    coalesce(sum(l.cost_micros) filter (where l.created_at >= b.month_start), 0)::bigint as all_month_micros
  from bounds b
  left join public.mail_send_ledger l on true;
$$;

revoke all on function public.mail_spend_report(uuid) from public, anon, authenticated;
grant execute on function public.mail_spend_report(uuid) to service_role;
