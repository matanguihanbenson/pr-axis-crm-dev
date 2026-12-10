-- Public booking rate limit, durable (SEC-002, audit/run-1).
-- The in-process limiter in app/booking/[slug]/actions.ts resets on a deploy
-- and is not shared between instances, so the 10 per hour budget lives here.
-- Run after 20261210000100_public_tenants_booking_statuses.sql.

create table if not exists public.booking_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists booking_attempts_key_idx
  on public.booking_attempts (ip, tenant_id, attempted_at desc);
create index if not exists booking_attempts_age_idx
  on public.booking_attempts (attempted_at);

alter table public.booking_attempts enable row level security;

-- Service role only: no policy is added, and no app role holds a grant.
revoke all on public.booking_attempts from public, anon, authenticated, service_role;
grant select, insert, delete on public.booking_attempts to service_role;

-- One transaction per attempt: the advisory lock serializes two instances that
-- take the same (ip, tenant) pair, so the count they read is the count that
-- writes. A refusal writes no row, so a blocked visitor cannot extend the
-- window by retrying.
create or replace function public.record_booking_attempt(
  p_ip text,
  p_tenant_id uuid,
  p_window_seconds integer,
  p_limit integer
)
returns table (allowed boolean, attempt_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - make_interval(secs => p_window_seconds);
  used integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_ip || ':' || p_tenant_id::text)::bigint);

  -- Best effort retention: a row outside every window is dead weight.
  delete from public.booking_attempts
   where attempted_at < now() - interval '24 hours';

  select count(*)::integer into used
    from public.booking_attempts
   where ip = p_ip
     and tenant_id = p_tenant_id
     and attempted_at >= cutoff;

  if used >= p_limit then
    return query select false, used;
    return;
  end if;

  insert into public.booking_attempts (ip, tenant_id) values (p_ip, p_tenant_id);
  return query select true, used + 1;
end;
$$;

revoke all on function public.record_booking_attempt(text, uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_booking_attempt(text, uuid, integer, integer)
  to service_role;
