-- Owner-visible activity log for each business:
-- * one tenant-scoped table, readable only by that business's Owner;
-- * rows are written by server actions and webhooks with the service role;
-- * the daily cleanup cron keeps 180 days.

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_name text not null check (char_length(actor_name) between 1 and 200),
  action text not null check (char_length(action) between 1 and 80),
  target_type text not null check (char_length(target_type) between 1 and 40),
  target_label text not null default '' check (char_length(target_label) <= 240),
  created_at timestamptz not null default now()
);

create index if not exists activity_log_tenant_created_idx
  on public.activity_log (tenant_id, created_at desc, id desc);

create index if not exists activity_log_created_idx
  on public.activity_log (created_at);

alter table public.activity_log enable row level security;

drop policy if exists activity_log_owner_select on public.activity_log;
create policy activity_log_owner_select on public.activity_log
  for select
  using (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin');

revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;
grant all on public.activity_log to service_role;

notify pgrst, 'reload schema';
