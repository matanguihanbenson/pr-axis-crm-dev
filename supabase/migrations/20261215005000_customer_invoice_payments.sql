-- Customer invoice part payments. The app records what the owner tells it and
-- never takes money. Run after 20261215004000_customer_invoices_send.sql.

alter table public.customer_invoices
  add column if not exists paid_by_payments boolean not null default false;

create table if not exists public.customer_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_id uuid not null references public.customer_invoices (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null,
  method text not null check (method in ('bank_transfer', 'card', 'cash', 'cheque', 'other')),
  note text check (note is null or length(note) <= 2000),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists customer_invoice_payments_invoice_idx
  on public.customer_invoice_payments (invoice_id, paid_on desc, created_at desc);
create index if not exists customer_invoice_payments_tenant_idx
  on public.customer_invoice_payments (tenant_id);

create or replace function public.customer_invoice_payments_guard_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'CRM_VALIDATION_FAILED: a payment cannot be changed; remove it and record it again'
    using errcode = '23514';
end;
$$;

drop trigger if exists customer_invoice_payments_guard_update on public.customer_invoice_payments;
create trigger customer_invoice_payments_guard_update
before update on public.customer_invoice_payments
for each row execute function public.customer_invoice_payments_guard_update();

create or replace function public.customer_invoices_guard_content()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_content_changed boolean;
begin
  if old.state = 'draft' then
    if new.state in ('sent', 'paid') and new.token is null then
      new.token := left(
        replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
        48
      );
    end if;
    return new;
  end if;

  v_content_changed :=
    new.id is distinct from old.id
    or new.tenant_id is distinct from old.tenant_id
    or new.number is distinct from old.number
    or new.company_id is distinct from old.company_id
    or new.contact_id is distinct from old.contact_id
    or new.quote_id is distinct from old.quote_id
    or new.issue_date is distinct from old.issue_date
    or new.due_date is distinct from old.due_date
    or new.currency is distinct from old.currency
    or new.note is distinct from old.note
    or new.total_cents is distinct from old.total_cents
    or new.token is distinct from old.token
    or new.created_at is distinct from old.created_at
    or new.updated_at is distinct from old.updated_at;

  if old.state = 'paid' then
    if old.paid_by_payments and new.state = 'sent' then
      if v_content_changed
        or new.sent_at is distinct from old.sent_at
        or new.voided_at is distinct from old.voided_at
        or new.paid_by_payments is distinct from false
        or (new.paid_at is distinct from old.paid_at and new.paid_at is not null)
      then
        raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
          using errcode = '23514';
      end if;
      return new;
    end if;

    if new.state is distinct from old.state then
      raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
        using errcode = '23514';
    end if;
    if v_content_changed
      or new.sent_at is distinct from old.sent_at
      or new.paid_at is distinct from old.paid_at
      or new.voided_at is distinct from old.voided_at
      or new.paid_by_payments is distinct from old.paid_by_payments
    then
      raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if old.state = 'void' then
    if new.state is distinct from old.state then
      raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
        using errcode = '23514';
    end if;
    if v_content_changed
      or new.sent_at is distinct from old.sent_at
      or new.paid_at is distinct from old.paid_at
      or new.voided_at is distinct from old.voided_at
      or new.paid_by_payments is distinct from old.paid_by_payments
    then
      raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if new.state is distinct from old.state and new.state not in ('paid', 'void') then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot go back to draft'
      using errcode = '23514';
  end if;

  if v_content_changed or new.sent_at is distinct from old.sent_at then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
      using errcode = '23514';
  end if;

  if new.state = old.state then
    if new.paid_at is distinct from old.paid_at
      or new.voided_at is distinct from old.voided_at
      or new.paid_by_payments is distinct from old.paid_by_payments
    then
      raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
        using errcode = '23514';
    end if;
  elsif new.state = 'paid' and new.voided_at is distinct from old.voided_at then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
      using errcode = '23514';
  elsif new.state = 'void'
    and (new.paid_at is distinct from old.paid_at
      or new.paid_by_payments is distinct from old.paid_by_payments)
  then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists customer_invoices_guard_content on public.customer_invoices;
create trigger customer_invoices_guard_content
before update on public.customer_invoices
for each row execute function public.customer_invoices_guard_content();

create or replace function public.record_customer_invoice_payment(
  p_tenant uuid,
  p_invoice uuid,
  p_amount_cents bigint,
  p_paid_on date,
  p_method text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_invoice public.customer_invoices;
  v_paid bigint;
  v_remaining bigint;
  v_method text;
  v_note text;
  v_payment_id uuid;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'CRM_VALIDATION_FAILED: the payment amount must be above zero'
      using errcode = '22023';
  end if;
  if p_paid_on is null then
    raise exception 'CRM_VALIDATION_FAILED: the payment day is required'
      using errcode = '22023';
  end if;

  v_method := lower(btrim(coalesce(p_method, '')));
  v_method := replace(replace(v_method, ' ', '_'), '-', '_');
  if v_method not in ('bank_transfer', 'card', 'cash', 'cheque', 'other') then
    raise exception 'CRM_VALIDATION_FAILED: that payment method is not valid'
      using errcode = '22023';
  end if;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and length(v_note) > 2000 then
    raise exception 'CRM_VALIDATION_FAILED: the payment note is too long'
      using errcode = '22023';
  end if;

  select * into v_invoice
  from public.customer_invoices
  where id = p_invoice and tenant_id = v_tenant
  for update;

  if v_invoice.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that invoice is not in this business'
      using errcode = '22023';
  end if;
  if v_invoice.state = 'paid' then
    raise exception 'CRM_VALIDATION_FAILED: a paid invoice takes no more payments'
      using errcode = '23514';
  end if;
  if v_invoice.state = 'void' then
    raise exception 'CRM_VALIDATION_FAILED: a void invoice takes no payments'
      using errcode = '23514';
  end if;

  select coalesce(sum(amount_cents), 0) into v_paid
  from public.customer_invoice_payments
  where tenant_id = v_tenant and invoice_id = p_invoice;

  v_remaining := v_invoice.total_cents - v_paid;
  if p_amount_cents > v_remaining then
    raise exception 'CRM_VALIDATION_FAILED: the payment is above what is still owed'
      using errcode = '22023';
  end if;

  insert into public.customer_invoice_payments (
    tenant_id, invoice_id, amount_cents, paid_on, method, note, recorded_by
  ) values (
    v_tenant, p_invoice, p_amount_cents, p_paid_on, v_method, v_note, auth.uid()
  )
  returning id into v_payment_id;

  if v_paid + p_amount_cents = v_invoice.total_cents then
    update public.customer_invoices
    set state = 'paid', paid_at = coalesce(paid_at, now()), paid_by_payments = true
    where id = p_invoice and tenant_id = v_tenant;
  end if;

  return v_payment_id;
end;
$$;

create or replace function public.remove_customer_invoice_payment(
  p_tenant uuid,
  p_payment uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_payment public.customer_invoice_payments;
  v_invoice public.customer_invoices;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_payment
  from public.customer_invoice_payments
  where id = p_payment and tenant_id = v_tenant
  for update;

  if v_payment.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that payment is not in this business'
      using errcode = '22023';
  end if;

  select * into v_invoice
  from public.customer_invoices
  where id = v_payment.invoice_id and tenant_id = v_tenant
  for update;

  if v_invoice.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that invoice is not in this business'
      using errcode = '22023';
  end if;
  if v_invoice.state = 'void' then
    raise exception 'CRM_VALIDATION_FAILED: a void invoice takes no payment changes'
      using errcode = '23514';
  end if;

  delete from public.customer_invoice_payments
  where id = p_payment and tenant_id = v_tenant;

  if v_invoice.state = 'paid' and v_invoice.paid_by_payments then
    update public.customer_invoices
    set state = 'sent', paid_at = null, paid_by_payments = false
    where id = v_invoice.id and tenant_id = v_tenant;
    return 'sent';
  end if;

  return v_invoice.state;
end;
$$;

create or replace function public.customer_invoice_summary(p_today date)
returns table (open_count bigint, open_cents bigint, past_due_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*) filter (where i.state in ('draft', 'sent'))::bigint,
    coalesce(
      sum(
        greatest(
          i.total_cents - coalesce((
            select sum(p.amount_cents)
            from public.customer_invoice_payments p
            where p.tenant_id = i.tenant_id and p.invoice_id = i.id
          ), 0),
          0
        )
      ) filter (where i.state in ('draft', 'sent')),
      0
    )::bigint,
    count(*) filter (
      where i.state = 'sent' and p_today is not null and i.due_date < p_today
    )::bigint
  from public.customer_invoices i
  where i.tenant_id = public.app_current_tenant_id();
$$;

alter table public.customer_invoice_payments enable row level security;

drop policy if exists customer_invoice_payments_tenant_all on public.customer_invoice_payments;
drop policy if exists customer_invoice_payments_tenant_select on public.customer_invoice_payments;

create policy customer_invoice_payments_tenant_select on public.customer_invoice_payments
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and exists (
      select 1 from public.customer_invoices i
      where i.id = customer_invoice_payments.invoice_id
        and i.tenant_id = public.app_current_tenant_id()
    )
  );

revoke all on public.customer_invoice_payments from public, anon, authenticated;
grant select on public.customer_invoice_payments to authenticated;
grant all on public.customer_invoice_payments to service_role;

revoke all on function public.customer_invoice_payments_guard_update() from public, anon, authenticated;
revoke all on function public.record_customer_invoice_payment(uuid, uuid, bigint, date, text, text) from public, anon;
revoke all on function public.remove_customer_invoice_payment(uuid, uuid) from public, anon;
grant execute on function public.record_customer_invoice_payment(uuid, uuid, bigint, date, text, text)
  to authenticated, service_role;
grant execute on function public.remove_customer_invoice_payment(uuid, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
