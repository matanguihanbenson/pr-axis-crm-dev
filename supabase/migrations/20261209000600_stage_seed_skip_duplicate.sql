-- A tenant now gets its five stages from the pipeline trigger. The module seed
-- function (in any of its historical versions) also inserts five stages without
-- a pipeline. Those rows are the same five names, so the stage trigger fills the
-- pipeline and skips a duplicate instead of failing the tenant creation.
--
-- The app checks for a duplicate name before it calls create_stage and answers
-- with a plain validation message, so this skip is not the user's error path.

create or replace function public.pipeline_stages_default_pipeline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.pipeline_id is null then
    select p.id into new.pipeline_id
    from public.pipelines p
    where p.tenant_id = new.tenant_id and p.is_default
    limit 1;
  end if;

  if new.pipeline_id is not null and exists (
    select 1 from public.pipeline_stages s
    where s.pipeline_id = new.pipeline_id
      and lower(s.name) = lower(new.name)
  ) then
    return null;
  end if;

  return new;
end;
$$;
