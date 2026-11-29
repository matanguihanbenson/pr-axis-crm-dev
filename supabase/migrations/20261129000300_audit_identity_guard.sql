-- D-080 step 1. The audit writer no longer trusts actor_id, actor_role or the
-- tenant when a user JWT is present: the session decides the actor, and a
-- client may only write to its active tenant. Validation sits outside the
-- insert's exception block so a rejected tenant is not reported as a failed
-- audit write. Service-role callers have no auth.uid() and keep passing the
-- system actor explicitly.
create or replace function public.audit_log_insert(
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
  session_actor uuid := auth.uid();
  session_role text;
begin
  if session_actor is not null then
    session_role := public.app_current_role();

    if session_role is null then
      raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
    end if;

    if not public.is_praxis_admin()
       and p_tenant_id is distinct from public.app_current_tenant_id() then
      raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
    end if;

    p_actor_id := session_actor;
    p_actor_role := session_role;
  end if;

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
  exception
    when others then
      raise exception 'CRM_AUDIT_WRITE_FAILED'
        using errcode = 'P0001', detail = SQLERRM;
  end;

  return written;
end;
$$;
