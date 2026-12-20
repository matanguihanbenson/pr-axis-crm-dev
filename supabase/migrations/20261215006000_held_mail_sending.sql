-- A held message is claimed as sending before the provider call, so a close
-- cannot win the race after a retry starts. One caller wins the claim; a stale
-- claim older than five minutes can be claimed again. Run after
-- 20261215002000_held_mail_screen.sql.

alter table public.mail_messages drop constraint if exists mail_messages_state_check;
alter table public.mail_messages
  add constraint mail_messages_state_check
  check (
    state in (
      'unverified', 'forwarded', 'quarantined', 'failed', 'refused', 'held',
      'forward_failed', 'sending'
    )
  );

alter table public.mail_messages drop constraint if exists mail_messages_resolution_check;
alter table public.mail_messages
  add constraint mail_messages_resolution_check
  check (
    (closed_at is null and resolution is null)
    or (
      closed_at is not null
      -- Superset: later releases record 'released' and 'deleted', so a replay
      -- must accept every value a current row can hold.
      and resolution in ('spam', 'wanted', 'closed', 'sent', 'released', 'deleted')
    )
  );

alter table public.mail_messages
  add column if not exists claimed_at timestamptz;
alter table public.mail_messages
  add column if not exists claimed_by uuid references auth.users (id) on delete set null;

create index if not exists mail_messages_held_open_idx
  on public.mail_messages (tenant_id, received_at desc, id desc)
  where state in ('held', 'sending') and closed_at is null;

-- Five minutes matches the mail outbox claim lease: long enough for the
-- provider timeout, short enough that a dead process does not strand a row.
create or replace function public.claim_held_mail(
  p_tenant_id uuid,
  p_message_id uuid,
  p_claimed_by uuid
)
returns table (result text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_state text;
  v_resolution text;
begin
  update public.mail_messages
     set state = 'sending',
         claimed_at = now(),
         claimed_by = p_claimed_by
   where id = p_message_id
     and tenant_id = p_tenant_id
     and closed_at is null
     and (
       state = 'held'
       or (
         state = 'sending'
         and (claimed_at is null or claimed_at < now() - interval '5 minutes')
       )
     )
  returning id into v_id;

  if v_id is not null then
    return query select 'claimed'::text;
    return;
  end if;

  select m.state, m.resolution
    into v_state, v_resolution
    from public.mail_messages m
   where m.id = p_message_id
     and m.tenant_id = p_tenant_id;

  if not found then
    return query select 'missing'::text;
    return;
  end if;

  if v_resolution = 'closed' then
    return query select 'closed'::text;
    return;
  end if;

  if v_resolution = 'sent' or v_state in ('forwarded', 'forward_failed') then
    return query select 'gone'::text;
    return;
  end if;

  if v_state = 'sending' then
    return query select 'sending'::text;
    return;
  end if;

  return query select 'unchanged'::text;
end;
$$;

create or replace function public.release_held_mail(
  p_tenant_id uuid,
  p_message_id uuid,
  p_claimed_by uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update public.mail_messages
     set state = 'held',
         claimed_at = null,
         claimed_by = null,
         held_reason = coalesce(
           nullif(btrim(coalesce(p_reason, '')), ''),
           held_reason
         )
   where id = p_message_id
     and tenant_id = p_tenant_id
     and state = 'sending'
     and closed_at is null
     and claimed_by is not distinct from p_claimed_by
  returning id into v_id;

  return v_id is not null;
end;
$$;

create or replace function public.close_held_mail(
  p_tenant_id uuid,
  p_message_id uuid,
  p_closed_by uuid
)
returns table (result text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_state text;
  v_resolution text;
begin
  update public.mail_messages
     set closed_at = now(),
         closed_by = p_closed_by,
         resolution = 'closed'
   where id = p_message_id
     and tenant_id = p_tenant_id
     and state = 'held'
     and closed_at is null
  returning id into v_id;

  if v_id is not null then
    return query select 'closed'::text;
    return;
  end if;

  select m.state, m.resolution
    into v_state, v_resolution
    from public.mail_messages m
   where m.id = p_message_id
     and m.tenant_id = p_tenant_id;

  if not found then
    return query select 'missing'::text;
    return;
  end if;

  if v_resolution = 'closed' then
    return query select 'already_closed'::text;
    return;
  end if;

  if v_resolution = 'sent' or v_state in ('forwarded', 'forward_failed') then
    return query select 'already_gone'::text;
    return;
  end if;

  if v_state = 'sending' then
    return query select 'sending'::text;
    return;
  end if;

  return query select 'unchanged'::text;
end;
$$;

revoke all on function public.claim_held_mail(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_held_mail(uuid, uuid, uuid) to service_role;
revoke all on function public.release_held_mail(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.release_held_mail(uuid, uuid, uuid, text) to service_role;
revoke all on function public.close_held_mail(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_held_mail(uuid, uuid, uuid) to service_role;
