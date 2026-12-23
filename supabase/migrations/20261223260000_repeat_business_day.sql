-- A repeat generator defaulted its day to current_date, which is the database's
-- UTC day. A business far from UTC could get a copy dated a day ahead. Both
-- generators now read the business's own local day from tenants.timezone when no
-- day is passed, and still accept an explicit day for a test or a backfill.

create or replace function public.business_day(p_instant timestamptz, p_timezone text)
returns date
language sql
stable
set search_path = public
as $$
  select (p_instant at time zone coalesce(nullif(btrim(p_timezone), ''), 'Asia/Manila'))::date
$$;

revoke all on function public.business_day(timestamptz, text) from public, anon;
grant execute on function public.business_day(timestamptz, text) to service_role;

create or replace function public.business_today(p_tenant uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select public.business_day(now(), t.timezone)
  from public.tenants t
  where t.id = p_tenant
$$;

revoke all on function public.business_today(uuid) from public, anon;
grant execute on function public.business_today(uuid) to service_role;

-- The expense repeat: one loop per original, and the due day is the day of the
-- business that owns that original.
create or replace function public.generate_due_expense_repeats(p_today date default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origin public.expenses;
  v_day date;
  v_period date;
  v_run_id uuid;
  v_copy_id uuid;
  v_index integer;
  v_created integer := 0;
begin
  for v_origin in
    select * from public.expenses
    where repeat_monthly
      and repeat_source_id is null
    order by created_at, id
  loop
    v_day := coalesce(p_today, public.business_today(v_origin.tenant_id));
    if v_day is null then
      continue;
    end if;

    v_index := 1;
    loop
      -- The 20 year guard stops a row with a date far in the past from running
      -- forever. A real repeat is caught up long before it.
      exit when v_index > 240;
      v_period := public.expense_repeat_period(v_origin.spent_on, v_index);
      exit when v_period > v_day;

      v_run_id := null;
      insert into public.expense_repeat_runs (tenant_id, expense_id, period_date)
      values (v_origin.tenant_id, v_origin.id, v_period)
      on conflict (expense_id, period_date) do nothing
      returning id into v_run_id;

      if v_run_id is not null then
        -- No receipt: each month's bill has its own file.
        insert into public.expenses (
          tenant_id, spent_on, paid_to, amount_cents, currency, category,
          project_id, contact_id, note, repeat_monthly, repeat_source_id, created_by
        ) values (
          v_origin.tenant_id, v_period, v_origin.paid_to, v_origin.amount_cents,
          v_origin.currency, v_origin.category, v_origin.project_id,
          v_origin.contact_id, v_origin.note, false, v_origin.id, v_origin.created_by
        )
        returning id into v_copy_id;

        update public.expense_repeat_runs
        set copy_id = v_copy_id
        where id = v_run_id and tenant_id = v_origin.tenant_id;

        insert into public.activity_log (
          tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id
        ) values (
          v_origin.tenant_id, null, 'Monthly repeat', 'expense.added', 'expense',
          v_origin.paid_to, v_copy_id
        );

        v_created := v_created + 1;
      end if;

      v_index := v_index + 1;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.generate_due_expense_repeats(date) from public, anon, authenticated;
grant execute on function public.generate_due_expense_repeats(date) to service_role;

-- The invoice repeat: the due day is the day of the business that owns the rule.
create or replace function public.generate_due_customer_invoice_repeats(
  p_today date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date;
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
    where state = 'active'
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

    v_today := coalesce(p_today, public.business_today(v_tenant.id));
    if v_today is null or v_repeat.next_date > v_today then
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
