-- Finish the repeat rules. The table, the snapshot, the pause and stop states
-- and the period guard already exist; this adds the count of copies, an optional
-- last copy, and the reasons a rule pauses instead of failing every day. The
-- copy keeps the source's issue-to-due gap, and every copy writes one activity
-- row so the contact Timeline shows it.

alter table public.customer_invoice_repeats
  add column if not exists copies_made integer not null default 0;
alter table public.customer_invoice_repeats
  add column if not exists ends_after integer;
alter table public.customer_invoice_repeats
  add column if not exists paused_reason text;

alter table public.customer_invoice_repeats
  drop constraint if exists customer_invoice_repeats_ends_after_check;
alter table public.customer_invoice_repeats
  add constraint customer_invoice_repeats_ends_after_check
  check (ends_after is null or ends_after between 1 and 999);

update public.customer_invoice_repeats r
set copies_made = (
  select count(*) from public.customer_invoice_repeat_runs n
  where n.repeat_id = r.id and n.invoice_id is not null
)
where r.copies_made = 0;

drop function if exists public.create_customer_invoice_repeat(uuid, uuid, text, date);

create or replace function public.create_customer_invoice_repeat(
  p_tenant uuid,
  p_invoice uuid,
  p_frequency text,
  p_first_date date,
  p_ends_after integer default null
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
  if p_ends_after is not null and (p_ends_after < 1 or p_ends_after > 999) then
    raise exception 'CRM_VALIDATION_FAILED: the last copy must be between 1 and 999'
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
    note, total_cents, created_by, ends_after
  ) values (
    v_tenant, v_invoice.id, v_invoice.contact_id, v_invoice.company_id,
    v_invoice.contact_id is not null,
    coalesce(nullif(btrim(v_contact_name), ''), nullif(btrim(v_company_name), ''), 'No customer'),
    p_frequency, p_first_date, p_first_date, 'active', v_invoice.currency,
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

revoke all on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer) from public, anon;
grant execute on function public.create_customer_invoice_repeat(uuid, uuid, text, date, integer)
  to authenticated, service_role;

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
    -- A business that is gone or off pauses the rule, so it does not fail daily.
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
        v_repeat.frequency, v_period, v_repeat.first_date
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

revoke all on function public.generate_due_customer_invoice_repeats(date) from public, anon, authenticated;
grant execute on function public.generate_due_customer_invoice_repeats(date) to service_role;

notify pgrst, 'reload schema';
