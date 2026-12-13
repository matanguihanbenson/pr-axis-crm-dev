-- A mail that failed the SPF, DKIM or DMARC check is unverified, and a person
-- must see it to act on it. The open quarantine list, its cursor index and its
-- close now include the unverified state. Run after
-- 20261211000700_quarantine_data.sql.

drop index if exists public.mail_messages_open_quarantine_idx;
create index if not exists mail_messages_open_quarantine_idx
  on public.mail_messages (tenant_id, received_at desc, id desc)
  where closed_at is null and state in ('quarantined', 'refused', 'unverified');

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
     and state in ('quarantined', 'refused', 'unverified')
  returning id into v_id;

  return query select v_id;
end;
$$;

revoke all on function public.close_quarantine_row(uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.close_quarantine_row(uuid, uuid, text, uuid)
  to service_role;
