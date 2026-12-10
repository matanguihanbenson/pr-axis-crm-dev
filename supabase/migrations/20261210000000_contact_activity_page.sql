create index messages_contact_activity_idx on public.messages
  (tenant_id, contact_id, (coalesce(sent_at, created_at)), id);
create index appointments_contact_activity_idx on public.appointments
  (tenant_id, contact_id, (coalesce(starts_at, (booking_date + time '12:00') at time zone 'UTC', created_at)), id)
  where deleted_at is null;
create index workflow_runs_contact_activity_idx on public.workflow_runs
  (tenant_id, contact_id, created_at, id);

create function public.contact_activity_page(
  p_tenant uuid, p_contact uuid, p_messages boolean, p_appointments boolean,
  p_hidden_workflows text[], p_at timestamptz, p_id uuid, p_kind text, p_newer boolean
) returns table (
  at timestamptz, id uuid, kind text, title text, description text, failed boolean, has_more boolean
) language sql stable security invoker set search_path = '' as $$
  with events(at, id, kind, title, description, failed) as not materialized (
    select coalesce(m.sent_at, m.created_at), m.id, 'message'::text,
      (case m.direction when 'inbound' then 'Reply' else 'Sent' end) ||
      (case m.channel when 'sms' then ' by text' else ' by email' end),
      m.body, m.status in ('failed','bounced')
    from public.messages m
    where p_messages and m.tenant_id = p_tenant and m.contact_id = p_contact
    union all
    select coalesce(a.starts_at, (a.booking_date + time '12:00') at time zone 'UTC', a.created_at),
      a.id, 'appointment', 'Booking ' || replace(a.status, '_', ' '), a.title, a.status in ('no_show','cancelled')
    from public.appointments a
    where p_appointments and a.tenant_id = p_tenant and a.contact_id = p_contact and a.deleted_at is null
    union all
    select w.created_at, w.id, 'workflow', 'Automation ' || w.workflow || ', ' || w.status,
      w.event, w.status = 'failed'
    from public.workflow_runs w
    where w.tenant_id = p_tenant and w.contact_id = p_contact and w.workflow <> all(p_hidden_workflows)
  ), candidates as (
    (select * from events e where not p_newer
       and (p_at is null or (e.at,e.id,e.kind) < (p_at,p_id,p_kind))
     order by e.at desc, e.id desc, e.kind desc limit 51)
    union all
    (select * from events e where p_newer and (e.at,e.id,e.kind) > (p_at,p_id,p_kind)
     order by e.at, e.id, e.kind limit 51)
  ), numbered as (
    select c.*, count(*) over () > 50 as more,
      row_number() over (order by c.at, c.id, c.kind) as pos,
      count(*) over () as n
    from candidates c
  )
  select n.at,n.id,n.kind,n.title,n.description,n.failed,n.more
  from numbered n where case when p_newer then n.pos <= 50 else n.n - n.pos < 50 end
  order by n.at desc,n.id desc,n.kind desc
$$;

revoke all on function public.contact_activity_page(uuid,uuid,boolean,boolean,text[],timestamptz,uuid,text,boolean) from public, anon;
grant execute on function public.contact_activity_page(uuid,uuid,boolean,boolean,text[],timestamptz,uuid,text,boolean) to authenticated, service_role;
notify pgrst, 'reload schema';
