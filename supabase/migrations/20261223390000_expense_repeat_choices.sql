-- A recurring expense can repeat every month, every 3 months or every year.
-- The schedule is stored on the expense itself: the rule, the anchor day it
-- counts from, how many periods it has already made, and the day it was stopped.
-- A copy is a normal expense: it counts once in the totals and never repeats.
--
-- repeat_monthly stays as a generated mirror of the rule, so the older readers,
-- the Recurring strip and the copy guard keep one answer.

alter table public.expenses
  add column if not exists repeat_rule text not null default 'none';
alter table public.expenses
  add column if not exists repeat_anchor date;
alter table public.expenses
  add column if not exists repeat_index integer not null default 0;
alter table public.expenses
  add column if not exists repeat_stopped_at timestamptz;

-- Every expense that repeated before this keeps repeating, on its own start day.
update public.expenses
set repeat_rule = 'monthly',
    repeat_anchor = coalesce(repeat_anchor, spent_on)
where repeat_monthly
  and repeat_source_id is null
  and repeat_rule = 'none';

alter table public.expenses drop constraint if exists expenses_repeat_not_on_copy;
-- The strip view reads the old column, so it is rebuilt further down.
drop view if exists public.expense_repeat_totals;
alter table public.expenses drop column if exists repeat_monthly;

alter table public.expenses
  add column if not exists repeat_monthly boolean generated always as (repeat_rule <> 'none') stored;

alter table public.expenses drop constraint if exists expenses_repeat_rule_valid;
alter table public.expenses drop constraint if exists expenses_repeat_stopped_needs_rule;

alter table public.expenses
  add constraint expenses_repeat_rule_valid
  check (repeat_rule in ('none', 'monthly', 'quarterly', 'yearly'));
alter table public.expenses
  add constraint expenses_repeat_not_on_copy
  check (repeat_source_id is null or repeat_rule = 'none');
alter table public.expenses
  add constraint expenses_repeat_stopped_needs_rule
  check (repeat_stopped_at is null or repeat_rule <> 'none');

create index if not exists expenses_repeat_due_idx
  on public.expenses (tenant_id, repeat_rule)
  where repeat_rule <> 'none' and repeat_stopped_at is null;

-- The next day of one repeat, counted from its anchor so a 31 keeps landing on
-- the last day of a short month and never drifts backwards.
create or replace function public.expense_repeat_next_date(
  p_anchor date,
  p_rule text,
  p_index integer
)
returns date
language sql
immutable
set search_path = public
as $$
  select public.expense_repeat_period(
    p_anchor,
    (greatest(coalesce(p_index, 0), 0) + 1) * case p_rule
      when 'monthly' then 1
      when 'quarterly' then 3
      when 'yearly' then 12
      else 1
    end
  )
$$;

revoke all on function public.expense_repeat_next_date(date, text, integer) from public, anon;
grant execute on function public.expense_repeat_next_date(date, text, integer)
  to authenticated, service_role;

-- The daily check. It makes every copy that is due and leaves a claim row per
-- period, so a second run on the same day copies nothing. A copy that fails
-- releases its claim and writes one activity row, so the next run tries again.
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
      -- A row dated far in the past is caught up long before this guard.
      exit when v_guard > 240;

      v_period := public.expense_repeat_next_date(
        coalesce(v_origin.repeat_anchor, v_origin.spent_on),
        v_origin.repeat_rule,
        v_index
      );
      exit when v_period > v_day;

      v_run_id := null;
      begin
        insert into public.expense_repeat_runs (tenant_id, expense_id, period_date)
        values (v_origin.tenant_id, v_origin.id, v_period)
        on conflict (expense_id, period_date) do nothing
        returning id into v_run_id;

        if v_run_id is not null then
          -- No receipt: each period's bill has its own file.
          insert into public.expenses (
            tenant_id, spent_on, paid_to, amount_cents, currency, category,
            project_id, contact_id, note, repeat_rule, repeat_source_id, created_by
          ) values (
            v_origin.tenant_id, v_period, v_origin.paid_to, v_origin.amount_cents,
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
            v_origin.tenant_id, null, 'Repeat schedule', 'expense.added', 'expense',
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
        -- Release the claim so the next run can take this period again, and
        -- keep one line that says the copy failed.
        if v_run_id is not null then
          delete from public.expense_repeat_runs where id = v_run_id;
        end if;

        insert into public.activity_log (
          tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id
        ) values (
          v_origin.tenant_id, null, 'Repeat schedule', 'expense.repeat_failed',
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

-- The Recurring strip counts the rules that still run, at a monthly value, so a
-- quarterly or yearly bill does not read as a monthly charge.
create or replace view public.expense_repeat_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  count(*)::bigint as rule_count,
  sum(
    case repeat_rule
      when 'monthly' then amount_cents
      when 'quarterly' then round(amount_cents / 3.0)
      else round(amount_cents / 12.0)
    end
  )::bigint as monthly_cents
from public.expenses
where repeat_rule <> 'none'
  and repeat_stopped_at is null
  and repeat_source_id is null
group by tenant_id, currency;

revoke all on public.expense_repeat_totals from public, anon, authenticated;
grant select on public.expense_repeat_totals to authenticated;
grant all on public.expense_repeat_totals to service_role;

-- A signed-out visit asks for the session context and had no grant, so every
-- redirect logged `permission denied for function app_context`. The function is
-- security definer and answers only `session_active: false` with no user, so the
-- grant is safe to give.
grant execute on function public.app_context() to anon;

notify pgrst, 'reload schema';
