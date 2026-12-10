-- A tenant's default pipeline is created by this trigger, not by the module seed
-- function. The historical module_features migration redefines that function
-- without pipeline knowledge (and the test suite re-applies it), so structure
-- cannot live there without being lost.
--
-- Trigger names fire in alphabetical order: tenants_00_seed_pipeline sorts
-- before tenants_seed_defaults, so the pipeline exists when the seed's stage
-- rows arrive and the stage trigger can fill their pipeline_id.

create or replace function public.seed_tenant_pipeline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pipeline uuid;
begin
  insert into public.pipelines (tenant_id, name, position, is_default)
  values (new.id, 'Contacts', 0, true)
  returning id into pipeline;

  insert into public.pipeline_stages (tenant_id, pipeline_id, name, position, is_won, is_lost)
  values
    (new.id, pipeline, 'New', 0, false, false),
    (new.id, pipeline, 'Contacted', 1, false, false),
    (new.id, pipeline, 'Booked', 2, false, false),
    (new.id, pipeline, 'Won', 3, true, false),
    (new.id, pipeline, 'Lost', 4, false, true);

  return new;
end;
$$;

drop trigger if exists tenants_00_seed_pipeline on public.tenants;
create trigger tenants_00_seed_pipeline
after insert on public.tenants
for each row execute function public.seed_tenant_pipeline();

-- The seed function keeps its module work only; the stage insert it also runs
-- lands on the default pipeline through pipeline_stages_default_pipeline.
create or replace function public.seed_tenant_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tenant_modules (tenant_id, module_id, enabled)
  select
    new.id,
    defaults.module_id,
    defaults.always_on or coalesce(platform.default_enabled, defaults.default_enabled)
  from (values
    ('core_crm', true, true),
    ('missed_call', true, false),
    ('instant_reply', true, false),
    ('nurture', true, false),
    ('appointment', true, false),
    ('no_show', true, false),
    ('stale_lead', true, false),
    ('review_request', true, false),
    ('reporting', true, false),
    ('booking_page', true, false),
    ('payment_link', false, false),
    ('extra_workflow_pack', false, false),
    ('extra_channel', false, false),
    ('extra_pipeline', false, false)
  ) as defaults (module_id, default_enabled, always_on)
  left join public.platform_modules as platform on platform.module_id = defaults.module_id
  on conflict (tenant_id, module_id) do nothing;

  return new;
end;
$$;
