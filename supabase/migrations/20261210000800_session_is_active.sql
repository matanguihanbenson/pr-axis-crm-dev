-- SEC-101. A revoked session must stop working before its token expires.
-- Access tokens stay signed until they expire, so every request checks that the
-- session row still exists and still belongs to the same member.
-- Run after 20261210000300_revoke_session_by_user.sql.

create or replace function public.session_is_active(
  p_user_id uuid,
  p_session_id uuid
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
      from auth.sessions
     where id = p_session_id
       and user_id = p_user_id
  );
$$;

revoke all on function public.session_is_active(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.session_is_active(uuid, uuid) to service_role;
