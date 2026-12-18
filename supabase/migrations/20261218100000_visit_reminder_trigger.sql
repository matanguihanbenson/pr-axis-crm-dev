-- Visit reminder trigger. An automation can schedule one reminder for a booked
-- visit a set number of hours before it starts. Existing triggers keep their
-- current behaviour and get the default 24 hours on the new column.

alter table public.automations
  add column if not exists trigger_hours_before integer;

update public.automations
set trigger_hours_before = 24
where trigger_hours_before is null;

alter table public.automations
  alter column trigger_hours_before set default 24,
  alter column trigger_hours_before set not null;

alter table public.automations
  drop constraint if exists automations_trigger_hours_before_check;

alter table public.automations
  add constraint automations_trigger_hours_before_check
  check (trigger_hours_before between 1 and 720);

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
    'visit_coming_up',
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
    'visit_coming_up',
    'deal_won',
    'deal_stage_changed'
  ));

notify pgrst, 'reload schema';
