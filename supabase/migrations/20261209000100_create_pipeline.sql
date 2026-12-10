-- A new pipeline and its starter stages are one write. A half-created pipeline
-- would show an empty board and no way to add the missing stages from it.

create or replace function public.create_pipeline(p_name text, p_position integer default 0)
returns public.pipelines
language plpgsql
security definer
set search_path = public
as $$
declare
  tenant uuid := public.app_current_tenant_id();
  created public.pipelines;
  normalized text := trim(p_name);
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if length(normalized) < 1 or length(normalized) > 80 then
    raise exception 'CRM_VALIDATION_FAILED: a pipeline name is 1 to 80 characters'
      using errcode = '22023';
  end if;

  insert into public.pipelines (tenant_id, name, position, is_default)
  values (tenant, normalized, greatest(p_position, 0), false)
  returning * into created;

  insert into public.pipeline_stages (tenant_id, pipeline_id, name, position, is_won, is_lost)
  values
    (tenant, created.id, 'New', 0, false, false),
    (tenant, created.id, 'Contacted', 1, false, false),
    (tenant, created.id, 'Booked', 2, false, false),
    (tenant, created.id, 'Won', 3, true, false),
    (tenant, created.id, 'Lost', 4, false, true);

  return created;
end;
$$;

revoke all on function public.create_pipeline(text, integer) from public, anon;
grant execute on function public.create_pipeline(text, integer) to authenticated;
