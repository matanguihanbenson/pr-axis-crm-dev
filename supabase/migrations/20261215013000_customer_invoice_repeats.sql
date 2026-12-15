-- Repeating invoices. A repeat stores a source invoice and a snapshot of its
-- lines, then makes one draft per period. The unique (repeat_id, period_date)
-- run row makes a second run for the same period a no-op. Runs happen inside
-- the database on a pg_cron schedule, never through n8n.

create table public.customer_invoice_repeats (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source_invoice_id uuid references public.customer_invoices (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  had_contact boolean not null default false,
  customer_name text not null check (length(btrim(customer_name)) between 1 and 255),
  frequency text not null check (frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  first_date date not null,
  next_date date not null,
  state text not null default 'active' check (state in ('active', 'paused', 'stopped')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  note text check (note is null or length(note) <= 2000),
  total_cents bigint not null default 0 check (total_cents >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stopped_at timestamptz
);

create index customer_invoice_repeats_tenant_idx
  on public.customer_invoice_repeats (tenant_id);
create index customer_invoice_repeats_invoice_idx
  on public.customer_invoice_repeats (source_invoice_id);
create index customer_invoice_repeats_contact_idx
  on public.customer_invoice_repeats (contact_id);
create index customer_invoice_repeats_company_idx
  on public.customer_invoice_repeats (company_id);
create index customer_invoice_repeats_due_idx
  on public.customer_invoice_repeats (next_date, id)
  where state = 'active';

create table public.customer_invoice_repeat_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  repeat_id uuid not null references public.customer_invoice_repeats (id) on delete cascade,
  source_line_id uuid,
  description text not null check (length(btrim(description)) between 1 and 200),
  quantity numeric(10, 3) not null check (quantity >= 1 and quantity <= 100000),
  unit_price_cents integer not null check (unit_price_cents between 0 and 100000000),
  amount_cents bigint not null check (amount_cents >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index customer_invoice_repeat_lines_repeat_idx
  on public.customer_invoice_repeat_lines (repeat_id, position, id);
create index customer_invoice_repeat_lines_tenant_idx
  on public.customer_invoice_repeat_lines (tenant_id);

create table public.customer_invoice_repeat_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  repeat_id uuid not null references public.customer_invoice_repeats (id) on delete cascade,
  period_date date not null,
  invoice_id uuid references public.customer_invoices (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (repeat_id, period_date)
);

create index customer_invoice_repeat_runs_tenant_idx
  on public.customer_invoice_repeat_runs (tenant_id);

create trigger customer_invoice_repeats_set_updated_at
before update on public.customer_invoice_repeats
for each row execute function public.set_updated_at();

alter table public.customer_invoice_repeats enable row level security;
alter table public.customer_invoice_repeat_lines enable row level security;
alter table public.customer_invoice_repeat_runs enable row level security;

drop policy if exists customer_invoice_repeats_tenant_select on public.customer_invoice_repeats;
create policy customer_invoice_repeats_tenant_select on public.customer_invoice_repeats
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists customer_invoice_repeat_lines_tenant_select on public.customer_invoice_repeat_lines;
create policy customer_invoice_repeat_lines_tenant_select on public.customer_invoice_repeat_lines
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists customer_invoice_repeat_runs_tenant_select on public.customer_invoice_repeat_runs;
create policy customer_invoice_repeat_runs_tenant_select on public.customer_invoice_repeat_runs
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.customer_invoice_repeats from public, anon, authenticated;
revoke all on public.customer_invoice_repeat_lines from public, anon, authenticated;
revoke all on public.customer_invoice_repeat_runs from public, anon, authenticated;
grant select on public.customer_invoice_repeats to authenticated;
grant select on public.customer_invoice_repeat_lines to authenticated;
grant select on public.customer_invoice_repeat_runs to authenticated;
grant all on public.customer_invoice_repeats to service_role;
grant all on public.customer_invoice_repeat_lines to service_role;
grant all on public.customer_invoice_repeat_runs to service_role;

create or replace function public.customer_invoice_repeat_next_date(
  p_frequency text,
  p_from date,
  p_first date
)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare
  v_anchor_day integer := extract(day from p_first)::integer;
  v_target date;
  v_last_day date;
begin
  if p_frequency = 'weekly' then
    return p_from + 7;
  end if;
  if p_frequency = 'monthly' then
    v_target := (date_trunc('month', p_from) + interval '1 month')::date;
  elsif p_frequency = 'quarterly' then
    v_target := (date_trunc('month', p_from) + interval '3 months')::date;
  elsif p_frequency = 'yearly' then
    v_target := (date_trunc('month', p_from) + interval '1 year')::date;
  else
    raise exception 'CRM_VALIDATION_FAILED: that repeat frequency is not valid'
      using errcode = '22023';
  end if;
  v_last_day := (date_trunc('month', v_target) + interval '1 month - 1 day')::date;
  return make_date(
    extract(year from v_target)::integer,
    extract(month from v_target)::integer,
    least(v_anchor_day, extract(day from v_last_day)::integer)
  );
end;
$$;

create or replace function public.create_customer_invoice_repeat(
  p_tenant uuid,
  p_invoice uuid,
  p_frequency text,
  p_first_date date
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
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_frequency not in ('weekly', 'monthly', 'quarterly', 'yearly') then
    raise exception 'CRM_VALIDATION_FAILED: that repeat frequency is not valid'
      using errcode = '22023';
  end if;
  if p_first_date is null then
    raise exception 'CRM_VALIDATION_FAILED: the first day is required'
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
    customer_name, frequency, first_date, next_date, state, currency,
    note, total_cents, created_by
  ) values (
    v_tenant, v_invoice.id, v_invoice.contact_id, v_invoice.company_id,
    v_invoice.contact_id is not null,
    coalesce(nullif(btrim(v_contact_name), ''), nullif(btrim(v_company_name), ''), 'No customer'),
    p_frequency, p_first_date, p_first_date, 'active', v_invoice.currency,
    v_invoice.note, v_invoice.total_cents, auth.uid()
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

create or replace function public.set_customer_invoice_repeat_state(
  p_tenant uuid,
  p_repeat uuid,
  p_state text,
  p_today date default current_date
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_repeat public.customer_invoice_repeats;
  v_today date := coalesce(p_today, current_date);
  v_guard integer := 0;
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_state not in ('active', 'paused', 'stopped') then
    raise exception 'CRM_VALIDATION_FAILED: that repeat state is not valid'
      using errcode = '22023';
  end if;

  select * into v_repeat
  from public.customer_invoice_repeats
  where id = p_repeat and tenant_id = v_tenant
  for update;

  if v_repeat.id is null then
    raise exception 'CRM_VALIDATION_FAILED: that repeat is not in this business'
      using errcode = '22023';
  end if;
  if v_repeat.state = 'stopped' and p_state <> 'stopped' then
    raise exception 'CRM_VALIDATION_FAILED: a stopped repeat cannot start again'
      using errcode = '22023';
  end if;
  if v_repeat.state = p_state then
    return true;
  end if;

  if v_repeat.state = 'paused' and p_state = 'active' then
    while v_repeat.next_date <= v_today and v_guard < 1000 loop
      v_repeat.next_date := public.customer_invoice_repeat_next_date(
        v_repeat.frequency, v_repeat.next_date, v_repeat.first_date
      );
      v_guard := v_guard + 1;
    end loop;
  end if;

  update public.customer_invoice_repeats
  set
    state = p_state,
    next_date = v_repeat.next_date,
    stopped_at = case
      when p_state = 'stopped' then coalesce(stopped_at, now())
      else stopped_at
    end
  where id = v_repeat.id and tenant_id = v_tenant;

  return true;
end;
$$;

create or replace function public.generate_due_customer_invoice_repeats(
  p_today date default current_date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := coalesce(p_today, current_date);
  v_repeat public.customer_invoice_repeats;
  v_tenant public.tenants;
  v_contact_id uuid;
  v_company_id uuid;
  v_contact_removed boolean;
  v_item_missing boolean;
  v_note text;
  v_period date;
  v_next date;
  v_run_id uuid;
  v_invoice_id uuid;
  v_number bigint;
  v_total bigint;
  v_created integer := 0;
  v_guard integer;
begin
  for v_repeat in
    select * from public.customer_invoice_repeats
    where state = 'active' and next_date <= v_today
    order by created_at, id
    for update
  loop
    select * into v_tenant
    from public.tenants
    where id = v_repeat.tenant_id
      and deleted_at is null
      and status = 'active';
    if v_tenant.id is null then
      continue;
    end if;

    v_guard := 0;
    while v_repeat.next_date <= v_today and v_guard < 24 loop
      v_period := v_repeat.next_date;
      v_guard := v_guard + 1;
      v_run_id := null;

      insert into public.customer_invoice_repeat_runs (tenant_id, repeat_id, period_date)
      values (v_repeat.tenant_id, v_repeat.id, v_period)
      on conflict (repeat_id, period_date) do nothing
      returning id into v_run_id;

      if v_run_id is not null then
        v_contact_id := v_repeat.contact_id;
        v_company_id := v_repeat.company_id;
        v_contact_removed := false;

        if v_contact_id is not null then
          if not exists (
            select 1 from public.contacts
            where id = v_contact_id and tenant_id = v_tenant.id and deleted_at is null
          ) then
            v_contact_id := null;
            v_contact_removed := true;
          end if;
        elsif v_repeat.had_contact then
          v_contact_removed := true;
        end if;

        if v_company_id is not null then
          if not exists (
            select 1 from public.companies
            where id = v_company_id and tenant_id = v_tenant.id and archived_at is null
          ) then
            v_company_id := null;
            v_contact_removed := true;
          end if;
        end if;

        v_item_missing := v_repeat.source_invoice_id is null;
        if not v_item_missing then
          select exists (
            select 1
            from public.customer_invoice_repeat_lines rl
            where rl.repeat_id = v_repeat.id
              and rl.source_line_id is not null
              and not exists (
                select 1 from public.customer_invoice_lines l
                where l.id = rl.source_line_id
                  and l.invoice_id = v_repeat.source_invoice_id
                  and l.tenant_id = v_tenant.id
              )
          ) into v_item_missing;
        end if;
        if not exists (
          select 1 from public.customer_invoice_repeat_lines rl
          where rl.repeat_id = v_repeat.id
        ) then
          v_item_missing := true;
        end if;

        v_note := v_repeat.note;
        if v_contact_removed then
          v_note := concat_ws(
            E'\n\n', v_note,
            'The customer was removed since this repeat was set up. Add the customer again before you send this invoice.'
          );
        end if;
        if v_item_missing then
          v_note := concat_ws(
            E'\n\n', v_note,
            'An item from the last invoice is missing. Check the items before you send this invoice.'
          );
        end if;
        if v_note is not null and length(v_note) > 2000 then
          v_note := left(v_note, 2000);
        end if;

        insert into public.customer_invoice_counters (tenant_id, last_number)
        values (v_tenant.id, 0)
        on conflict (tenant_id) do nothing;
        update public.customer_invoice_counters
        set last_number = last_number + 1
        where tenant_id = v_tenant.id
        returning last_number into v_number;

        insert into public.customer_invoices (
          tenant_id, number, company_id, contact_id, quote_id,
          issue_date, due_date, currency, note, state, total_cents
        ) values (
          v_tenant.id,
          'INV-' || lpad(v_number::text, 4, '0'),
          v_company_id,
          v_contact_id,
          null,
          v_period,
          v_period + 14,
          v_repeat.currency,
          v_note,
          'draft',
          0
        )
        returning id into v_invoice_id;

        insert into public.customer_invoice_lines (
          tenant_id, invoice_id, description, quantity,
          unit_price_cents, amount_cents, position
        )
        select
          v_tenant.id, v_invoice_id, rl.description, rl.quantity,
          rl.unit_price_cents, rl.amount_cents, rl.position
        from public.customer_invoice_repeat_lines rl
        where rl.repeat_id = v_repeat.id and rl.tenant_id = v_tenant.id
        order by rl.position, rl.id;

        select coalesce(sum(amount_cents), 0) into v_total
        from public.customer_invoice_lines
        where tenant_id = v_tenant.id and invoice_id = v_invoice_id;

        update public.customer_invoices
        set total_cents = v_total
        where id = v_invoice_id and tenant_id = v_tenant.id;

        update public.customer_invoice_repeat_runs
        set invoice_id = v_invoice_id
        where id = v_run_id and tenant_id = v_tenant.id;

        v_created := v_created + 1;
      end if;

      v_next := public.customer_invoice_repeat_next_date(
        v_repeat.frequency, v_period, v_repeat.first_date
      );
      update public.customer_invoice_repeats
      set next_date = v_next
      where id = v_repeat.id and tenant_id = v_tenant.id;
      v_repeat.next_date := v_next;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.customer_invoice_repeat_next_date(text, date, date) from public, anon;
revoke all on function public.create_customer_invoice_repeat(uuid, uuid, text, date) from public, anon;
revoke all on function public.set_customer_invoice_repeat_state(uuid, uuid, text, date) from public, anon;
revoke all on function public.generate_due_customer_invoice_repeats(date) from public, anon, authenticated;

grant execute on function public.customer_invoice_repeat_next_date(text, date, date) to authenticated, service_role;
grant execute on function public.create_customer_invoice_repeat(uuid, uuid, text, date) to authenticated, service_role;
grant execute on function public.set_customer_invoice_repeat_state(uuid, uuid, text, date) to authenticated, service_role;
grant execute on function public.generate_due_customer_invoice_repeats(date) to service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'generate-customer-invoice-repeats';

select cron.schedule(
  'generate-customer-invoice-repeats',
  '5 * * * *',
  'select public.generate_due_customer_invoice_repeats()'
);

notify pgrst, 'reload schema';
