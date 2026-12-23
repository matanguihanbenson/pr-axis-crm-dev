-- The Leads strip needs grouped counts and a day sum over a business-timezone
-- period. PostgREST cannot group or sum, and reading every lead would cap at a
-- page, so the database does the grouping for one business. The function runs
-- with the caller's own rights, so the same row rules apply.

create or replace function public.lead_source_summary(
  p_tenant uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_previous_start timestamptz,
  p_previous_end timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with base as (
    select
      coalesce(nullif(btrim(c.source), ''), '') as source_key,
      coalesce(ls.label, '') as source_label,
      c.lifecycle,
      c.created_at,
      c.won_at
    from public.contacts c
    left join public.lead_sources ls
      on ls.tenant_id = c.tenant_id
     and ls.key = c.source
    where c.tenant_id = p_tenant
      and c.deleted_at is null
      and c.archived_at is null
  ),
  scoped as (
    select
      b.source_key,
      b.source_label,
      (b.created_at >= p_start and b.created_at < p_end) as in_leads,
      (
        b.lifecycle = 'won'
        and b.won_at is not null
        and b.won_at >= p_start
        and b.won_at < p_end
      ) as in_won,
      b.created_at,
      b.won_at
    from base b
    where (b.created_at >= p_start and b.created_at < p_end)
       or (
         b.lifecycle = 'won'
         and b.won_at is not null
         and b.won_at >= p_start
         and b.won_at < p_end
       )
  ),
  grouped as (
    select
      source_key,
      source_label,
      count(*) filter (where in_leads)::bigint as leads,
      count(*) filter (where in_won)::bigint as won,
      coalesce(
        sum(
          greatest(0, extract(epoch from (won_at - created_at)) / 86400.0)
        ) filter (where in_won),
        0
      ) as won_days_total
    from scoped
    group by source_key, source_label
  ),
  previous as (
    select count(*)::bigint as previous_leads
    from public.contacts c
    where p_previous_start is not null
      and p_previous_end is not null
      and c.tenant_id = p_tenant
      and c.deleted_at is null
      and c.archived_at is null
      and c.created_at >= p_previous_start
      and c.created_at < p_previous_end
  )
  select jsonb_build_object(
    'leads', coalesce((select sum(leads) from grouped), 0),
    'previousLeads', coalesce((select previous_leads from previous), 0),
    'won', coalesce((select sum(won) from grouped), 0),
    'wonDaysTotal', coalesce((select sum(won_days_total) from grouped), 0),
    'sources', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'source', source_key,
          'label', source_label,
          'leads', leads,
          'won', won,
          'wonDaysTotal', won_days_total
        )
        order by won desc, leads desc, source_key asc
      )
      from grouped
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.lead_source_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz)
  from public, anon;
grant execute on function public.lead_source_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz)
  to authenticated, service_role;

notify pgrst, 'reload schema';
