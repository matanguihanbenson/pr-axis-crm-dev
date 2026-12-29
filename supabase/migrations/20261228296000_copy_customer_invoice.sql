-- A copy of an invoice is a fresh draft with the same customer, lines, currency
-- and note. It takes the next number from the same counter as every other
-- invoice, so two copies can never share a number. Paid state, send history,
-- reminders, scheduled sends and repeats live in their own rows or columns and
-- are never copied. The quote link is left empty: the copy is not the quote's
-- invoice, so the quote still points at the invoice it was made into.
create or replace function public.copy_customer_invoice(
  p_tenant uuid,
  p_invoice uuid,
  p_issue_date date,
  p_due_date date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_source public.customer_invoices;
  v_number bigint;
  v_invoice_id uuid;
  v_total bigint;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_issue_date is null or p_due_date is null then
    raise exception 'CRM_VALIDATION_FAILED: the issue day and due day are required'
      using errcode = '22023';
  end if;
  if p_due_date < p_issue_date then
    raise exception 'CRM_VALIDATION_FAILED: the due day cannot be before the issue day'
      using errcode = '22023';
  end if;

  select * into v_source
  from public.customer_invoices
  where id = p_invoice and tenant_id = v_tenant and deleted_at is null
  for share;

  if v_source.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that invoice is not in this business'
      using errcode = '22023';
  end if;

  insert into public.customer_invoice_counters (tenant_id, last_number)
  values (v_tenant, 0)
  on conflict (tenant_id) do nothing;

  update public.customer_invoice_counters
  set last_number = last_number + 1
  where tenant_id = v_tenant
  returning last_number into v_number;

  insert into public.customer_invoices (
    tenant_id, number, company_id, contact_id, quote_id,
    issue_date, due_date, currency, note, state, total_cents
  ) values (
    v_tenant, 'INV-' || lpad(v_number::text, 4, '0'), v_source.company_id, v_source.contact_id, null,
    p_issue_date, p_due_date, v_source.currency, v_source.note, 'draft', 0
  )
  returning id into v_invoice_id;

  insert into public.customer_invoice_lines (
    tenant_id, invoice_id, description, quantity, unit_price_cents, amount_cents, position
  )
  select
    v_tenant,
    v_invoice_id,
    l.description,
    l.quantity,
    l.unit_price_cents,
    round(l.quantity * l.unit_price_cents)::bigint,
    l.position
  from public.customer_invoice_lines l
  where l.invoice_id = p_invoice and l.tenant_id = v_tenant
  order by l.position, l.id;

  select coalesce(sum(amount_cents), 0) into v_total
  from public.customer_invoice_lines
  where tenant_id = v_tenant and invoice_id = v_invoice_id;

  update public.customer_invoices
  set total_cents = v_total
  where id = v_invoice_id and tenant_id = v_tenant;

  return v_invoice_id;
end;
$$;

revoke all on function public.copy_customer_invoice(uuid, uuid, date, date) from public, anon;
grant execute on function public.copy_customer_invoice(uuid, uuid, date, date) to authenticated;
grant execute on function public.copy_customer_invoice(uuid, uuid, date, date) to service_role;
