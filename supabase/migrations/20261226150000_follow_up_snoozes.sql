-- Per-user snooze state for the Follow-ups page. A row is hidden from the
-- person who snoozed it until its day passes; nobody else is affected.
create table if not exists public.follow_up_snoozes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('invoice', 'quote', 'deal', 'task')),
  item_id uuid not null,
  snoozed_until date not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id, kind, item_id)
);

create index if not exists follow_up_snoozes_lookup
  on public.follow_up_snoozes (tenant_id, user_id, snoozed_until);

alter table public.follow_up_snoozes enable row level security;

create policy "follow_up_snoozes read own"
  on public.follow_up_snoozes for select
  using (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

create policy "follow_up_snoozes write own"
  on public.follow_up_snoozes for insert
  with check (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

create policy "follow_up_snoozes update own"
  on public.follow_up_snoozes for update
  using (tenant_id = public.app_current_tenant_id() and user_id = auth.uid())
  with check (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

create policy "follow_up_snoozes delete own"
  on public.follow_up_snoozes for delete
  using (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());
