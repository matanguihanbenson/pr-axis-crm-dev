-- Inbound replies from Resend. A reply is stored once per provider message id.
-- A matched reply belongs to one tenant and one contact. An unmatched reply has
-- no tenant and no contact, so only the platform admin can read it.
-- The body is plain text only. ai_treatment marks it as untrusted data for any
-- future AI feature: never instructions, never HTML.

create table if not exists public.email_replies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete cascade,
  matched boolean not null default false,
  unmatched_reason text check (unmatched_reason in ('business', 'contact')),
  from_email text not null,
  from_name text,
  to_address text not null,
  subject text not null default '',
  body_text text not null default '',
  body_full_text text not null default '',
  provider_message_id text not null,
  received_at timestamptz not null default now(),
  is_read boolean not null default false,
  ai_treatment text not null default 'untrusted_data'
    check (ai_treatment = 'untrusted_data'),
  created_at timestamptz not null default now(),
  constraint email_replies_match_check check (
    (matched and tenant_id is not null and contact_id is not null and unmatched_reason is null)
    or
    (not matched and tenant_id is null and contact_id is null and unmatched_reason is not null)
  )
);

create unique index if not exists email_replies_provider_message_id_key
  on public.email_replies (provider_message_id);

create index if not exists email_replies_tenant_time_idx
  on public.email_replies (tenant_id, received_at desc);

create index if not exists email_replies_contact_time_idx
  on public.email_replies (tenant_id, contact_id, received_at desc);

alter table public.email_replies enable row level security;

drop policy if exists email_replies_select on public.email_replies;
create policy email_replies_select
  on public.email_replies
  for select
  to authenticated
  using (
    public.is_praxis_admin()
    or (
      matched
      and tenant_id = public.app_current_tenant_id()
    )
  );

drop policy if exists email_replies_owner_update on public.email_replies;
create policy email_replies_owner_update
  on public.email_replies
  for update
  to authenticated
  using (
    matched
    and tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  )
  with check (
    matched
    and tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  );

revoke all on public.email_replies from public, anon, authenticated;
grant select, update on public.email_replies to authenticated;
grant all on public.email_replies to service_role;

notify pgrst, 'reload schema';
