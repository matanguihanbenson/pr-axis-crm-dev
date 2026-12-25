-- An automated change names the automation or workflow that made it, so the
-- Activity page can say which rule acted. One extra column on the same table,
-- never a second log, and the page function returns it with each row.

alter table public.activity_log
  add column if not exists source text;

alter table public.activity_log
  drop constraint if exists activity_log_source_length;
alter table public.activity_log
  add constraint activity_log_source_length
  check (source is null or char_length(source) between 1 and 120);

create or replace function public.activity_log_page(
  p_tenant_id uuid,
  p_types text[] default null,
  p_person text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_day_from timestamptz default null,
  p_day_to timestamptz default null,
  p_week_from timestamptz default null,
  p_week_to timestamptz default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_person text;
  v_result jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'CRM_VALIDATION_FAILED: activity page limit or offset is out of range'
      using errcode = '22023';
  end if;

  if p_types is not null and not (
    p_types <@ array[
      'contact', 'lead', 'company', 'deal', 'task', 'quote',
      'invoice', 'expense', 'team', 'plan', 'module', 'webhook'
    ]::text[]
  ) then
    raise exception 'CRM_VALIDATION_FAILED: activity type filter is not valid'
      using errcode = '22023';
  end if;

  v_person := nullif(trim(coalesce(p_person, '')), '');
  if v_person is not null and char_length(v_person) > 200 then
    raise exception 'CRM_VALIDATION_FAILED: activity person filter is too long'
      using errcode = '22023';
  end if;

  with filtered as (
    select
      a.id, a.tenant_id, a.actor_user_id, a.actor_name, a.action,
      a.target_type, a.target_label, a.target_id, a.reason, a.source, a.created_at
    from public.activity_log a
    where a.tenant_id = p_tenant_id
      and (p_types is null or cardinality(p_types) = 0 or a.target_type = any(p_types))
      and (v_person is null or a.actor_name = v_person)
  ),
  page_rows as (
    select *
    from filtered
    order by created_at desc, id desc
    limit p_limit
    offset p_offset
  ),
  summary as (
    select
      count(*) filter (
        where a.created_at >= p_day_from and a.created_at < p_day_to
      )::bigint as today,
      count(*) filter (
        where a.created_at >= p_week_from and a.created_at < p_week_to
      )::bigint as week
    from public.activity_log a
    where a.tenant_id = p_tenant_id
  ),
  people as (
    select distinct a.actor_name
    from public.activity_log a
    where a.tenant_id = p_tenant_id
    order by a.actor_name
  ),
  latest as (
    select
      a.id, a.tenant_id, a.actor_user_id, a.actor_name, a.action,
      a.target_type, a.target_label, a.target_id, a.reason, a.source, a.created_at
    from public.activity_log a
    where a.tenant_id = p_tenant_id
    order by a.created_at desc, a.id desc
    limit 1
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'today', coalesce((select today from summary), 0),
    'week', coalesce((select week from summary), 0),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'tenant_id', r.tenant_id,
          'actor_user_id', r.actor_user_id,
          'actor_name', r.actor_name,
          'action', r.action,
          'target_type', r.target_type,
          'target_label', r.target_label,
          'target_id', r.target_id,
          'reason', r.reason,
          'source', r.source,
          'created_at', r.created_at
        )
        order by r.created_at desc, r.id desc
      )
      from page_rows r
    ), '[]'::jsonb),
    'last', (
      select jsonb_build_object(
        'id', l.id,
        'tenant_id', l.tenant_id,
        'actor_user_id', l.actor_user_id,
        'actor_name', l.actor_name,
        'action', l.action,
        'target_type', l.target_type,
        'target_label', l.target_label,
        'target_id', l.target_id,
        'reason', l.reason,
        'source', l.source,
        'created_at', l.created_at
      )
      from latest l
    ),
    'people', coalesce((
      select jsonb_agg(actor_name order by actor_name)
      from people
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.activity_log_page(uuid, text[], text, integer, integer, timestamptz, timestamptz, timestamptz, timestamptz)
  from public, anon;
grant execute on function public.activity_log_page(uuid, text[], text, integer, integer, timestamptz, timestamptz, timestamptz, timestamptz)
  to authenticated, service_role;

notify pgrst, 'reload schema';
