-- One transaction records the failure and returns the in-window counts, under a
-- per-email advisory lock, so concurrent failures for one email serialize.
create or replace function public.record_login_attempt(p_email text, p_ip text)
returns table (
  email_count int,
  ip_count int,
  email_locked boolean,
  ip_locked boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_email text := lower(trim(p_email));
  normalized_ip text := coalesce(nullif(trim(p_ip), ''), 'unknown');
begin
  perform pg_advisory_xact_lock(hashtext(normalized_email));

  insert into public.login_attempts (email, ip)
  values (normalized_email, normalized_ip);

  return query
    select
      (select count(*)::int from public.login_attempts
        where email = normalized_email
          and attempted_at >= now() - interval '15 minutes'),
      (select count(*)::int from public.login_attempts
        where ip = normalized_ip
          and attempted_at >= now() - interval '15 minutes'),
      (select count(*) >= 5 from public.login_attempts
        where email = normalized_email
          and attempted_at >= now() - interval '15 minutes'),
      (select count(*) >= 20 from public.login_attempts
        where ip = normalized_ip
          and attempted_at >= now() - interval '15 minutes');
end;
$$;

revoke all on function public.record_login_attempt(text, text)
  from public, anon, authenticated;
grant execute on function public.record_login_attempt(text, text)
  to service_role;
