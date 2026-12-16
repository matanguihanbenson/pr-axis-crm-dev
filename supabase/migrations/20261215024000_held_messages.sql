-- Held messages are released (sent) or deleted (dropped without sending).
-- Both outcomes keep the mail_messages row with who handled it and when, so
-- the audit trail is never removed. Keep the old values for existing rows.

alter table public.mail_messages
  drop constraint if exists mail_messages_resolution_check;

alter table public.mail_messages
  add constraint mail_messages_resolution_check check (
    (closed_at is null and resolution is null)
    or (
      closed_at is not null
      and resolution in ('spam', 'wanted', 'closed', 'sent', 'released', 'deleted')
    )
  );

create or replace function public.claim_held_mail(
  p_tenant_id uuid,
  p_message_id uuid,
  p_claimed_by uuid
)
returns table(result text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_state text;
  v_resolution text;
  v_claimed_at timestamptz;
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
      or (state = 'sending' and claimed_at is not null and claimed_at < now() - interval '5 minutes')
    )
  returning id into v_id;

  if v_id is not null then
    return query select 'claimed'::text;
    return;
  end if;

  select state, resolution, claimed_at
  into v_state, v_resolution, v_claimed_at
  from public.mail_messages
  where id = p_message_id
    and tenant_id = p_tenant_id;

  if not found then
    return query select 'missing'::text;
    return;
  end if;

  if v_resolution = 'deleted' then
    return query select 'deleted'::text;
    return;
  end if;

  if v_resolution in ('closed', 'sent', 'released') then
    return query select 'gone'::text;
    return;
  end if;

  if v_state = 'sending' then
    return query select 'sending'::text;
    return;
  end if;

  if v_state in ('forwarded', 'forward_failed') then
    return query select 'gone'::text;
    return;
  end if;

  return query select 'unchanged'::text;
end;
$$;

drop function if exists public.close_held_mail(uuid, uuid, uuid);

create or replace function public.delete_held_mail(
  p_tenant_id uuid,
  p_message_id uuid,
  p_deleted_by uuid
)
returns table(result text)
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
      closed_by = p_deleted_by,
      resolution = 'deleted'
  where id = p_message_id
    and tenant_id = p_tenant_id
    and state = 'held'
    and closed_at is null
  returning id into v_id;

  if v_id is not null then
    return query select 'deleted'::text;
    return;
  end if;

  select state, resolution
  into v_state, v_resolution
  from public.mail_messages
  where id = p_message_id
    and tenant_id = p_tenant_id;

  if not found then
    return query select 'missing'::text;
    return;
  end if;

  if v_resolution = 'deleted' then
    return query select 'already_deleted'::text;
    return;
  end if;

  if v_resolution in ('released', 'sent', 'closed') then
    return query select 'already_gone'::text;
    return;
  end if;

  if v_state = 'sending' then
    return query select 'sending'::text;
    return;
  end if;

  if v_state in ('forwarded', 'forward_failed') then
    return query select 'already_gone'::text;
    return;
  end if;

  return query select 'unchanged'::text;
end;
$$;

revoke all on function public.claim_held_mail(uuid, uuid, uuid) from public;
revoke all on function public.delete_held_mail(uuid, uuid, uuid) from public;
grant execute on function public.claim_held_mail(uuid, uuid, uuid) to service_role;
grant execute on function public.delete_held_mail(uuid, uuid, uuid) to service_role;
