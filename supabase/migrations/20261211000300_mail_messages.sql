-- The inbound mail table (T-100, audit/run-3 mail skeleton). One row per
-- inbound message: the address it came to, the tenant it resolved to, the
-- sender, the subject, the body as text, the provider's SPF/DKIM/DMARC result,
-- the state and the time. The provider message id is unique, so a provider
-- retry writes no second row.
-- Run after 20261211000200_workflow_run_id.sql.

create table if not exists public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  -- No tenant when the address code resolves to nothing. Such a row is for
  -- the admin only; no client policy can see it.
  tenant_id uuid references public.tenants (id) on delete cascade,
  tenant_code text not null,
  address text not null,
  sender text not null,
  subject text not null default '',
  body_text text not null default '',
  thread_key text not null default '',
  provider_message_id text not null,
  mail_check jsonb not null default '{}'::jsonb,
  state text not null
    check (state in ('unverified', 'forwarded', 'quarantined', 'failed')),
  received_at timestamptz not null default now()
);

create unique index if not exists mail_messages_provider_id_key
  on public.mail_messages (provider_message_id);
create index if not exists mail_messages_tenant_state_idx
  on public.mail_messages (tenant_id, state, received_at desc);

alter table public.mail_messages enable row level security;

-- A client reads its own tenant's mail. There is no client write policy: the
-- inbound route and the admin use the service role.
drop policy if exists mail_messages_client_select on public.mail_messages;
create policy mail_messages_client_select on public.mail_messages
  for select
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.mail_messages from anon;
grant select on public.mail_messages to authenticated;
grant all on public.mail_messages to service_role;
