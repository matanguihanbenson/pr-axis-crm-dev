-- A linked company can show its logo on the deal page, with its name as the
-- fallback when no logo is saved. The deal timeline also reads invoices by
-- company as well as by contact, so add the company lookup index. Run after
-- 20261216040000_contact_timeline.sql.

alter table public.companies
  add column if not exists logo_url text;

create index if not exists customer_invoices_tenant_company_idx
  on public.customer_invoices (tenant_id, company_id, updated_at desc, id desc);

notify pgrst, 'reload schema';
