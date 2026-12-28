-- An invoice repeat could only make a draft, so a retainer had to be sent by
-- hand every month. The repeat now stores what each copy becomes, and each run
-- records whether its copy went out, so one send cannot go twice on a retry.
--
-- This extends the table the repeats already use. A second repeat table would
-- duplicate the copy rules, the line copy and the per-period guard that already
-- live in generate_due_customer_invoice_repeats.

alter table public.customer_invoice_repeats
  add column if not exists mode text not null default 'draft';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'customer_invoice_repeats_mode_check'
  ) then
    alter table public.customer_invoice_repeats
      add constraint customer_invoice_repeats_mode_check
      check (mode in ('draft', 'send'));
  end if;
end
$$;

alter table public.customer_invoice_repeat_runs
  add column if not exists delivered_at timestamptz;

alter table public.customer_invoice_repeat_runs
  add column if not exists delivery_error text;

create index if not exists customer_invoice_repeat_runs_pending_idx
  on public.customer_invoice_repeat_runs (tenant_id, repeat_id)
  where delivered_at is null;

drop function if exists public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer);

create or replace function public.create_customer_invoice_repeat(
  p_tenant uuid,
  p_invoice uuid,
  p_frequency text,
  p_first_date date,
  p_ends_after integer default null,
  p_interval_weeks integer default 1,
  p_mode text default 'draft'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_invoice public.customer_invoices;
  v_contact_name text;
  v_company_name text;
  v_repeat_id uuid;
  v_weeks integer := coalesce(p_interval_weeks, 1);
  v_mode text := coalesce(nullif(btrim(p_mode), ''), 'draft');
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_frequency not in ('weekly', 'weeks', 'monthly', 'quarterly', 'yearly') then
    raise exception 'CRM_VALIDATION_FAILED: that repeat frequency is not valid'
      using errcode = '22023';
  end if;
  if v_mode not in ('draft', 'send') then
    raise exception 'CRM_VALIDATION_FAILED: a repeat copy is a draft or a sent invoice'
      using errcode = '22023';
  end if;
  if p_first_date is null then
    raise exception 'CRM_VALIDATION_FAILED: the first day is required'
      using errcode = '22023';
  end if;
  if p_ends_after is not null and (p_ends_after < 1 or p_ends_after > 999) then
    raise exception 'CRM_VALIDATION_FAILED: the last copy must be between 1 and 999'
      using errcode = '22023';
  end if;
  if v_weeks < 1 or v_weeks > 52 then
    raise exception 'CRM_VALIDATION_FAILED: the number of weeks must be between 1 and 52'
      using errcode = '22023';
  end if;

  select * into v_invoice
  from public.customer_invoices
  where id = p_invoice and tenant_id = v_tenant
  for share;

  if v_invoice.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that invoice is not in this business'
      using errcode = '22023';
  end if;
  if v_invoice.state not in ('draft', 'sent') then
    raise exception 'CRM_VALIDATION_FAILED: only a draft or sent invoice can repeat'
      using errcode = '22023';
  end if;

  select name into v_contact_name
  from public.contacts
  where id = v_invoice.contact_id and tenant_id = v_tenant;
  select name into v_company_name
  from public.companies
  where id = v_invoice.company_id and tenant_id = v_tenant;

  insert into public.customer_invoice_repeats (
    tenant_id, source_invoice_id, contact_id, company_id, had_contact,
    customer_name, frequency, interval_weeks, first_date, next_date, state, currency,
    note, total_cents, created_by, ends_after, mode
  ) values (
    v_tenant, v_invoice.id, v_invoice.contact_id, v_invoice.company_id,
    v_invoice.contact_id is not null,
    coalesce(nullif(btrim(v_contact_name), ''), nullif(btrim(v_company_name), ''), 'No customer'),
    p_frequency, v_weeks, p_first_date, p_first_date, 'active', v_invoice.currency,
    v_invoice.note, v_invoice.total_cents, auth.uid(), p_ends_after, v_mode
  )
  returning id into v_repeat_id;

  insert into public.customer_invoice_repeat_lines (
    tenant_id, repeat_id, source_line_id, description, quantity,
    unit_price_cents, amount_cents, position
  )
  select
    v_tenant, v_repeat_id, l.id, l.description, l.quantity,
    l.unit_price_cents, l.amount_cents, l.position
  from public.customer_invoice_lines l
  where l.invoice_id = v_invoice.id and l.tenant_id = v_tenant
  order by l.position, l.id;

  return v_repeat_id;
end;
$$;

revoke all on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer, text)
  from public, anon;
grant execute on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer, text)
  to authenticated, service_role;

-- The six-argument call still works and makes a draft, so an older caller or a
-- saved script does not fail after this migration.
create or replace function public.create_customer_invoice_repeat(
  p_tenant uuid,
  p_invoice uuid,
  p_frequency text,
  p_first_date date,
  p_ends_after integer,
  p_interval_weeks integer
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.create_customer_invoice_repeat(
    p_tenant, p_invoice, p_frequency, p_first_date, p_ends_after, p_interval_weeks, 'draft'
  )
$$;

revoke all on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer)
  from public, anon;
grant execute on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer)
  to authenticated, service_role;
