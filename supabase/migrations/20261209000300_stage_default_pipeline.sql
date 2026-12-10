-- A stage insert that names no pipeline lands on the tenant's default pipeline.
-- Older writers and test fixtures predate the column, and a stage has to belong
-- to one pipeline; the default is the only safe guess.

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
  return new;
end;
$$;

create trigger pipeline_stages_default_pipeline
before insert on public.pipeline_stages
for each row execute function public.pipeline_stages_default_pipeline();
