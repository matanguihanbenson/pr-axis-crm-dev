-- Refund writes use the same door as every other payment write: a security-definer
-- function that checks the business and the role. The payment table stays read-only
-- for authenticated. The update guard still blocks changes to the payment itself,
-- and now allows the refund mark and its undo.

create or replace function public.customer_invoice_payments_guard_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
    or new.tenant_id is distinct from old.tenant_id
    or new.invoice_id is distinct from old.invoice_id
    or new.amount_cents is distinct from old.amount_cents
    or new.paid_on is distinct from old.paid_on
    or new.method is distinct from old.method
    or new.note is distinct from old.note
    or new.recorded_by is distinct from old.recorded_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'CRM_VALIDATION_FAILED: a payment cannot be changed; remove it and record it again'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.mark_customer_invoice_payment_refunded(
  p_tenant uuid,
  p_payment uuid,
  p_day date,
  p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_reason text;
  v_changed integer;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_day is null then
    raise exception 'CRM_VALIDATION_FAILED: the refund day is required'
      using errcode = '22023';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'CRM_VALIDATION_FAILED: the refund reason is too long'
      using errcode = '22023';
  end if;

  update public.customer_invoice_payments
  set refunded_at = ((p_day + time '12:00') at time zone 'UTC'),
      refund_reason = v_reason,
      refunded_by = auth.uid()
  where tenant_id = v_tenant
    and id = p_payment
    and refunded_at is null;
  get diagnostics v_changed = row_count;
  return v_changed = 1;
end;
$$;

create or replace function public.undo_customer_invoice_payment_refund(
  p_tenant uuid,
  p_payment uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_changed integer;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.customer_invoice_payments
  set refunded_at = null,
      refund_reason = null,
      refunded_by = null
  where tenant_id = v_tenant
    and id = p_payment
    and refunded_at is not null;
  get diagnostics v_changed = row_count;
  return v_changed = 1;
end;
$$;

revoke all on function public.mark_customer_invoice_payment_refunded(uuid, uuid, date, text) from public, anon;
revoke all on function public.undo_customer_invoice_payment_refund(uuid, uuid) from public, anon;
grant execute on function public.mark_customer_invoice_payment_refunded(uuid, uuid, date, text)
  to authenticated, service_role;
grant execute on function public.undo_customer_invoice_payment_refund(uuid, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
