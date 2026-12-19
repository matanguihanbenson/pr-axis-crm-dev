-- The inbound day limits (T-111, mail rule 4). Three counts stop a flood: one
-- per business, one per sender address at that business, and one for the whole
-- platform. A message a limit stops is kept and marked held with the key that
-- stopped it; nothing is dropped. Run after 20261211001100_quarantine_unverified.sql.

alter table public.mail_messages drop constraint if exists mail_messages_state_check;
-- The state list stays a superset of every state used today, because tests
-- replay this file on a database that already holds newer rows.
alter table public.mail_messages
  add constraint mail_messages_state_check
  check (
    state in ('unverified', 'forwarded', 'quarantined', 'failed', 'refused', 'held',
      'forward_failed', 'sending')
  );

alter table public.mail_messages
  add column if not exists held_reason text;

create index if not exists mail_messages_tenant_sender_idx
  on public.mail_messages (tenant_id, sender, received_at desc);

create index if not exists mail_messages_received_idx
  on public.mail_messages (received_at desc);

-- A limit that is missing or not a number holds the mail, so a fresh database
-- does not accept a flood by accident. The numbers are data, not code.
insert into public.system_settings (key, value)
values
  ('mail_inbound_tenant_day', '500'),
  ('mail_inbound_sender_day', '50'),
  ('mail_inbound_global_day', '5000')
on conflict (key) do nothing;

-- One reservation per inbound mail that would be forwarded. The advisory locks
-- take the platform count, the business count and the sender count in one
-- order, so two calls cannot both take the last seat. A held row is not
-- counted, because it never went out.
create or replace function public.reserve_inbound_mail(
  p_tenant_id uuid,
  p_sender text
)
returns table (
  allowed boolean,
  reason text,
  used_tenant_day integer,
  used_sender_day integer,
  used_global_day integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_limit integer;
  v_sender_limit integer;
  v_global_limit integer;
  v_tenant integer;
  v_sender integer;
  v_global integer;
  v_day_start timestamptz;
  v_sender_key text;
begin
  if p_tenant_id is null then
    return query select false, 'config', 0, 0, 0;
    return;
  end if;

  v_sender_key := lower(btrim(coalesce(p_sender, '')));

  perform pg_advisory_xact_lock(hashtext('mail_inbound_global')::bigint);
  perform pg_advisory_xact_lock(hashtext('mail_inbound:' || p_tenant_id::text)::bigint);
  perform pg_advisory_xact_lock(
    hashtext('mail_inbound_sender:' || p_tenant_id::text || ':' || v_sender_key)::bigint
  );

  v_tenant_limit := public.mail_setting_int('mail_inbound_tenant_day');
  v_sender_limit := public.mail_setting_int('mail_inbound_sender_day');
  v_global_limit := public.mail_setting_int('mail_inbound_global_day');

  if v_tenant_limit is null or v_sender_limit is null or v_global_limit is null then
    return query select false, 'config', 0, 0, 0;
    return;
  end if;

  v_day_start := date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  select count(*)::integer into v_tenant
    from public.mail_messages
   where tenant_id = p_tenant_id
     and received_at >= v_day_start
     and state <> 'held';

  select count(*)::integer into v_sender
    from public.mail_messages
   where tenant_id = p_tenant_id
     and lower(sender) = v_sender_key
     and received_at >= v_day_start
     and state <> 'held';

  select count(*)::integer into v_global
    from public.mail_messages
   where received_at >= v_day_start
     and state <> 'held';

  if v_tenant >= v_tenant_limit then
    return query select false, 'mail_inbound_tenant_day', v_tenant, v_sender, v_global;
    return;
  end if;

  if v_sender >= v_sender_limit then
    return query select false, 'mail_inbound_sender_day', v_tenant, v_sender, v_global;
    return;
  end if;

  if v_global >= v_global_limit then
    return query select false, 'mail_inbound_global_day', v_tenant, v_sender, v_global;
    return;
  end if;

  return query select true, null::text, v_tenant + 1, v_sender + 1, v_global + 1;
end;
$$;

revoke all on function public.reserve_inbound_mail(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_inbound_mail(uuid, text) to service_role;
