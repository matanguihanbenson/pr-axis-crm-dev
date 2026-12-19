-- A forward that does not leave must not read as forwarded. The row carries its
-- own state until the send works, and a provider retry sends it again under the
-- same provider message id. Run after 20261211001200_inbound_day_limits.sql.

alter table public.mail_messages drop constraint if exists mail_messages_state_check;
-- The state list stays a superset of every state used today, because tests
-- replay this file on a database that already holds newer rows.
alter table public.mail_messages
  add constraint mail_messages_state_check
  check (
    state in ('unverified', 'forwarded', 'quarantined', 'failed', 'refused', 'held',
      'forward_failed', 'sending')
  );

create index if not exists mail_messages_forward_failed_idx
  on public.mail_messages (tenant_id, received_at desc)
  where state = 'forward_failed';
