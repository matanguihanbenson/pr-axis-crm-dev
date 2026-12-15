-- Harden customer invoices and add the customer link token. Run after
-- 20261215001000_customer_invoices.sql.

alter table public.customer_invoices
  add column if not exists token text;
alter table public.customer_invoices drop constraint if exists customer_invoices_token_check;
alter table public.customer_invoices add constraint customer_invoices_token_check
  check (token is null or char_length(token) between 32 and 64);

update public.customer_invoices
set token = left(
  replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  48
)
where token is null;

create unique index if not exists customer_invoices_token_idx
  on public.customer_invoices (token)
  where token is not null;

drop trigger if exists customer_invoices_guard_state on public.customer_invoices;
drop function if exists public.customer_invoices_guard_state();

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

  if old.state in ('paid', 'void') then
    if new.state is distinct from old.state then
      raise exception 'CRM_VALIDATION_FAILED: a paid or void invoice cannot change'
        using errcode = '23514';
    end if;
    if v_content_changed
      or new.sent_at is distinct from old.sent_at
      or new.paid_at is distinct from old.paid_at
      or new.voided_at is distinct from old.voided_at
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
    if new.paid_at is distinct from old.paid_at or new.voided_at is distinct from old.voided_at then
      raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
        using errcode = '23514';
    end if;
  elsif new.state = 'paid' and new.voided_at is distinct from old.voided_at then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice cannot change'
      using errcode = '23514';
  elsif new.state = 'void' and new.paid_at is distinct from old.paid_at then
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

create or replace function public.customer_invoice_lines_guard_content()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_state text;
  v_new_state text;
begin
  if tg_op = 'INSERT' then
    select state into v_state
    from public.customer_invoices
    where id = new.invoice_id;
    if v_state is not null and v_state <> 'draft' then
      raise exception 'CRM_VALIDATION_FAILED: a sent invoice line cannot change'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select state into v_state
  from public.customer_invoices
  where id = old.invoice_id;
  if v_state is not null and v_state <> 'draft' then
    raise exception 'CRM_VALIDATION_FAILED: a sent invoice line cannot change'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    if new.invoice_id is distinct from old.invoice_id then
      select state into v_new_state
      from public.customer_invoices
      where id = new.invoice_id;
      if v_new_state is not null and v_new_state <> 'draft' then
        raise exception 'CRM_VALIDATION_FAILED: a sent invoice line cannot change'
          using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  return old;
end;
$$;

drop trigger if exists customer_invoice_lines_guard_content on public.customer_invoice_lines;
create trigger customer_invoice_lines_guard_content
before insert or update or delete on public.customer_invoice_lines
for each row execute function public.customer_invoice_lines_guard_content();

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
      where i.state = 'sent' and p_today is not null and i.due_date < p_today
    )::bigint
  from public.customer_invoices i
  where i.tenant_id = public.app_current_tenant_id();
$$;

drop policy if exists customer_invoice_counters_tenant_all on public.customer_invoice_counters;
drop policy if exists customer_invoices_tenant_all on public.customer_invoices;
drop policy if exists customer_invoice_lines_tenant_all on public.customer_invoice_lines;
drop policy if exists customer_invoice_counters_tenant_select on public.customer_invoice_counters;
drop policy if exists customer_invoices_tenant_select on public.customer_invoices;
drop policy if exists customer_invoice_lines_tenant_select on public.customer_invoice_lines;

create policy customer_invoice_counters_tenant_select on public.customer_invoice_counters
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy customer_invoices_tenant_select on public.customer_invoices
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy customer_invoice_lines_tenant_select on public.customer_invoice_lines
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and exists (
      select 1 from public.customer_invoices i
      where i.id = customer_invoice_lines.invoice_id
        and i.tenant_id = public.app_current_tenant_id()
    )
  );

revoke all on function public.customer_invoices_guard_content() from public, anon, authenticated;
revoke all on function public.customer_invoice_lines_guard_content() from public, anon, authenticated;
revoke all on function public.customer_invoice_summary(date) from public, anon;
grant execute on function public.customer_invoice_summary(date) to authenticated, service_role;

notify pgrst, 'reload schema';
