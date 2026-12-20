-- A reply token dies after 30 days (T-107 follow-up), and the quarantine data a
-- screen reads: a close state with the time, the person and the choice, plus
-- one atomic close that can only touch the tenant's own open row.
-- Run after 20261211000600_reply_verification.sql.

alter table public.mail_reply_tokens
  add column if not exists expires_at timestamptz;

-- A token minted before this migration gets 30 days from its own creation, so
-- a fresh deploy does not revive an old key or kill a recent one at once.
update public.mail_reply_tokens
   set expires_at = created_at + interval '30 days'
 where expires_at is null;

alter table public.mail_reply_tokens
  alter column expires_at set default now() + interval '30 days';
alter table public.mail_reply_tokens
  alter column expires_at set not null;

-- The old one-argument form is replaced, not overloaded: a caller that sends
-- only the hash still gets now(), and a test can send its own clock.
drop function if exists public.consume_reply_token(text);

create or replace function public.consume_reply_token(
  p_hash text,
  p_now timestamptz default now()
)
returns table (tenant_id uuid, thread_key text)
language sql
security definer
set search_path = public
as $$
  update public.mail_reply_tokens
     set used_at = p_now
   where token_hash = p_hash
     and used_at is null
     and expires_at > p_now
  returning mail_reply_tokens.tenant_id, mail_reply_tokens.thread_key;
$$;

revoke all on function public.consume_reply_token(text, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_reply_token(text, timestamptz) to service_role;

--
-- Quarantine close state. A closed row keeps every field and leaves the open
-- list by its closed_at value.
--
alter table public.mail_messages
  add column if not exists closed_at timestamptz;
alter table public.mail_messages
  add column if not exists closed_by uuid references auth.users (id) on delete set null;
alter table public.mail_messages
  add column if not exists resolution text;

alter table public.mail_messages drop constraint if exists mail_messages_resolution_check;
alter table public.mail_messages
  add constraint mail_messages_resolution_check
  check (
    (closed_at is null and resolution is null)
    or (
      closed_at is not null
      -- Superset: later closes record 'closed', 'sent', 'released' and
      -- 'deleted', so a replay must accept every value a current row can hold.
      and resolution in ('spam', 'wanted', 'closed', 'sent', 'released', 'deleted')
    )
  );

create index if not exists mail_messages_open_quarantine_idx
  on public.mail_messages (tenant_id, received_at desc, id desc)
  where closed_at is null and state in ('quarantined', 'refused');

-- One atomic close. The tenant and the open state are in the same statement, so
-- a stranger's id matches no row.
create or replace function public.close_quarantine_row(
  p_tenant_id uuid,
  p_message_id uuid,
  p_resolution text,
  p_closed_by uuid
)
returns table (closed_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_resolution not in ('spam', 'wanted') then
    return;
  end if;

  update public.mail_messages
     set closed_at = now(),
         closed_by = p_closed_by,
         resolution = p_resolution
   where id = p_message_id
     and tenant_id = p_tenant_id
     and closed_at is null
     and state in ('quarantined', 'refused')
  returning id into v_id;

  return query select v_id;
end;
$$;

revoke all on function public.close_quarantine_row(uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.close_quarantine_row(uuid, uuid, text, uuid)
  to service_role;
