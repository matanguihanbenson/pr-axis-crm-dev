-- RLS decides which rows a role may touch. A grant decides whether it may use
-- the table at all, and Postgres checks the grant first. Supabase did not add
-- default privileges for these SQL-created tables, so authenticated got
-- "permission denied for table profiles" before any policy ran.
-- Privileges follow the policies below them: no privilege without a policy.

grant select, insert, update, delete on public.tenants to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.tenant_modules to authenticated;
grant select, insert, update, delete on public.pipeline_stages to authenticated;
grant select, insert, update, delete on public.contacts to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select on public.workflow_runs to authenticated;
grant select, update on public.health_events to authenticated;
grant select on public.heartbeats to authenticated;
grant select, insert on public.audit_log to authenticated;
grant select, insert, update, delete on public.forms to authenticated;
grant select on public.form_submissions to authenticated;

-- tenant_credentials deliberately has no grant and no policy: service role only.

grant select, insert, update, delete on
  public.tenants,
  public.profiles,
  public.tenant_modules,
  public.tenant_credentials,
  public.pipeline_stages,
  public.contacts,
  public.messages,
  public.appointments,
  public.workflow_runs,
  public.health_events,
  public.heartbeats,
  public.forms,
  public.form_submissions
  to service_role;

-- append-only even for the server: an audit entry is never changed or removed
grant select, insert on public.audit_log to service_role;
grant select on public.public_tenants to service_role;

revoke all on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text
) to authenticated;
