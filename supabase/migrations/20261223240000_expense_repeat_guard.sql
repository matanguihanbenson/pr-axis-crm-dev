-- A monthly copy is made by the repeat job, so it must never hold the switch
-- itself. Before this, the switch could be ticked on a copy and the job ignored
-- it; if the original was later deleted, that copy silently started repeating.
-- Clear any such row, then refuse the shape in the database.

update public.expenses
set repeat_monthly = false
where repeat_source_id is not null
  and repeat_monthly;

alter table public.expenses
  drop constraint if exists expenses_repeat_not_on_copy;

alter table public.expenses
  add constraint expenses_repeat_not_on_copy
  check (repeat_source_id is null or repeat_monthly = false);

notify pgrst, 'reload schema';
