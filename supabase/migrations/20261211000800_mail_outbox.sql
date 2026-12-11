-- The outbound send record and its one-call retry (T-105 follow-up). One row
-- per message a caller means to send, keyed by a caller key. A second call
-- with the same key finds the first row and calls no provider. Run after
-- 20261211000700_quarantine_data.sql.

create table if not exists public.mail_outbox (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  message_key text not null,
  reason text not null,
  state text not null default 'sending'
    check (state in ('sending', 'sent', 'failed')),
  provider text,
  provider_message_id text,
  error text,
  ledger_id bigint,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (tenant_id, message_key)
);

create index if not exists mail_outbox_tenant_state_idx
  on public.mail_outbox (tenant_id, state, created_at desc);

alter table public.mail_outbox enable row level security;

-- A client reads its own sent mail. There is no client write: only the send
-- path writes, with the service role.
drop policy if exists mail_outbox_client_select on public.mail_outbox;
create policy mail_outbox_client_select on public.mail_outbox
  for select
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.mail_outbox from anon;
grant select on public.mail_outbox to authenticated;
grant all on public.mail_outbox to service_role;

--
-- Claim one message for a send. The advisory lock makes two callers with one
-- key take one row. A sent row is returned as sent; a fresh sending row is
-- in_flight; a failed row, or a sending row older than five minutes, is taken
-- again so a crash does not block the retry forever.
--
create or replace function public.claim_mail_outbox(
  p_tenant_id uuid,
  p_message_key text,
  p_reason text
)
returns table (outbox_id uuid, state text, provider_message_id text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_state text;
  v_provider_id text;
  v_created timestamptz;
begin
  perform pg_advisory_xact_lock(
    hashtext('mail_outbox:' || p_tenant_id::text || ':' || p_message_key)::bigint
  );

  insert into public.mail_outbox (tenant_id, message_key, reason, state)
  values (p_tenant_id, p_message_key, p_reason, 'sending')
  on conflict (tenant_id, message_key) do nothing
  returning id into v_id;

  -- The row this call made is ours, so it is not a stale claim.
  if v_id is not null then
    return query select v_id, 'sending', null::text;
    return;
  end if;

  select o.id, o.state, o.provider_message_id, o.created_at
    into v_id, v_state, v_provider_id, v_created
    from public.mail_outbox o
   where o.tenant_id = p_tenant_id
     and o.message_key = p_message_key;

  if v_state = 'sent' then
    return query select v_id, 'sent', v_provider_id;
    return;
  end if;

  if v_state = 'sending' and v_created > now() - interval '5 minutes' then
    return query select v_id, 'in_flight', null::text;
    return;
  end if;

  update public.mail_outbox
     set state = 'sending',
         created_at = now(),
         error = null
   where id = v_id
     and (
       state = 'failed'
       or (state = 'sending' and created_at <= now() - interval '5 minutes')
     )
  returning id into v_id;

  if v_id is null then
    return query select null::uuid, 'in_flight', null::text;
    return;
  end if;

  return query select v_id, 'sending', null::text;
end;
$$;

revoke all on function public.claim_mail_outbox(uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_mail_outbox(uuid, text, text) to service_role;
