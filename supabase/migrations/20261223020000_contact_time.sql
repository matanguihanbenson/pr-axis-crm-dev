-- One page read for the contact page Time block: total logged hours, this
-- week's hours, and the newest entries on projects linked to this contact or
-- to the contact's company. Running timers have null minutes and never count.
-- The business comes from the session, never from an argument.
create or replace function public.time_entries_contact_page(
  p_contact uuid,
  p_week_start date default current_date,
  p_limit integer default 20,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_user uuid := auth.uid();
  v_company uuid;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 2000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_week_start date := coalesce(p_week_start, current_date);
  v_total bigint;
  v_week bigint;
  v_count bigint;
  v_has_more boolean;
  v_entries jsonb;
begin
  if v_tenant is null
     or v_user is null
     or public.app_current_role() not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select c.company_id
    into v_company
    from public.contacts c
   where c.id = p_contact
     and c.tenant_id = v_tenant;
  if not found then
    raise exception 'That person is not in this business.' using errcode = 'P0001';
  end if;

  with matched as (
    select
      e.id,
      e.minutes,
      e.spent_on,
      e.created_at,
      e.project_id,
      e.task_id,
      e.created_by,
      p.name as project_name,
      t.title as task_title
    from public.time_entries e
    join public.projects p
      on p.id = e.project_id
     and p.tenant_id = v_tenant
    left join public.tasks t
      on t.id = e.task_id
     and t.tenant_id = e.tenant_id
    where e.tenant_id = v_tenant
      and e.minutes is not null
      and (
        p.contact_id = p_contact
        or (v_company is not null and p.company_id = v_company)
      )
  ),
  totals as (
    select
      coalesce(sum(m.minutes), 0) as total,
      coalesce(sum(m.minutes) filter (
        where m.spent_on >= v_week_start and m.spent_on < v_week_start + 7
      ), 0) as week,
      count(*) as n
    from matched m
  ),
  page_rows as (
    select
      m.id,
      m.minutes,
      m.spent_on,
      m.created_at,
      m.project_id,
      m.project_name,
      m.task_id,
      m.task_title,
      m.created_by,
      pr.full_name,
      pr.email
    from matched m
    left join public.profiles pr on pr.id = m.created_by
    order by m.spent_on desc, m.created_at desc, m.id desc
    limit v_limit offset v_offset
  )
  select
    (select total from totals),
    (select week from totals),
    (select n from totals),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', x.id,
          'minutes', x.minutes,
          'spent_on', x.spent_on,
          'project_id', x.project_id,
          'project_name', x.project_name,
          'task_id', x.task_id,
          'task_title', x.task_title,
          'creator_label', coalesce(nullif(btrim(x.full_name), ''), x.email, 'Former member')
        )
        order by x.spent_on desc, x.created_at desc, x.id desc
      )
      from page_rows x
    ), '[]'::jsonb)
  into v_total, v_week, v_count, v_entries;

  v_has_more := v_offset + v_limit < v_count;

  return jsonb_build_object(
    'total_minutes', coalesce(v_total, 0),
    'week_minutes', coalesce(v_week, 0),
    'has_more', v_has_more,
    'entries', v_entries
  );
end
$$;

revoke all on function public.time_entries_contact_page(uuid, date, integer, integer)
  from public, anon;
grant execute on function public.time_entries_contact_page(uuid, date, integer, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
