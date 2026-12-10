-- Session revoke is bound to its member (SEC-004, audit/run-1).
-- The old function deleted any session id in the project, so one tenant's
-- admin could sign out an unrelated user. The pair must match now.
-- Run after 20261210000200_booking_rate_limit.sql.

drop function if exists public.revoke_user_session(uuid);

create or replace function public.revoke_user_session(
  p_user_id uuid,
  p_session_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from auth.sessions
   where id = p_session_id
     and user_id = p_user_id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.revoke_user_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.revoke_user_session(uuid, uuid) to service_role;
