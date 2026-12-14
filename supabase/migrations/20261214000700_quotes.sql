-- A quote is a price for one job, written for one person, in this business's
-- own currency. The money lives on its lines and the total is always the sum of
-- them, so no stored total can disagree with the lines it came from.

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  service_id uuid references public.services (id) on delete set null,
  -- Short and per business: Q-001, Q-002. Assigned by the trigger below.
  number text not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'accepted', 'declined', 'expired')),
  valid_until date,
  note text check (length(note) <= 2000),
  sent_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index quotes_tenant_number_idx on public.quotes (tenant_id, number);
create index quotes_tenant_created_idx on public.quotes (tenant_id, created_at desc);
create index quotes_tenant_contact_idx on public.quotes (tenant_id, contact_id);

create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  description text not null check (length(btrim(description)) between 1 and 200),
  -- An hour and a half is 1.5, and a third of an hour is 0.333.
  quantity numeric(10, 3) not null check (quantity >= 1 and quantity <= 100000),
  unit_price_cents integer not null check (unit_price_cents between 0 and 100000000),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index quote_lines_quote_idx on public.quote_lines (quote_id, position);

create trigger quotes_set_updated_at
before update on public.quotes
for each row execute function public.set_updated_at();

create trigger quote_lines_set_updated_at
before update on public.quote_lines
for each row execute function public.set_updated_at();

-- The number is read once and written under a lock on the business, so two
-- quotes saved at the same time cannot take the same number.
create or replace function public.quotes_assign_number() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  if new.number is not null and btrim(new.number) <> '' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(new.tenant_id::text));

  select coalesce(max(nullif(regexp_replace(number, '\D', '', 'g'), '')::integer), 0) + 1
    into v_next
    from public.quotes
   where tenant_id = new.tenant_id;

  new.number := 'Q-' || lpad(v_next::text, 3, '0');
  return new;
end
$$;

create trigger quotes_assign_number
before insert on public.quotes
for each row execute function public.quotes_assign_number();

revoke all on function public.quotes_assign_number() from public, anon, authenticated;

alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;

-- One policy, one business, and no admin policy: a praxis_admin owns no tenant,
-- so app_current_tenant_id() is null and none of a client's quotes reach staff.
create policy quotes_tenant_all on public.quotes
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

-- A line belongs to the quote that names it, and that quote names the business.
create policy quote_lines_tenant_all on public.quote_lines
  for all to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_lines.quote_id
        and q.tenant_id = public.app_current_tenant_id()
    )
  )
  with check (
    exists (
      select 1 from public.quotes q
      where q.id = quote_lines.quote_id
        and q.tenant_id = public.app_current_tenant_id()
    )
  );

revoke all on public.quotes from public, anon;
revoke all on public.quotes from authenticated;
grant select, insert, update on public.quotes to authenticated;
grant all on public.quotes to service_role;

-- A line is added, changed and taken out while the quote is a draft, so a draft
-- can lose a line the owner typed by mistake.
revoke all on public.quote_lines from public, anon;
revoke all on public.quote_lines from authenticated;
grant select, insert, update, delete on public.quote_lines to authenticated;
grant all on public.quote_lines to service_role;
