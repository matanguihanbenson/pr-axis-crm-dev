-- Expenses: what the business paid out, so a job can show what it earned. Money
-- is stored in whole cents with a three letter currency, the same shape an
-- invoice uses. One row belongs to one business, and the receipt is a key in the
-- same object store the other record files use.

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  spent_on date not null,
  paid_to text not null check (length(btrim(paid_to)) between 1 and 160),
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  category text not null check (
    category in (
      'software', 'hosting', 'ads', 'subcontractor', 'stock', 'hardware',
      'office', 'travel', 'other'
    )
  ),
  project_id uuid references public.projects (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  note text check (note is null or length(note) <= 1000),
  receipt_key text,
  receipt_name text check (receipt_name is null or length(receipt_name) <= 255),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_tenant_spent_idx on public.expenses (tenant_id, spent_on desc, id desc);

create trigger expenses_set_updated_at
before update on public.expenses
for each row execute function public.set_updated_at();

alter table public.expenses enable row level security;

drop policy if exists expenses_tenant_select on public.expenses;
create policy expenses_tenant_select on public.expenses
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.expenses from public, anon, authenticated;
grant select on public.expenses to authenticated;
grant all on public.expenses to service_role;

notify pgrst, 'reload schema';
