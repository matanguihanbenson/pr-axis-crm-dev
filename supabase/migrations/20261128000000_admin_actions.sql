-- Admin actions, phase 0 (pr-axis-crm-admin-actions-spec.md §5 and §9).
-- Run after 20261127000006_timezone_optional.sql, before the Admin actions
-- card or the deleted records view is used.

-- The one switch that stops every automation for a tenant: the server checks
-- it before it posts to n8n, and the tenant detail shows a banner while it is
-- true.
alter table public.tenants
  add column workflows_paused boolean not null default false;

-- A record deleted one at a time (a contact, a note, an appointment, a form,
-- a form submission) keeps its row and sets deleted_at, so the admin can
-- restore it. contacts already carried deleted_at from the first migration;
-- the other five did not.
alter table public.messages add column deleted_at timestamptz;
alter table public.appointments add column deleted_at timestamptz;
alter table public.forms add column deleted_at timestamptz;
alter table public.form_submissions add column deleted_at timestamptz;
alter table public.tenant_notes add column deleted_at timestamptz;

-- The invite itself carries the role, so accepting it does not need the
-- inviter present or a second lookup.
create table public.tenant_invites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  email text not null check (length(btrim(email)) > 0),
  role text not null check (role in ('client_admin', 'client_user')),
  invited_by uuid not null references auth.users (id),
  token_hash text not null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index tenant_invites_tenant_created_idx
  on public.tenant_invites (tenant_id, created_at desc);

-- One live invite per email per tenant, so re-inviting leaves one working
-- link instead of several.
create unique index tenant_invites_one_live_idx
  on public.tenant_invites (tenant_id, lower(email))
  where accepted_at is null;

alter table public.tenant_invites enable row level security;

create policy tenant_invites_admin_all on public.tenant_invites
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- The tenant's own owner sees who has been invited to their team. Select
-- only: an invite is written by the admin or by the server, never edited from
-- the client app.
create policy tenant_invites_owner_read on public.tenant_invites
  for select to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  );

grant select, insert, update, delete on public.tenant_invites to authenticated;
grant select, insert, update, delete on public.tenant_invites to service_role;

-- The Billing group reads this table. It carries three things the sidebar
-- refactor spec §7 did not have, added by riv on 28 Nov 2026 because the admin
-- actions need them: number (the invoice copy dialog and the mark-as-paid
-- toast name the invoice), payment_method and note (mark as paid records how
-- it was paid and an optional note). §7 is updated to match, so the two specs
-- agree. Admin only: a tenant never reads its own invoice rows.
create sequence public.invoice_number_seq start with 1001;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  number text not null unique default ('INV-' || nextval('public.invoice_number_seq')::text),
  amount numeric not null,
  currency text not null default 'USD',
  status text not null check (status in ('paid', 'unpaid', 'overdue')),
  due_date timestamptz not null,
  paid_at timestamptz,
  payment_method text check (payment_method in ('Bank transfer', 'Cash', 'Other')),
  note text,
  created_at timestamptz not null default now()
);

alter sequence public.invoice_number_seq owned by public.invoices.number;

create index invoices_tenant_created_idx on public.invoices (tenant_id, created_at desc);

alter table public.invoices enable row level security;

create policy invoices_admin_all on public.invoices
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert, update, delete on public.invoices to service_role;
grant usage on sequence public.invoice_number_seq to authenticated, service_role;

-- Supabase Auth keeps its sessions in auth.sessions, which no client role can
-- reach. These functions are the only door, service role only, and each takes
-- an explicit id so nothing is listed or revoked implicitly.
-- auth.sessions stores no device name and no location; the caller parses the
-- browser and OS from the user agent, which is all there is.
-- auth.sessions.ip is inet, hence the text cast, and updated_at is not the
-- refresh time, so last active reads refreshed_at with created_at as the floor.
-- A session whose not_after has passed is expired and is not listed.
create or replace function public.list_user_sessions(p_user_id uuid)
returns table (
  id uuid,
  user_agent text,
  ip text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.user_agent,
    s.ip::text,
    s.created_at,
    coalesce(s.refreshed_at, s.updated_at, s.created_at) as updated_at
  from auth.sessions s
  where s.user_id = p_user_id
    and (s.not_after is null or s.not_after > now())
  order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc;
$$;

revoke all on function public.list_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.list_user_sessions(uuid) to service_role;

create or replace function public.revoke_user_session(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from auth.sessions where id = p_session_id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.revoke_user_session(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_session(uuid) to service_role;

-- Global sign out. auth-js only offers admin.signOut(jwt, scope), which needs
-- that user's access token, so the same rows are revoked here instead: every
-- session row for the user goes, which is every refresh token. Access tokens
-- already issued stay valid until they expire, which is the "within an hour"
-- the confirm dialog promises.
create or replace function public.revoke_all_user_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from auth.sessions where user_id = p_user_id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.revoke_all_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_all_user_sessions(uuid) to service_role;
