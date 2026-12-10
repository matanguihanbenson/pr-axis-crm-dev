-- Per-user read, snooze and archive state for the notification inbox. The
-- inbox rows come from live business tables, so the state lives beside them
-- instead of on the rows themselves: reading a notification never changes a
-- contact, a message or a booking.

create table if not exists public.notification_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Null for a praxis_admin row, because an admin notification belongs to no
  -- single tenant.
  tenant_id uuid references public.tenants (id) on delete cascade,
  item_id text not null,
  status text not null default 'open' check (status in ('open', 'snoozed', 'done', 'archived')),
  read_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.notification_reads enable row level security;

-- A row is personal: only its owner reads or writes it, and a tenant row must
-- also belong to the tenant the user is in. The session tenant comes from the
-- same helper every other tenant policy uses.
drop policy if exists notification_reads_own on public.notification_reads;

create policy notification_reads_own on public.notification_reads
  for all to authenticated
  using (
    user_id = auth.uid()
    and (tenant_id is null or tenant_id = public.app_current_tenant_id())
  )
  with check (
    user_id = auth.uid()
    and (tenant_id is null or tenant_id = public.app_current_tenant_id())
  );

grant select, insert, update, delete on public.notification_reads to authenticated;
grant select, insert, update, delete on public.notification_reads to service_role;
