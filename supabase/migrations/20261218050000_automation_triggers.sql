-- More automation triggers and the stage choice for the deal stage changed
-- trigger. Existing trigger values stay valid, and existing automations keep
-- their rows with no stage set unless they use the new stage trigger.

alter table public.automations
  add column if not exists trigger_stage_id uuid references public.pipeline_stages (id) on delete set null;

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.automations'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%trigger_type%'
  loop
    execute format('alter table public.automations drop constraint %I', constraint_row.conname);
  end loop;
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.automation_runs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%trigger_type%'
  loop
    execute format('alter table public.automation_runs drop constraint %I', constraint_row.conname);
  end loop;
end
$$;

alter table public.automations
  add constraint automations_trigger_type_check
  check (trigger_type in (
    'new_lead',
    'quote_accepted',
    'invoice_paid',
    'booking_created',
    'deal_won',
    'deal_stage_changed'
  ));

alter table public.automation_runs
  add constraint automation_runs_trigger_type_check
  check (trigger_type in (
    'new_lead',
    'quote_accepted',
    'invoice_paid',
    'booking_created',
    'deal_won',
    'deal_stage_changed'
  ));

create index if not exists automations_tenant_trigger_stage_idx
  on public.automations (tenant_id, trigger_type, trigger_stage_id, active);

notify pgrst, 'reload schema';
