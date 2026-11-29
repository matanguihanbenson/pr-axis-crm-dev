-- D-080 step 1 and the database half of step 2. The user path derives the
-- actor from the session and rejects another tenant; the system path is a
-- separately named service-only function for the OAuth callback's system row.
-- The app call sites are unchanged for now: the main function keeps its
-- service_role grant until user-initiated writes move to the user client.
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

revoke all on function public.audit_log_insert(
  uuid, uuid, text, text, text, uuid, jsonb
) from public, anon;
grant execute on function public.audit_log_insert(
  uuid, uuid, text, text, text, uuid, jsonb
) to authenticated, service_role;

create or replace function public.audit_log_insert_system(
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
begin
  if auth.uid() is not null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return public.audit_log_insert(
    p_tenant_id,
    p_actor_id,
    p_actor_role,
    p_action,
    p_target_type,
    p_target_id,
    p_detail
  );
end;
$$;

revoke all on function public.audit_log_insert_system(
  uuid, uuid, text, text, text, uuid, jsonb
) from public, anon, authenticated;
grant execute on function public.audit_log_insert_system(
  uuid, uuid, text, text, text, uuid, jsonb
) to service_role;
