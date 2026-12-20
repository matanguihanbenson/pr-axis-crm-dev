-- The reply cap needs the thread on the sent record, so a second reply to the
-- same thread inside a day can be found without a second table. Run after
-- 20261211000800_mail_outbox.sql.

alter table public.mail_outbox add column if not exists thread_key text;

create index if not exists mail_outbox_thread_idx
  on public.mail_outbox (tenant_id, thread_key, sent_at desc);

drop function if exists public.claim_mail_outbox(uuid, text, text);

create or replace function public.claim_mail_outbox(
  p_tenant_id uuid,
  p_message_key text,
  p_reason text,
  p_thread_key text default null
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

  insert into public.mail_outbox (tenant_id, message_key, reason, state, thread_key)
  values (p_tenant_id, p_message_key, p_reason, 'sending', p_thread_key)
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

  update public.mail_outbox o
     set state = 'sending',
         created_at = now(),
         error = null,
         thread_key = coalesce(p_thread_key, o.thread_key)
   where o.id = v_id
     and (
       o.state = 'failed'
       or (o.state = 'sending' and o.created_at <= now() - interval '5 minutes')
     )
  returning o.id into v_id;

  if v_id is null then
    return query select null::uuid, 'in_flight', null::text;
    return;
  end if;

  return query select v_id, 'sending', null::text;
end;
$$;

revoke all on function public.claim_mail_outbox(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_mail_outbox(uuid, text, text, text)
  to service_role;
