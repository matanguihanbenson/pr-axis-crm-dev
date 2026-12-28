-- A bill is money spent only when it is paid. The day it is due stays in
-- spent_on; paid_on holds the day the money left, and is empty until then.
alter table public.expenses
  add column if not exists paid_on date;

-- Every row that already exists was recorded as spending, so its paid day is
-- its own day. A bill dated after today stays unpaid and keeps its due day.
update public.expenses
set paid_on = spent_on
where paid_on is null
  and spent_on <= current_date;

create or replace view public.expense_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  sum(amount_cents)::bigint as total_cents,
  count(*)::bigint as row_count
from public.expenses
where paid_on is not null
group by tenant_id, currency;

revoke all on public.expense_totals from public, anon, authenticated;
grant select on public.expense_totals to authenticated;
grant all on public.expense_totals to service_role;

create or replace view public.expense_month_category_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  date_trunc('month', spent_on)::date as month_start,
  category,
  sum(amount_cents)::bigint as total_cents,
  count(*)::bigint as row_count
from public.expenses
where paid_on is not null
group by tenant_id, currency, date_trunc('month', spent_on), category;

revoke all on public.expense_month_category_totals from public, anon, authenticated;
grant select on public.expense_month_category_totals to authenticated;
grant all on public.expense_month_category_totals to service_role;

create or replace view public.expense_missing_receipt_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  sum(amount_cents)::bigint as total_cents,
  count(*)::bigint as row_count
from public.expenses
where receipt_key is null
  and paid_on is not null
group by tenant_id, currency;

revoke all on public.expense_missing_receipt_totals from public, anon, authenticated;
grant select on public.expense_missing_receipt_totals to authenticated;
grant all on public.expense_missing_receipt_totals to service_role;

-- A repeat copy is a bill that was paid on its period day, so the spending
-- cards see it the day the repeat job made it.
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
  v_created integer := 0;
begin
  for v_origin in
    select * from public.expenses
    where repeat_monthly
      and repeat_source_id is null
    order by created_at, id
  loop
    v_day := coalesce(p_today, public.business_today(v_origin.tenant_id));
    if v_day is null then
      continue;
    end if;

    v_index := 1;
    loop
      exit when v_index > 240;
      v_period := public.expense_repeat_period(v_origin.spent_on, v_index);
      exit when v_period > v_day;

      v_run_id := null;
      insert into public.expense_repeat_runs (tenant_id, expense_id, period_date)
      values (v_origin.tenant_id, v_origin.id, v_period)
      on conflict (expense_id, period_date) do nothing
      returning id into v_run_id;

      if v_run_id is not null then
        -- repeat_monthly is a generated column now, so it is not written here.
        insert into public.expenses (
          tenant_id, spent_on, paid_on, paid_to, amount_cents, currency, category,
          project_id, contact_id, note, repeat_source_id, created_by
        ) values (
          v_origin.tenant_id, v_period, v_period, v_origin.paid_to, v_origin.amount_cents,
          v_origin.currency, v_origin.category, v_origin.project_id,
          v_origin.contact_id, v_origin.note, v_origin.id, v_origin.created_by
        )
        returning id into v_copy_id;

        update public.expense_repeat_runs
        set copy_id = v_copy_id
        where id = v_run_id and tenant_id = v_origin.tenant_id;

        insert into public.activity_log (
          tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id
        ) values (
          v_origin.tenant_id, null, 'Monthly repeat', 'expense.added', 'expense',
          v_origin.paid_to, v_copy_id
        );

        v_created := v_created + 1;
      end if;

      v_index := v_index + 1;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.generate_due_expense_repeats(date) from public, anon, authenticated;
grant execute on function public.generate_due_expense_repeats(date) to service_role;

notify pgrst, 'reload schema';
