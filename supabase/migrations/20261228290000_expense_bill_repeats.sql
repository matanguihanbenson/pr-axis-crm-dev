-- A repeating bill is added a week before it is due, so it is on the Expenses
-- page in time to be paid. The copy is a normal expense that waits to be paid:
-- it has no paid day until someone records one. A pause is not a stop, so it
-- keeps its rule and can resume later.

alter table public.expenses
  add column if not exists repeat_paused_at timestamptz;

alter table public.expenses drop constraint if exists expenses_repeat_paused_needs_rule;
alter table public.expenses
  add constraint expenses_repeat_paused_needs_rule
  check (repeat_paused_at is null or repeat_rule <> 'none');

create index if not exists expenses_repeat_paused_idx
  on public.expenses (tenant_id)
  where repeat_paused_at is not null;

comment on column public.expenses.repeat_paused_at is
  'When set, this repeat adds no bill until it is resumed. The rule and its day stay.';

create or replace function public.generate_due_expense_repeats(p_today date default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origin public.expenses;
  v_day date;
  v_period date;
  v_run_id uuid;
  v_copy_id uuid;
  v_index integer;
  v_guard integer;
  v_created integer := 0;
begin
  for v_origin in
    select * from public.expenses
    where repeat_rule <> 'none'
      and repeat_stopped_at is null
      and repeat_paused_at is null
      and repeat_source_id is null
    order by created_at, id
  loop
    v_day := coalesce(p_today, public.business_today(v_origin.tenant_id));
    if v_day is null then
      continue;
    end if;

    v_index := greatest(coalesce(v_origin.repeat_index, 0), 0);
    v_guard := 0;

    loop
      v_guard := v_guard + 1;
      exit when v_guard > 240;

      v_period := public.expense_repeat_next_date(
        coalesce(v_origin.repeat_anchor, v_origin.spent_on),
        v_origin.repeat_rule,
        v_index
      );
      -- Seven days of room to pay: the bill lands on the page before its day.
      exit when v_period > v_day + 7;

      v_run_id := null;
      begin
        insert into public.expense_repeat_runs (tenant_id, expense_id, period_date)
        values (v_origin.tenant_id, v_origin.id, v_period)
        on conflict (expense_id, period_date) do nothing
        returning id into v_run_id;

        if v_run_id is not null then
          -- No receipt: each bill has its own file. No paid day either, because
          -- this bill is placed early and waits to be paid.
          insert into public.expenses (
            tenant_id, spent_on, paid_on, paid_to, amount_cents, currency, category,
            project_id, contact_id, note, repeat_rule, repeat_source_id, created_by
          ) values (
            v_origin.tenant_id, v_period, null, v_origin.paid_to, v_origin.amount_cents,
            v_origin.currency, v_origin.category, v_origin.project_id,
            v_origin.contact_id, v_origin.note, 'none', v_origin.id, v_origin.created_by
          )
          returning id into v_copy_id;

          update public.expense_repeat_runs
          set copy_id = v_copy_id
          where id = v_run_id and tenant_id = v_origin.tenant_id;

          insert into public.activity_log (
            tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id
          ) values (
            v_origin.tenant_id, null, 'Repeating bill', 'expense.added', 'expense',
            v_origin.paid_to, v_copy_id
          );

          v_created := v_created + 1;
        end if;

        update public.expenses
        set repeat_index = v_index + 1
        where id = v_origin.id
          and tenant_id = v_origin.tenant_id
          and repeat_index < v_index + 1;

        v_index := v_index + 1;
      exception when others then
        -- Release the claim so the next run can take this period again.
        if v_run_id is not null then
          delete from public.expense_repeat_runs where id = v_run_id;
        end if;

        insert into public.activity_log (
          tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id
        ) values (
          v_origin.tenant_id, null, 'Repeating bill', 'expense.repeat_failed',
          'expense', v_origin.paid_to, v_origin.id
        );

        exit;
      end;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.generate_due_expense_repeats(date) from public, anon, authenticated;
grant execute on function public.generate_due_expense_repeats(date) to service_role;

notify pgrst, 'reload schema';
