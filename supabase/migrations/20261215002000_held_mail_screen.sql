-- The held-mail screen: a held row can be closed without sending, or sent on a
-- retry. Both handled outcomes keep the held reason and record who dealt with
-- the row and when. Run after 20261215001000_customer_invoices.sql.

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

create index if not exists mail_messages_held_waiting_idx
  on public.mail_messages (tenant_id, received_at desc, id desc)
  where state = 'held' and closed_at is null;

create index if not exists mail_messages_held_dealt_idx
  on public.mail_messages (tenant_id, closed_at desc, id desc)
  where resolution in ('closed', 'sent');

-- One atomic close. Only the tenant's own open held row is touched. The result
-- tells the screen whether it closed now, was already closed, or already went.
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

  return query select 'unchanged'::text;
end;
$$;

revoke all on function public.close_held_mail(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_held_mail(uuid, uuid, uuid) to service_role;
