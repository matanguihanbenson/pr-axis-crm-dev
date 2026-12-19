-- T-107. An address a reply may go to is stored from an inbound message that
-- passed the mail check. A reply carries a single-use token, and an inbound
-- message with a token we did not mint, or one already used, is stored as a
-- refusal and never forwarded. Run after 20261211000500_mail_limits.sql.

alter table public.mail_messages
  add column if not exists sender_changed boolean not null default false;
alter table public.mail_messages
  add column if not exists refusal_reason text;

alter table public.mail_messages drop constraint if exists mail_messages_state_check;
-- The state list stays a superset of every state used today, because tests
-- replay this file on a database that already holds newer rows.
alter table public.mail_messages
  add constraint mail_messages_state_check
  check (
    state in ('unverified', 'forwarded', 'quarantined', 'failed', 'refused', 'held',
      'forward_failed', 'sending')
  );

-- One verified sender per tenant thread. The row is written from an inbound
-- message that passed SPF, DKIM and DMARC. A new address on the same thread
-- never replaces it; the message is marked instead.
create table if not exists public.mail_thread_senders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  thread_key text not null,
  address text not null,
  mail_check jsonb not null default '{}'::jsonb,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (tenant_id, thread_key)
);

alter table public.mail_thread_senders enable row level security;

drop policy if exists mail_thread_senders_client_select on public.mail_thread_senders;
create policy mail_thread_senders_client_select on public.mail_thread_senders
  for select
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.mail_thread_senders from anon;
grant select on public.mail_thread_senders to authenticated;
grant all on public.mail_thread_senders to service_role;

-- Only the hash is stored, so a read of this table cannot mint a reply address.
create table if not exists public.mail_reply_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  thread_key text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create index if not exists mail_reply_tokens_thread_idx
  on public.mail_reply_tokens (tenant_id, thread_key, created_at desc);

alter table public.mail_reply_tokens enable row level security;
revoke all on public.mail_reply_tokens from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.mail_reply_tokens to service_role;

-- One atomic use. A second call finds no row, so a captured link cannot replay.
create or replace function public.consume_reply_token(p_hash text)
returns table (tenant_id uuid, thread_key text)
language sql
security definer
set search_path = public
as $$
  update public.mail_reply_tokens
     set used_at = now()
   where token_hash = p_hash
     and used_at is null
  returning mail_reply_tokens.tenant_id, mail_reply_tokens.thread_key;
$$;

revoke all on function public.consume_reply_token(text) from public, anon, authenticated;
grant execute on function public.consume_reply_token(text) to service_role;
