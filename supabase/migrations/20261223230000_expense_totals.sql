-- The Expenses header needs the total of every expense of the business, not the
-- total of the page in view. PostgREST cannot sum, so this view does it in the
-- database. It reads with the caller's own rights, so the same row rules apply.

create or replace view public.expense_totals
with (security_invoker = true) as
select
  tenant_id,
  currency,
  sum(amount_cents)::bigint as total_cents,
  count(*)::bigint as row_count
from public.expenses
group by tenant_id, currency;

revoke all on public.expense_totals from public, anon, authenticated;
grant select on public.expense_totals to authenticated;
grant all on public.expense_totals to service_role;

notify pgrst, 'reload schema';
