-- A monthly expense repeats itself. The original keeps one row per month in
-- expense_repeat_runs, so a second run of the daily job copies nothing. The copy
-- is a normal expense with repeat_source_id set and no receipt of its own.

alter table public.expenses
  add column if not exists repeat_monthly boolean not null default false;
alter table public.expenses
  add column if not exists repeat_source_id uuid references public.expenses (id) on delete set null;

create index if not exists expenses_repeat_source_idx
  on public.expenses (tenant_id, repeat_source_id);

create table public.expense_repeat_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  expense_id uuid not null references public.expenses (id) on delete cascade,
  period_date date not null,
  copy_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (expense_id, period_date)
);

create index expense_repeat_runs_tenant_idx
  on public.expense_repeat_runs (tenant_id, period_date desc);

alter table public.expense_repeat_runs enable row level security;

drop policy if exists expense_repeat_runs_tenant_select on public.expense_repeat_runs;
create policy expense_repeat_runs_tenant_select on public.expense_repeat_runs
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.expense_repeat_runs from public, anon, authenticated;
grant select on public.expense_repeat_runs to authenticated;
grant all on public.expense_repeat_runs to service_role;

-- The same day of the month, or that month's last day when the day is short.
create or replace function public.expense_repeat_period(p_start date, p_months integer)
returns date
language sql
immutable
set search_path = public
as $$
  with month as (
    select (date_trunc('month', p_start) + make_interval(months => p_months))::date as first_day
  )
  select first_day
    + least(
        extract(day from p_start)::int,
        extract(day from (first_day + interval '1 month' - interval '1 day'))::int
      ) - 1
  from month
$$;

revoke all on function public.expense_repeat_period(date, integer) from public, anon;
grant execute on function public.expense_repeat_period(date, integer)
  to authenticated, service_role;

create or replace function public.generate_due_expense_repeats(p_today date default current_date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := coalesce(p_today, current_date);
  v_origin public.expenses;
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
    v_index := 1;
    loop
      -- The 20 year guard stops a row with a date far in the past from running
      -- forever. A real repeat is caught up long before it.
      exit when v_index > 240;
      v_period := public.expense_repeat_period(v_origin.spent_on, v_index);
      exit when v_period > v_today;

      v_run_id := null;
      insert into public.expense_repeat_runs (tenant_id, expense_id, period_date)
      values (v_origin.tenant_id, v_origin.id, v_period)
      on conflict (expense_id, period_date) do nothing
      returning id into v_run_id;

      if v_run_id is not null then
        -- No receipt: each month's bill has its own file.
        insert into public.expenses (
          tenant_id, spent_on, paid_to, amount_cents, currency, category,
          project_id, contact_id, note, repeat_monthly, repeat_source_id, created_by
        ) values (
          v_origin.tenant_id, v_period, v_origin.paid_to, v_origin.amount_cents,
          v_origin.currency, v_origin.category, v_origin.project_id,
          v_origin.contact_id, v_origin.note, false, v_origin.id, v_origin.created_by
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
