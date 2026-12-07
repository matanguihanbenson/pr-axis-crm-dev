-- 20261129000400 revoked every privilege on audit_log from every application
-- role, so the admin audit reader fails with 42501. SELECT is the only
-- privilege restored here; the table stays append-only (D-209).
grant select on table public.audit_log to service_role;
