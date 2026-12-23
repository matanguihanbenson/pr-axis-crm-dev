-- Outbound webhooks. A business adds endpoints in Settings > Integrations and
-- picks the activity events it wants. Each event becomes one delivery row per
-- endpoint, and the unique (endpoint_id, event_key) guard stops the same event
-- reaching the same endpoint twice. The secret is encrypted at rest with the
-- platform key, and only the sender code reads it back.

create table public.tenant_webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  url text not null check (url ~ '^https://[^[:space:]]+$'),
  secret text not null,
  events text[] not null default '{}',
  is_active boolean not null default true,
  last_sent_at timestamptz,
  last_failure_reason text check (last_failure_reason is null or length(last_failure_reason) <= 240),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tenant_webhook_endpoints_tenant_idx on public.tenant_webhook_endpoints (tenant_id);

create trigger tenant_webhook_endpoints_set_updated_at
before update on public.tenant_webhook_endpoints
for each row execute function public.set_updated_at();

create table public.tenant_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  endpoint_id uuid not null references public.tenant_webhook_endpoints (id) on delete cascade,
  event text not null,
  event_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text check (last_error is null or length(last_error) <= 240),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (endpoint_id, event_key)
);

create index tenant_webhook_deliveries_due_idx
  on public.tenant_webhook_deliveries (next_attempt_at, id)
  where status in ('pending', 'sending');
create index tenant_webhook_deliveries_tenant_idx
  on public.tenant_webhook_deliveries (tenant_id, created_at desc);

alter table public.tenant_webhook_endpoints enable row level security;
alter table public.tenant_webhook_deliveries enable row level security;

drop policy if exists tenant_webhook_endpoints_tenant_select on public.tenant_webhook_endpoints;
create policy tenant_webhook_endpoints_tenant_select on public.tenant_webhook_endpoints
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists tenant_webhook_deliveries_tenant_select on public.tenant_webhook_deliveries;
create policy tenant_webhook_deliveries_tenant_select on public.tenant_webhook_deliveries
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.tenant_webhook_endpoints from public, anon, authenticated;
revoke all on public.tenant_webhook_deliveries from public, anon, authenticated;
grant select on public.tenant_webhook_endpoints to authenticated;
grant all on public.tenant_webhook_endpoints to service_role;
grant all on public.tenant_webhook_deliveries to service_role;

-- The sending cap per business: past this many rows in one hour, the event is
-- dropped rather than queued, so one loop cannot flood a receiver.
create or replace function public.enqueue_tenant_webhook_event(
  p_tenant uuid,
  p_event text,
  p_record text,
  p_payload jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
  v_made integer;
begin
  select count(*) into v_recent
  from public.tenant_webhook_deliveries
  where tenant_id = p_tenant
    and created_at > now() - interval '1 hour';

  if v_recent >= 200 then
    return 0;
  end if;

  insert into public.tenant_webhook_deliveries (
    tenant_id, endpoint_id, event, event_key, payload
  )
  select
    e.tenant_id, e.id, p_event,
    p_event || ':' || coalesce(p_record, '-'),
    p_payload
  from public.tenant_webhook_endpoints e
  where e.tenant_id = p_tenant
    and e.is_active
    and p_event = any (e.events)
  on conflict (endpoint_id, event_key) do nothing;

  get diagnostics v_made = row_count;
  return v_made;
end;
$$;

revoke all on function public.enqueue_tenant_webhook_event(uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.enqueue_tenant_webhook_event(uuid, text, text, jsonb)
  to service_role;

create or replace function public.claim_tenant_webhook_deliveries(p_limit integer default 20)
returns table (
  delivery_id uuid,
  tenant_id uuid,
  endpoint_id uuid,
  endpoint_name text,
  url text,
  secret text,
  event text,
  payload jsonb,
  attempts integer
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select d.id
    from public.tenant_webhook_deliveries d
    join public.tenant_webhook_endpoints e on e.id = d.endpoint_id
    where d.status in ('pending', 'sending')
      and d.next_attempt_at <= now()
      and d.attempts < 5
      and e.is_active
    order by d.next_attempt_at, d.id
    limit greatest(coalesce(p_limit, 20), 1)
    for update of d skip locked
  ),
  claimed as (
    update public.tenant_webhook_deliveries d
    -- A claimed row waits five minutes before another run may take it, so a
    -- crashed send is retried but a live one is never sent twice.
    set status = 'sending', next_attempt_at = now() + interval '5 minutes'
    from due
    where d.id = due.id
    returning d.*
  )
  select c.id, c.tenant_id, c.endpoint_id, e.name, e.url, e.secret, c.event, c.payload, c.attempts
  from claimed c
  join public.tenant_webhook_endpoints e on e.id = c.endpoint_id;
end;
$$;

revoke all on function public.claim_tenant_webhook_deliveries(integer)
  from public, anon, authenticated;
grant execute on function public.claim_tenant_webhook_deliveries(integer) to service_role;

-- One result, one row: a good send records the time, a bad one waits for the
-- next try until the fifth, then the endpoint shows the plain reason.
create or replace function public.finish_tenant_webhook_delivery(
  p_delivery uuid,
  p_ok boolean,
  p_error text,
  p_retry_seconds integer default 300
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delivery public.tenant_webhook_deliveries;
  v_attempts integer;
begin
  select * into v_delivery
  from public.tenant_webhook_deliveries
  where id = p_delivery
  for update;

  if v_delivery.id is null then
    return false;
  end if;

  if p_ok then
    update public.tenant_webhook_deliveries
    set status = 'sent', sent_at = now(), last_error = null
    where id = v_delivery.id;

    update public.tenant_webhook_endpoints
    set last_sent_at = now(), last_failure_reason = null
    where id = v_delivery.endpoint_id;

    return true;
  end if;

  v_attempts := v_delivery.attempts + 1;

  update public.tenant_webhook_deliveries
  set
    attempts = v_attempts,
    status = case when v_attempts >= 5 then 'failed' else 'pending' end,
    last_error = nullif(btrim(p_error), ''),
    next_attempt_at = case
      when v_attempts >= 5 then next_attempt_at
      else now() + make_interval(secs => greatest(coalesce(p_retry_seconds, 300), 30))
    end
  where id = v_delivery.id;

  if v_attempts >= 5 then
    update public.tenant_webhook_endpoints
    set last_failure_reason = left(coalesce(nullif(btrim(p_error), ''), 'The receiver did not accept the event.'), 240)
    where id = v_delivery.endpoint_id;
  end if;

  return true;
end;
$$;

revoke all on function public.finish_tenant_webhook_delivery(uuid, boolean, text, integer)
  from public, anon, authenticated;
grant execute on function public.finish_tenant_webhook_delivery(uuid, boolean, text, integer)
  to service_role;

notify pgrst, 'reload schema';
