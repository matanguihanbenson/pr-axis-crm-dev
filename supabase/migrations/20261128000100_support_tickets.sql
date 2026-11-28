-- Support ticketing, phase 0 (pr-axis-crm-support-ticketing-spec.md §6 and §10).
-- Run after 20261128000000_admin_actions.sql.

create sequence public.support_ticket_number_seq start with 1000;

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number integer not null unique
    default nextval('public.support_ticket_number_seq'),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid not null references public.profiles (id),
  title text not null check (length(btrim(title)) > 0),
  description text not null check (length(btrim(description)) > 0),
  category text not null
    check (category in ('Billing', 'Technical', 'Account', 'Automation', 'Data', 'Integration', 'Onboarding', 'General')),
  priority text not null default 'Normal'
    check (priority in ('Low', 'Normal', 'High', 'Urgent')),
  status text not null default 'Open'
    check (status in ('Open', 'In progress', 'Waiting on client', 'Resolved', 'Closed')),
  assigned_to uuid references public.profiles (id),
  resolved_at timestamptz,
  closed_at timestamptz,
  closed_reason text,
  rating integer check (rating between 1 and 5),
  rating_comment text check (char_length(rating_comment) <= 500),
  rated_at timestamptz,
  rated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter sequence public.support_ticket_number_seq
  owned by public.support_tickets.ticket_number;

create index support_tickets_tenant_created_idx
  on public.support_tickets (tenant_id, created_at desc);
create index support_tickets_status_created_idx
  on public.support_tickets (status, created_at desc);
create index support_tickets_assigned_idx
  on public.support_tickets (assigned_to) where assigned_to is not null;

create trigger support_tickets_set_updated_at
before update on public.support_tickets
for each row execute function public.set_updated_at();

alter table public.support_tickets enable row level security;

create policy support_tickets_admin_all on public.support_tickets
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

create policy support_tickets_tenant_read on public.support_tickets
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy support_tickets_tenant_insert on public.support_tickets
  for insert to authenticated
  with check (
    tenant_id = public.app_current_tenant_id()
    and created_by = auth.uid()
  );

-- A client owns four moves: reopen, mark resolved, close, rate. In progress
-- and Waiting on client belong to the admin, so the check keeps a client from
-- parking a ticket in a state that means "support is handling it".
create policy support_tickets_tenant_update on public.support_tickets
  for update to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (
    tenant_id = public.app_current_tenant_id()
    and status in ('Open', 'Resolved', 'Closed')
  );

grant select, insert, update on public.support_tickets to authenticated;
grant select, insert, update, delete on public.support_tickets to service_role;
grant usage on sequence public.support_ticket_number_seq to authenticated, service_role;

create table public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references public.profiles (id),
  author_role text not null check (author_role in ('client', 'admin', 'system')),
  body text not null check (length(btrim(body)) > 0),
  attachments jsonb not null default '[]'::jsonb,
  is_internal boolean not null default false,
  created_at timestamptz not null default now(),
  -- A system entry is the history (a status change, an assignment, the
  -- automatic close) and has no person behind it; every other entry does.
  check ((author_role = 'system') = (author_id is null))
);

create index support_ticket_messages_ticket_created_idx
  on public.support_ticket_messages (ticket_id, created_at);

alter table public.support_ticket_messages enable row level security;

create policy support_ticket_messages_admin_all on public.support_ticket_messages
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- The internal note is the whole reason these are separate policies: a client
-- reads and writes only the messages on their own ticket that are not marked
-- internal, whatever the app asks for.
create policy support_ticket_messages_tenant_read on public.support_ticket_messages
  for select to authenticated
  using (
    not is_internal
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.tenant_id = public.app_current_tenant_id()
    )
  );

create policy support_ticket_messages_tenant_insert on public.support_ticket_messages
  for insert to authenticated
  with check (
    not is_internal
    and author_role = 'client'
    and author_id = auth.uid()
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.tenant_id = public.app_current_tenant_id()
    )
  );

grant select, insert on public.support_ticket_messages to authenticated;
grant select, insert, update, delete on public.support_ticket_messages to service_role;

-- Attachments are stored under {tenant_id}/{ticket_id}/{file name}, which is
-- what the policies read: the first folder is the tenant, so no policy can
-- reach a tenant it does not belong to.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ticket-attachments',
  'ticket-attachments',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/csv', 'text/plain']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy ticket_attachments_admin_all on storage.objects
  for all to authenticated
  using (bucket_id = 'ticket-attachments' and public.is_praxis_admin())
  with check (bucket_id = 'ticket-attachments' and public.is_praxis_admin());

create policy ticket_attachments_tenant_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ticket-attachments'
    and (storage.foldername(name))[1] = public.app_current_tenant_id()::text
  );

create policy ticket_attachments_tenant_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ticket-attachments'
    and (storage.foldername(name))[1] = public.app_current_tenant_id()::text
  );
