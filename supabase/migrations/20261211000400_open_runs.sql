-- An open run (T-110). The app mints the run id and writes the row before it
-- calls n8n, so a result can only report a run that exists and only once. The
-- status list gains `open`; the result route moves the row to ok, skipped or
-- failed.
-- Run after 20261211000300_mail_messages.sql.

alter table public.workflow_runs
  drop constraint if exists workflow_runs_status_check;

alter table public.workflow_runs
  add constraint workflow_runs_status_check
  check (status in ('open', 'ok', 'skipped', 'failed'));
