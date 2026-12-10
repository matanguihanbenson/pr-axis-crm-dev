-- Deleting a pipeline removes its cards, then its stages, then the pipeline.
-- The stage foreign key is restrictive on purpose (a stage is deleted only
-- through delete_pipeline_stage, which moves its cards first), so the cascade
-- order is written out here rather than left to the planner.

create or replace function public.delete_pipeline(p_pipeline_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pipeline_row record;
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.id, p.tenant_id, p.archived_at, p.is_default into pipeline_row
  from public.pipelines p
  where p.id = p_pipeline_id;

  if pipeline_row.tenant_id is null or pipeline_row.tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if pipeline_row.is_default or pipeline_row.archived_at is null then
    raise exception 'CRM_VALIDATION_FAILED: archive a pipeline before deleting it'
      using errcode = '23514';
  end if;

  delete from public.opportunities where pipeline_id = p_pipeline_id;
  delete from public.pipeline_stages where pipeline_id = p_pipeline_id;
  delete from public.pipelines where id = p_pipeline_id;
end;
$$;

revoke all on function public.delete_pipeline(uuid) from public, anon;
grant execute on function public.delete_pipeline(uuid) to authenticated;
