-- The run log needs the original due time and the quiet-hours target to show
-- how long a held run waited, plus a finish time for when it ran.

alter table public.automation_runs
  add column if not exists original_due_at timestamptz,
  add column if not exists held_until timestamptz,
  add column if not exists finished_at timestamptz;

update public.automation_runs
set original_due_at = due_at
where original_due_at is null;

update public.automation_runs
set finished_at = updated_at
where finished_at is null
  and status in ('ok', 'skipped', 'failed');

alter table public.automation_runs
  alter column original_due_at set default now(),
  alter column original_due_at set not null;

create index if not exists automation_runs_tenant_finished_idx
  on public.automation_runs (tenant_id, finished_at desc nulls last, created_at desc);

notify pgrst, 'reload schema';
