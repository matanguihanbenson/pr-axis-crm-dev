-- SEC-103. The sign-in lock is counted on the email and the address together,
-- so one address cannot lock a named member out. The address limit still stops
-- one caller walking many emails. The email count stays for the CAPTCHA step.
-- The pair count is a read of this table, so the counting function does not
-- change and stays re-appliable.
-- Run after 20261130000001_login_attempts_atomic.sql.

create index if not exists login_attempts_pair_idx
  on public.login_attempts (email, ip, attempted_at);
