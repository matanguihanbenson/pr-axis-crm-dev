-- Tracked hours on a draft invoice. `time_entries.invoice_id` marks the row as
-- billed, so the same hours cannot land on two invoices. Null means not billed.
-- The neighbour time_entries migration is the pattern: a column, an index, a
-- tenant reference check and the same client-role gate.
--
-- `invoice_time_add` writes the lines, marks the entries and moves the invoice
-- total in one transaction. It takes the lines the app computed, because the
-- hours and the rounding rule live in lib/invoice-time.ts.

alter table public.time_entries
  add column if not exists invoice_id uuid references public.customer_invoices (id) on delete set null;

create index if not exists time_entries_tenant_invoice_idx
  on public.time_entries (tenant_id, invoice_id);

-- A raw caller can send a foreign invoice id; the reference trigger refuses it.
create or replace function public.time_entries_validate_invoice() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.invoice_id is not null and not exists (
    select 1 from public.customer_invoices i
    where i.id = new.invoice_id and i.tenant_id = new.tenant_id
  ) then
    raise exception 'That invoice is not in this business.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

drop trigger if exists time_entries_validate_invoice on public.time_entries;
create trigger time_entries_validate_invoice
before insert or update of tenant_id, invoice_id on public.time_entries
for each row execute function public.time_entries_validate_invoice();

create or replace function public.invoice_time_add(
  p_invoice uuid,
  p_entry_ids uuid[],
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
  v_position integer;
  v_lines integer;
  v_marked integer;
  v_total bigint;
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
    raise exception 'Only a draft invoice can take tracked time.' using errcode = 'P0001';
  end if;

  if p_entry_ids is null or array_length(p_entry_ids, 1) is null then
    raise exception 'Pick at least one logged entry.' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Pick at least one logged entry.' using errcode = 'P0001';
  end if;

  -- Every entry is in this business, logged, and not on any invoice yet.
  if exists (
    select 1 from unnest(p_entry_ids) as wanted(id)
    where not exists (
      select 1 from public.time_entries e
      where e.id = wanted.id
        and e.tenant_id = v_tenant
        and e.minutes is not null
        and e.invoice_id is null
    )
  ) then
    raise exception 'One of those entries is already on another invoice, or not in this business.'
      using errcode = 'P0001';
  end if;

  select coalesce(max(position), 0) into v_position
  from public.customer_invoice_lines
  where tenant_id = v_tenant and invoice_id = p_invoice;

  insert into public.customer_invoice_lines (
    tenant_id, invoice_id, description, quantity, unit_price_cents, amount_cents, position
  )
  select
    v_tenant,
    p_invoice,
    coalesce(nullif(line ->> 'description', ''), 'Tracked time'),
    greatest(coalesce((line ->> 'quantity')::numeric, 0), 0),
    greatest(coalesce((line ->> 'unitPriceCents')::bigint, 0), 0),
    greatest(coalesce((line ->> 'amountCents')::bigint, 0), 0),
    v_position + (row_number() over ())
  from jsonb_array_elements(p_lines) as line;
  get diagnostics v_lines = row_count;

  if v_lines <> jsonb_array_length(p_lines) then
    raise exception 'The tracked time did not save.' using errcode = 'P0001';
  end if;

  update public.time_entries
  set invoice_id = p_invoice
  where tenant_id = v_tenant and id = any (p_entry_ids) and invoice_id is null;
  get diagnostics v_marked = row_count;

  if v_marked <> array_length(p_entry_ids, 1) then
    raise exception 'One of those entries is already on another invoice.'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_cents), 0) into v_total
  from public.customer_invoice_lines
  where tenant_id = v_tenant and invoice_id = p_invoice;

  update public.customer_invoices
  set total_cents = v_total
  where id = p_invoice and tenant_id = v_tenant;

  return jsonb_build_object(
    'lines', (select count(*) from public.customer_invoice_lines
              where tenant_id = v_tenant and invoice_id = p_invoice),
    'total_cents', v_total,
    'marked', v_marked
  );
end
$$;

revoke all on function public.invoice_time_add(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.invoice_time_add(uuid, uuid[], jsonb)
  to authenticated, service_role;

revoke all on function public.time_entries_validate_invoice() from public, anon, authenticated;

notify pgrst, 'reload schema';
