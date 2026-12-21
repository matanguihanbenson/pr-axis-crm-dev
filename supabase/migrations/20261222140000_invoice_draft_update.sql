-- Edit a draft invoice. One transaction replaces the note, the two dates and
-- every line, recomputes the total from the lines, and gives any tracked entry
-- marked on this invoice back to unused, because its line is gone.
--
-- The invoice row is locked and its updated_at is compared with the one the
-- editor loaded, so a save from a stale page is refused. The business comes
-- from the session, never from an argument, and a sent, paid or void invoice
-- is refused here as well as in the app.

create or replace function public.invoice_update_draft(
  p_invoice uuid,
  p_expected_updated_at timestamptz,
  p_note text,
  p_issue_date date,
  p_due_date date,
  p_lines jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_invoice public.customer_invoices;
  v_total bigint;
  v_updated timestamptz;
  v_count integer;
  v_released integer;
begin
  if v_tenant is null or public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_invoice
  from public.customer_invoices
  where id = p_invoice and tenant_id = v_tenant
  for update;

  if v_invoice.id is null then
    raise exception 'That invoice is not in this business.' using errcode = 'P0001';
  end if;
  if v_invoice.state <> 'draft' then
    raise exception 'Only a draft invoice can change.' using errcode = 'P0001';
  end if;
  if p_expected_updated_at is null or v_invoice.updated_at is distinct from p_expected_updated_at then
    raise exception 'STALE: This invoice changed. Reload and try again.' using errcode = 'P0001';
  end if;
  if p_issue_date is null or p_due_date is null then
    raise exception 'An invoice needs an issue date and a due date.' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'An invoice needs at least one line.' using errcode = 'P0001';
  end if;
  if p_note is not null and length(p_note) > 2000 then
    raise exception 'The note is too long.' using errcode = 'P0001';
  end if;

  delete from public.customer_invoice_lines
  where tenant_id = v_tenant and invoice_id = p_invoice;

  insert into public.customer_invoice_lines (
    tenant_id, invoice_id, description, quantity, unit_price_cents, amount_cents, position
  )
  select
    v_tenant,
    p_invoice,
    coalesce(nullif(btrim(line ->> 'description'), ''), 'Line'),
    greatest(coalesce((line ->> 'quantity')::numeric, 0), 0),
    greatest(coalesce((line ->> 'unitPriceCents')::integer, 0), 0),
    round(greatest(coalesce((line ->> 'quantity')::numeric, 0), 0)
      * greatest(coalesce((line ->> 'unitPriceCents')::integer, 0), 0)),
    row_number() over ()
  from jsonb_array_elements(p_lines) as line;
  get diagnostics v_count = row_count;

  if v_count <> jsonb_array_length(p_lines) then
    raise exception 'The invoice did not save.' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_cents), 0) into v_total
  from public.customer_invoice_lines
  where tenant_id = v_tenant and invoice_id = p_invoice;

  -- The lines were replaced, so the hours that were on this draft go back to
  -- unused and can be added again at the right rate.
  update public.time_entries
  set invoice_id = null
  where tenant_id = v_tenant and invoice_id = p_invoice;
  get diagnostics v_released = row_count;

  update public.customer_invoices
  set
    note = p_note,
    issue_date = p_issue_date,
    due_date = p_due_date,
    total_cents = v_total,
    updated_at = now()
  where id = p_invoice and tenant_id = v_tenant
  returning updated_at into v_updated;

  return jsonb_build_object(
    'total_cents', v_total,
    'updated_at', v_updated,
    'released', v_released
  );
end
$$;

revoke all on function public.invoice_update_draft(uuid, timestamptz, text, date, date, jsonb) from public, anon;
grant execute on function public.invoice_update_draft(uuid, timestamptz, text, date, date, jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
