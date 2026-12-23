-- The Expenses page writes with the signed-in person's own client, not the
-- service role. The first expenses migration granted only select, so in
-- production every add, edit and delete was refused by the database and the
-- screen said "not saved". These three policies and their grants are the
-- missing half. Every row must belong to the business of the signed-in person,
-- on read and on write, and a write may not move a row to another business.

drop policy if exists expenses_tenant_insert on public.expenses;
create policy expenses_tenant_insert on public.expenses
  for insert to authenticated
  with check (tenant_id = public.app_current_tenant_id());

drop policy if exists expenses_tenant_update on public.expenses;
create policy expenses_tenant_update on public.expenses
  for update to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

drop policy if exists expenses_tenant_delete on public.expenses;
create policy expenses_tenant_delete on public.expenses
  for delete to authenticated
  using (tenant_id = public.app_current_tenant_id());

grant insert, update, delete on public.expenses to authenticated;

notify pgrst, 'reload schema';
