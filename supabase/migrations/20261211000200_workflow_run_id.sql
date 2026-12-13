-- The run id binds one write-back to one run (SEC-303, audit/run-3). Without it
-- the same payload wrote two message rows and two run rows, so a retry put the
-- same email in a client's inbox twice. The unique index makes the second write
-- fail at the database, and the route answers it as a plain refusal.
-- Run after 20261211000100_request_attempts.sql.

alter table public.workflow_runs
  add column if not exists run_id uuid;

-- Old rows have no run id; a partial unique index leaves them alone.
create unique index if not exists workflow_runs_run_id_key
  on public.workflow_runs (run_id)
  where run_id is not null;

create index if not exists workflow_runs_run_id_lookup_idx
  on public.workflow_runs (tenant_id, run_id);
