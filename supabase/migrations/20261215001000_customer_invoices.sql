-- Customer invoices are the bills a business sends to its own customer, made
-- from an accepted quote. They are separate from public.invoices, which holds
-- platform bills from pr-axis to a business.

create table public.customer_invoice_counters (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  last_number bigint not null default 0 check (last_number >= 0)
);

create table public.customer_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  number text not null check (length(btrim(number)) between 1 and 40),
  company_id uuid references public.companies (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  quote_id uuid references public.quotes (id) on delete set null,
  issue_date date not null,
  due_date date not null,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  note text check (note is null or length(note) <= 2000),
  state text not null default 'draft' check (state in ('draft', 'sent', 'paid', 'void')),
  total_cents bigint not null default 0 check (total_cents >= 0),
  sent_at timestamptz,
  paid_at timestamptz,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_invoices_due_after_issue check (due_date >= issue_date)
);

create unique index customer_invoices_tenant_number_idx
  on public.customer_invoices (tenant_id, number);
create index customer_invoices_tenant_created_idx
  on public.customer_invoices (tenant_id, created_at desc);
create index customer_invoices_tenant_state_idx
  on public.customer_invoices (tenant_id, state);
create index customer_invoices_quote_idx
  on public.customer_invoices (quote_id);

create table public.customer_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_id uuid not null references public.customer_invoices (id) on delete cascade,
  description text not null check (length(btrim(description)) between 1 and 200),
  quantity numeric(10, 3) not null check (quantity >= 1 and quantity <= 100000),
  unit_price_cents integer not null check (unit_price_cents between 0 and 100000000),
  amount_cents bigint not null check (amount_cents >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index customer_invoice_lines_invoice_idx
  on public.customer_invoice_lines (invoice_id, position);
create index customer_invoice_lines_tenant_idx
  on public.customer_invoice_lines (tenant_id);

create trigger customer_invoices_set_updated_at
before update on public.customer_invoices
for each row execute function public.set_updated_at();

create or replace function public.customer_invoices_guard_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.state <> 'draft' or old.sent_at is not null then
    -- A tenant delete removes the business row first, so its cascade can still
    -- clear the invoice. A direct delete while the business exists is refused.
    if exists (select 1 from public.tenants t where t.id = old.tenant_id) then
      raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot be deleted; void it instead'
        using errcode = '23514';
    end if;
  end if;
  return old;
end;
$$;

create trigger customer_invoices_guard_delete
before delete on public.customer_invoices
for each row execute function public.customer_invoices_guard_delete();

create or replace function public.customer_invoices_guard_state()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.state in ('paid', 'void') and new.state is distinct from old.state then
    raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
      using errcode = '23514';
  end if;
  if old.state = 'sent' and new.state = 'draft' then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot go back to draft'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger customer_invoices_guard_state
before update of state on public.customer_invoices
for each row execute function public.customer_invoices_guard_state();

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
  for share;

  if v_quote.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that quote is not in this business'
      using errcode = '22023';
  end if;
  if v_quote.status <> 'accepted' then
    raise exception 'CRM_VALIDATION_FAILED: only an accepted quote can be invoiced'
      using errcode = '22023';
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
    p_issue_date, p_due_date, v_currency, v_quote.note, 'draft', 0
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
  where l.quote_id = p_quote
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

create or replace function public.set_customer_invoice_state(
  p_tenant uuid,
  p_invoice uuid,
  p_state text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_invoice public.customer_invoices;
  v_now timestamptz := now();
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_state not in ('sent', 'paid', 'void') then
    raise exception 'CRM_VALIDATION_FAILED: that state is not valid for an invoice'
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
  if v_invoice.state = p_state then
    return true;
  end if;
  if v_invoice.state in ('paid', 'void') then
    raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
      using errcode = '23514';
  end if;

  update public.customer_invoices
  set
    state = p_state,
    sent_at = case when p_state = 'sent' then coalesce(sent_at, v_now) else sent_at end,
    paid_at = case when p_state = 'paid' then coalesce(paid_at, v_now) else paid_at end,
    voided_at = case when p_state = 'void' then coalesce(voided_at, v_now) else voided_at end
  where id = p_invoice and tenant_id = v_tenant;

  return true;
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
    coalesce(sum(i.total_cents) filter (where i.state in ('draft', 'sent')), 0)::bigint,
    count(*) filter (
      where i.state in ('draft', 'sent') and p_today is not null and i.due_date < p_today
    )::bigint
  from public.customer_invoices i
  where i.tenant_id = public.app_current_tenant_id();
$$;

alter table public.customer_invoice_counters enable row level security;
alter table public.customer_invoices enable row level security;
alter table public.customer_invoice_lines enable row level security;

create policy customer_invoice_counters_tenant_all on public.customer_invoice_counters
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy customer_invoices_tenant_all on public.customer_invoices
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy customer_invoice_lines_tenant_all on public.customer_invoice_lines
  for all to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and exists (
      select 1 from public.customer_invoices i
      where i.id = customer_invoice_lines.invoice_id
        and i.tenant_id = public.app_current_tenant_id()
    )
  )
  with check (
    tenant_id = public.app_current_tenant_id()
    and exists (
      select 1 from public.customer_invoices i
      where i.id = customer_invoice_lines.invoice_id
        and i.tenant_id = public.app_current_tenant_id()
    )
  );

revoke all on public.customer_invoice_counters from public, anon, authenticated;
revoke all on public.customer_invoices from public, anon, authenticated;
revoke all on public.customer_invoice_lines from public, anon, authenticated;
grant select on public.customer_invoices to authenticated;
grant select on public.customer_invoice_lines to authenticated;
grant all on public.customer_invoice_counters to service_role;
grant all on public.customer_invoices to service_role;
grant all on public.customer_invoice_lines to service_role;

revoke all on function public.customer_invoices_guard_delete() from public, anon, authenticated;
revoke all on function public.customer_invoices_guard_state() from public, anon, authenticated;
revoke all on function public.create_invoice_from_quote(uuid, uuid, date, date) from public, anon;
revoke all on function public.set_customer_invoice_state(uuid, uuid, text) from public, anon;
revoke all on function public.customer_invoice_summary(date) from public, anon;

grant execute on function public.create_invoice_from_quote(uuid, uuid, date, date)
  to authenticated, service_role;
grant execute on function public.set_customer_invoice_state(uuid, uuid, text)
  to authenticated, service_role;
grant execute on function public.customer_invoice_summary(date)
  to authenticated, service_role;
