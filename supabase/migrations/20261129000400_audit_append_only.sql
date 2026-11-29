-- Phase 2 of D-069, with the D-074 scope: the table becomes append-only for
-- every application role. The security-definer writer keeps working because it
-- runs as the owner; no app role may insert, update, delete, truncate or alter
-- the trail directly.
revoke all on table public.audit_log
  from public, anon, authenticated, service_role;

drop policy if exists audit_log_admin_insert on public.audit_log;

-- D-069 keeps admin reads. D7 of the matrix fails without this, so the only
-- privilege restored is SELECT, still filtered by audit_log_admin_select.
grant select on table public.audit_log to authenticated;
