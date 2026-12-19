-- Durable route budget (SEC-304, audit/run-3). The guard counted in one process
-- and keyed on a header a client sets, so a deploy reset it and a second
-- instance held its own count. This store counts per scope and key in the
-- database, so every instance shares one budget and a deploy does not reset it.
-- Run after 20261211000000_leads_review_fixes.sql.

create table if not exists public.request_attempts (
  id bigint generated always as identity primary key,
  scope text not null,
  key text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists request_attempts_key_idx
  on public.request_attempts (scope, key, attempted_at desc);
create index if not exists request_attempts_age_idx
  on public.request_attempts (attempted_at);

alter table public.request_attempts enable row level security;

-- Service role only: no policy is added, and no app role holds a grant.
revoke all on public.request_attempts from public, anon, authenticated, service_role;
grant select, insert, delete on public.request_attempts to service_role;

-- One transaction per attempt: the advisory lock serializes two instances that
-- take the same (scope, key) pair, so the count they read is the count that
-- writes. A refusal writes no row, so a blocked request cannot extend the
-- window by retrying. Drop first so a later return-type change (D-510) keeps
-- this file safe to re-apply.
drop function if exists public.record_request_attempt(text, text, integer, integer);

create function public.record_request_attempt(
  p_scope text,
  p_key text,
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
  perform pg_advisory_xact_lock(hashtext(p_scope || ':' || p_key)::bigint);

  -- Best effort retention: a row outside every window is dead weight.
  delete from public.request_attempts
   where attempted_at < now() - interval '2 hours';

  select count(*)::integer into used
    from public.request_attempts
   where scope = p_scope
     and key = p_key
     and attempted_at >= cutoff;

  if used >= p_limit then
    return query select false, used;
    return;
  end if;

  insert into public.request_attempts (scope, key) values (p_scope, p_key);
  return query select true, used + 1;
end;
$$;

revoke all on function public.record_request_attempt(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_request_attempt(text, text, integer, integer)
  to service_role;
