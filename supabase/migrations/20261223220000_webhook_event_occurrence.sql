-- The queue key was event:record, so a second part payment on one invoice, a
-- second edit of one deal, a task completed twice or a second website form from
-- one contact all collided with the first event and were dropped. The key now
-- carries the activity row that caused it, so only the same row twice is a
-- duplicate. The unique (endpoint_id, event_key) guard stays for that case.

drop function if exists public.enqueue_tenant_webhook_event(uuid, text, text, jsonb);

create or replace function public.enqueue_tenant_webhook_event(
  p_tenant uuid,
  p_event text,
  p_record text,
  p_payload jsonb,
  p_occurrence uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
  v_made integer;
begin
  select count(*) into v_recent
  from public.tenant_webhook_deliveries
  where tenant_id = p_tenant
    and created_at > now() - interval '1 hour';

  if v_recent >= 200 then
    return 0;
  end if;

  insert into public.tenant_webhook_deliveries (
    tenant_id, endpoint_id, event, event_key, payload
  )
  select
    e.tenant_id, e.id, p_event,
    -- The activity row names this occurrence. Without one, a random part keeps
    -- the event instead of dropping it as a repeat of an older one.
    p_event || ':' || coalesce(p_record, '-') || ':' || coalesce(p_occurrence::text, gen_random_uuid()::text),
    p_payload
  from public.tenant_webhook_endpoints e
  where e.tenant_id = p_tenant
    and e.is_active
    and p_event = any (e.events)
  on conflict (endpoint_id, event_key) do nothing;

  get diagnostics v_made = row_count;
  return v_made;
end;
$$;

revoke all on function public.enqueue_tenant_webhook_event(uuid, text, text, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.enqueue_tenant_webhook_event(uuid, text, text, jsonb, uuid)
  to service_role;

notify pgrst, 'reload schema';
