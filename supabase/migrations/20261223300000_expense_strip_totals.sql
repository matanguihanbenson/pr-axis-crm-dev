-- The Expenses strip needs two whole-set sums the existing readers do not give:
-- money with no receipt attached, and the active monthly repeat rules. PostgREST
-- cannot sum, and reading the rows would stop at a row cap, so the database
-- totals them per business and currency. Both views read with the caller's own
-- rights, so the same row rules apply.

create or replace view public.expense_missing_receipt_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  sum(amount_cents)::bigint as total_cents,
  count(*)::bigint as row_count
from public.expenses
where receipt_key is null
group by tenant_id, currency;

revoke all on public.expense_missing_receipt_totals from public, anon, authenticated;
grant select on public.expense_missing_receipt_totals to authenticated;
grant all on public.expense_missing_receipt_totals to service_role;

create or replace view public.expense_repeat_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  count(*)::bigint as rule_count,
  sum(amount_cents)::bigint as monthly_cents
from public.expenses
where repeat_monthly
  and repeat_source_id is null
group by tenant_id, currency;

revoke all on public.expense_repeat_totals from public, anon, authenticated;
grant select on public.expense_repeat_totals to authenticated;
grant all on public.expense_repeat_totals to service_role;

notify pgrst, 'reload schema';
