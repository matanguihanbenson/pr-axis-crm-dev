-- A repeat can now run every N weeks. The frequency 'weeks' adds 7 x N days to
-- the next date, and N is stored on the rule. The weekly, monthly, quarterly and
-- yearly rules stay exactly as they are, so N defaults to 1 and is ignored for
-- them.

alter table public.customer_invoice_repeats
  add column if not exists interval_weeks integer not null default 1;

alter table public.customer_invoice_repeats
  drop constraint if exists customer_invoice_repeats_interval_weeks_check;
alter table public.customer_invoice_repeats
  add constraint customer_invoice_repeats_interval_weeks_check
  check (interval_weeks between 1 and 52);

alter table public.customer_invoice_repeats
  drop constraint if exists customer_invoice_repeats_frequency_check;
alter table public.customer_invoice_repeats
  add constraint customer_invoice_repeats_frequency_check
  check (frequency in ('weekly', 'weeks', 'monthly', 'quarterly', 'yearly'));

-- The old three argument version is replaced by one with the week count, so a
-- call with three arguments cannot pick between them.
drop function if exists public.customer_invoice_repeat_next_date(text, date, date);

create or replace function public.customer_invoice_repeat_next_date(
  p_frequency text,
  p_from date,
  p_first date,
  p_interval_weeks integer default 1
)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare
  v_weeks integer := greatest(coalesce(p_interval_weeks, 1), 1);
  v_anchor_day integer := extract(day from p_first)::integer;
  v_target date;
  v_last_day date;
begin
  if p_frequency = 'weekly' then
    return p_from + 7;
  end if;
  if p_frequency = 'weeks' then
    return p_from + (7 * v_weeks);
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

revoke all on function public.customer_invoice_repeat_next_date(text, date, date, integer)
  from public, anon;
grant execute on function public.customer_invoice_repeat_next_date(text, date, date, integer)
  to authenticated, service_role;

drop function if exists public.create_customer_invoice_repeat(uuid, uuid, text, date, integer);

create or replace function public.create_customer_invoice_repeat(
  p_tenant uuid,
  p_invoice uuid,
  p_frequency text,
  p_first_date date,
  p_ends_after integer default null,
  p_interval_weeks integer default 1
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
    note, total_cents, created_by, ends_after
  ) values (
    v_tenant, v_invoice.id, v_invoice.contact_id, v_invoice.company_id,
    v_invoice.contact_id is not null,
    coalesce(nullif(btrim(v_contact_name), ''), nullif(btrim(v_company_name), ''), 'No customer'),
    p_frequency, v_weeks, p_first_date, p_first_date, 'active', v_invoice.currency,
    v_invoice.note, v_invoice.total_cents, auth.uid(), p_ends_after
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

revoke all on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer)
  from public, anon;
grant execute on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer, integer)
  to authenticated, service_role;

-- The two callers of the next-date helper now pass the week count, so a rule
-- set to every N weeks moves on by 7 x N days.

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
        v_repeat.frequency, v_repeat.next_date, v_repeat.first_date, v_repeat.interval_weeks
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
  v_source public.customer_invoices;
  v_contact_id uuid;
  v_company_id uuid;
  v_contact_removed boolean;
  v_note text;
  v_period date;
  v_next date;
  v_gap integer;
  v_run_id uuid;
  v_invoice_id uuid;
  v_invoice_number text;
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
      update public.customer_invoice_repeats
      set state = 'paused',
          paused_reason = 'The business is not active. The repeat is paused.'
      where id = v_repeat.id;
      continue;
    end if;

    select * into v_source
    from public.customer_invoices
    where id = v_repeat.source_invoice_id and tenant_id = v_tenant.id;

    if v_source.id is null then
      update public.customer_invoice_repeats
      set state = 'paused',
          paused_reason = 'The source invoice is gone. Set up the repeat again from a saved invoice.'
      where id = v_repeat.id and tenant_id = v_tenant.id;
      continue;
    end if;
    if v_source.state = 'void' then
      update public.customer_invoice_repeats
      set state = 'paused',
          paused_reason = 'The source invoice is void. Resume the repeat after you choose a valid invoice.'
      where id = v_repeat.id and tenant_id = v_tenant.id;
      continue;
    end if;
    if not exists (
      select 1 from public.customer_invoice_repeat_lines rl
      where rl.repeat_id = v_repeat.id and rl.tenant_id = v_tenant.id
    ) then
      update public.customer_invoice_repeats
      set state = 'paused',
          paused_reason = 'The source invoice has no lines. Add lines to the repeat, then resume it.'
      where id = v_repeat.id and tenant_id = v_tenant.id;
      continue;
    end if;
    if v_repeat.ends_after is not null and v_repeat.copies_made >= v_repeat.ends_after then
      update public.customer_invoice_repeats
      set state = 'stopped', stopped_at = coalesce(stopped_at, now())
      where id = v_repeat.id and tenant_id = v_tenant.id;
      continue;
    end if;

    -- The copy keeps the same number of days between issue and due as the source.
    v_gap := greatest(coalesce(v_source.due_date - v_source.issue_date, 14), 0);

    v_guard := 0;
    while v_repeat.next_date <= v_today and v_guard < 24 loop
      -- The last copy already exists, so this period gets nothing and the rule stops.
      if v_repeat.ends_after is not null and v_repeat.copies_made >= v_repeat.ends_after then
        update public.customer_invoice_repeats
        set state = 'stopped', stopped_at = coalesce(stopped_at, now())
        where id = v_repeat.id and tenant_id = v_tenant.id;
        exit;
      end if;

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

        v_note := v_repeat.note;
        if v_contact_removed then
          v_note := concat_ws(
            E'\n\n', v_note,
            'The customer was removed since this repeat was set up. Add the customer again before you send this invoice.'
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
          v_period + v_gap,
          v_repeat.currency,
          v_note,
          'draft',
          0
        )
        returning id, number into v_invoice_id, v_invoice_number;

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

        insert into public.activity_log (
          tenant_id, actor_user_id, actor_name, action, target_type, target_label
        ) values (
          v_tenant.id, null, 'Repeat schedule', 'invoice.repeated', 'invoice',
          v_invoice_number
        );

        update public.customer_invoice_repeats
        set copies_made = copies_made + 1
        where id = v_repeat.id and tenant_id = v_tenant.id;
        v_repeat.copies_made := v_repeat.copies_made + 1;

        v_created := v_created + 1;
      end if;

      v_next := public.customer_invoice_repeat_next_date(
        v_repeat.frequency, v_period, v_repeat.first_date, v_repeat.interval_weeks
      );
      update public.customer_invoice_repeats
      set next_date = v_next
      where id = v_repeat.id and tenant_id = v_tenant.id;
      v_repeat.next_date := v_next;
    end loop;

    if v_repeat.ends_after is not null and v_repeat.copies_made >= v_repeat.ends_after then
      update public.customer_invoice_repeats
      set state = 'stopped', stopped_at = coalesce(stopped_at, now())
      where id = v_repeat.id and tenant_id = v_tenant.id;
    end if;
  end loop;

  return v_created;
end;
$$;

notify pgrst, 'reload schema';
