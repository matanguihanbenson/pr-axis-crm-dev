-- The Expenses month cards and the top categories read the whole set, so the
-- database must total it. The old read stopped at 2000 rows and a bigger
-- business saw a number that was quietly short. One row per month, currency and
-- category is small, and the page adds up the rows it needs.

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
group by tenant_id, currency, date_trunc('month', spent_on), category;

revoke all on public.expense_month_category_totals from public, anon, authenticated;
grant select on public.expense_month_category_totals to authenticated;
grant all on public.expense_month_category_totals to service_role;

notify pgrst, 'reload schema';
