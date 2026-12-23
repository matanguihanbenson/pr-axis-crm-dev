-- The invoice note is the note benny wrote on the quote, not the quote number.
-- A customer reads the work, not a code. Nothing else from the make-an-invoice
-- path changes: the same lines, prices, currency, customer, company, totals, the
-- once-only guard and the paid-by-payments default.

create or replace function public.create_invoice_from_quote(
  p_tenant uuid,
  p_quote uuid,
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
  v_quote public.quotes;
  v_company_id uuid;
  v_currency text;
  v_number bigint;
  v_invoice_id uuid;
  v_total bigint;
  v_existing uuid;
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

  select * into v_quote
  from public.quotes
  where id = p_quote and tenant_id = v_tenant
  for update;

  if v_quote.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that quote is not in this business'
      using errcode = '22023';
  end if;
  if v_quote.status = 'declined' then
    raise exception 'CRM_VALIDATION_FAILED: a declined quote cannot be invoiced'
      using errcode = '22023';
  end if;
  if v_quote.status not in ('accepted', 'sent') then
    raise exception 'CRM_VALIDATION_FAILED: only an accepted or sent quote can be invoiced'
      using errcode = '22023';
  end if;

  select id into v_existing
  from public.customer_invoices
  where tenant_id = v_tenant and quote_id = v_quote.id
  order by created_at, id
  limit 1;

  if v_existing is not null then
    raise exception 'CRM_VALIDATION_FAILED: that quote already has an invoice'
      using errcode = '23505';
  end if;

  if v_quote.contact_id is not null then
    select company_id into v_company_id
    from public.contacts
    where id = v_quote.contact_id and tenant_id = v_tenant;
  end if;

  select upper(coalesce(nullif(trim(currency_code), ''), 'USD')) into v_currency
  from public.tenants
  where id = v_tenant;
  v_currency := coalesce(v_currency, 'USD');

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
    v_tenant, 'INV-' || lpad(v_number::text, 4, '0'), v_company_id, v_quote.contact_id, v_quote.id,
    p_issue_date, p_due_date, v_currency,
    nullif(btrim(coalesce(v_quote.note, '')), ''), 'draft', 0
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
  from public.quote_lines l
  where l.quote_id = v_quote.id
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

notify pgrst, 'reload schema';
