-- Phase 1 of D-069. The app now writes every audit row through this one
-- service-role-only function, so a signed-in client can no longer forge an
-- actor or tenant. The audit_log table keeps its insert grants and the
-- admin-only policy until every caller is verified on this function.
--
-- The three security-definer functions from 20261129000100 keep calling it by
-- name; their source is re-parsed at call time, so the new return type changes
-- nothing for them. Dropping first is required because a return type cannot be
-- replaced in place.
drop function if exists public.audit_log_insert(
  uuid, uuid, text, text, text, uuid, jsonb
);

create function public.audit_log_insert(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_detail jsonb
)
returns public.audit_log
language plpgsql
security definer
set search_path = public
as $$
declare
  written public.audit_log;
begin
  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    p_tenant_id,
    p_actor_id,
    p_actor_role,
    p_action,
    p_target_type,
    p_target_id,
    coalesce(p_detail, '{}'::jsonb)
  )
  returning * into written;

  return written;
exception
  when others then
    raise exception 'CRM_AUDIT_WRITE_FAILED'
      using errcode = 'P0001', detail = SQLERRM;
end;
$$;

revoke all on function public.audit_log_insert(
  uuid, uuid, text, text, text, uuid, jsonb
) from public, anon, authenticated;
grant execute on function public.audit_log_insert(
  uuid, uuid, text, text, text, uuid, jsonb
) to service_role;
