-- Public abuse limits (D-510, 19 Dec 2026). The booking submit, quote answer
-- and sign-in actions reuse request_attempts, so every instance shares one
-- durable count. This replaces record_request_attempt so a refusal also
-- returns how long the caller must wait.
-- Run after 20261211000100_request_attempts.sql.

drop function if exists public.record_request_attempt(text, text, integer, integer);

create function public.record_request_attempt(
  p_scope text,
  p_key text,
  p_window_seconds integer,
  p_limit integer
)
returns table (allowed boolean, attempt_count integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - make_interval(secs => p_window_seconds);
  used integer;
  oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_scope || ':' || p_key)::bigint);

  -- Best effort retention: a row outside every window is dead weight.
  delete from public.request_attempts
   where attempted_at < now() - interval '2 hours';

  select count(*)::integer, min(attempted_at) into used, oldest
    from public.request_attempts
   where scope = p_scope
     and key = p_key
     and attempted_at >= cutoff;

  if used >= p_limit then
    return query
      select false,
             used,
             greatest(
               1,
               ceil(extract(epoch from (oldest + make_interval(secs => p_window_seconds) - now())))::integer
             );
    return;
  end if;

  insert into public.request_attempts (scope, key) values (p_scope, p_key);
  return query select true, used + 1, 0;
end;
$$;

revoke all on function public.record_request_attempt(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_request_attempt(text, text, integer, integer)
  to service_role;

notify pgrst, 'reload schema';
