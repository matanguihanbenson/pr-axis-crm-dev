-- Onboarding. Adds the two tenant statuses the flow needs, the review token,
-- the answers that land on the client details page, the invite and progress
-- tables, and the admin notification preferences.
--
-- Spec: pr-axis-crm-clients-onboarding-spec.md section 7. Three storages the
-- spec describes but does not name are marked SPEC-GAP: business hours and
-- services (the details page and the services card need somewhere to live),
-- the invite's send and rate-limit bookkeeping, and the last step a client
-- reached. They are additive columns, nothing else reads them.

alter table public.tenants
  drop constraint if exists tenants_status_check;

alter table public.tenants
  add constraint tenants_status_check
    check (status in ('onboarding', 'ready_for_review', 'active', 'paused', 'offboarded'));

-- A tenant now starts in onboarding, so a row can never go live by being
-- inserted with no status. Approve flips it to active.
alter table public.tenants alter column status set default 'onboarding';

alter table public.tenants
  add column if not exists review_token text not null
    default encode(gen_random_bytes(24), 'hex'),
  add column if not exists business_address text,
  add column if not exists business_phone text,
  add column if not exists message_name text,
  add column if not exists business_hours jsonb,
  add column if not exists services jsonb not null default '[]'::jsonb;

create index if not exists tenants_slug_idx on public.tenants (slug);
create index if not exists tenants_review_token_idx on public.tenants (review_token);

-- ---------------------------------------------------------------------------
-- onboarding_invites. The code is stored twice on purpose: a hash for
-- verification, and AES-256-GCM ciphertext so the admin can re-view it.
-- ---------------------------------------------------------------------------

create table if not exists public.onboarding_invites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code_hash text not null,
  code_encrypted text not null,
  expires_at timestamptz not null,
  sent_at timestamptz,
  used_at timestamptz,
  invalidated_at timestamptz,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists onboarding_invites_tenant_idx
  on public.onboarding_invites (tenant_id, created_at desc);

-- One live invite per tenant. Regenerating invalidates the old one first.
create unique index if not exists onboarding_invites_active_idx
  on public.onboarding_invites (tenant_id)
  where used_at is null and invalidated_at is null;

alter table public.onboarding_invites enable row level security;

create policy onboarding_invites_admin_all on public.onboarding_invites
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update on public.onboarding_invites to authenticated;
grant select, insert, update on public.onboarding_invites to service_role;

-- ---------------------------------------------------------------------------
-- onboarding_progress. The client writes through the public endpoints, which
-- verify the code and use the service role, so there is no client policy.
-- ---------------------------------------------------------------------------

create table if not exists public.onboarding_progress (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  step text not null check (step in ('business', 'branding', 'contact', 'services')),
  data jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (tenant_id, step)
);

create index if not exists onboarding_progress_tenant_idx
  on public.onboarding_progress (tenant_id);

create trigger onboarding_progress_set_updated_at
before update on public.onboarding_progress
for each row execute function public.set_updated_at();

alter table public.onboarding_progress enable row level security;

create policy onboarding_progress_admin_all on public.onboarding_progress
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.onboarding_progress to authenticated;
grant select, insert, update, delete on public.onboarding_progress to service_role;

-- ---------------------------------------------------------------------------
-- Admin notification preferences and the phone SMS and WhatsApp use.
-- Each admin reads and writes only their own profile row (profiles_self_update).
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists phone text,
  add column if not exists notification_preferences jsonb not null
    default '{"client_submitted": ["email"], "workflow_failed": ["email"], "tenant_health_down": ["email"]}'::jsonb;

-- The settings write path gains the onboarding answers. It stays the one
-- function both the admin and the tenant owner use, so the new parameters are
-- last and default to null.
drop function if exists public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text
);

create function public.update_tenant_settings(
  p_tenant_id uuid,
  p_business_name text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_notify_email text,
  p_notify_phone text,
  p_booking_link text,
  p_review_link text,
  p_brand_color text,
  p_theme text default null,
  p_mode text default null,
  p_business_address text default null,
  p_business_phone text default null,
  p_business_hours jsonb default null,
  p_message_name text default null,
  p_timezone text default null
)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.tenants;
begin
  if auth.uid() is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not public.is_praxis_admin()
     and (
       public.app_current_tenant_id() is distinct from p_tenant_id
       or public.app_current_role() <> 'client_admin'
     ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_brand_color is not null and p_brand_color !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_theme is not null and p_theme not in ('charcoal', 'midnight', 'sand', 'forest') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  if p_mode is not null and p_mode not in ('light', 'dark') then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  update public.tenants set
    business_name = coalesce(nullif(trim(p_business_name), ''), business_name),
    contact_name = nullif(trim(p_contact_name), ''),
    contact_email = nullif(trim(p_contact_email), ''),
    contact_phone = nullif(trim(p_contact_phone), ''),
    notify_email = nullif(trim(p_notify_email), ''),
    notify_phone = nullif(trim(p_notify_phone), ''),
    booking_link = nullif(trim(p_booking_link), ''),
    review_link = nullif(trim(p_review_link), ''),
    brand_color = coalesce(p_brand_color, brand_color),
    theme = coalesce(p_theme, theme),
    mode = coalesce(p_mode, mode),
    business_address = nullif(trim(p_business_address), ''),
    business_phone = nullif(trim(p_business_phone), ''),
    business_hours = coalesce(p_business_hours, business_hours),
    message_name = nullif(trim(p_message_name), ''),
    timezone = coalesce(nullif(trim(p_timezone), ''), timezone),
    updated_at = now()
  where id = p_tenant_id
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return updated;
end;
$$;

revoke all on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text
) from public, anon;
grant execute on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text
) to authenticated, service_role;

-- A new tenant starts in onboarding, so the public booking view only shows a
-- tenant after the admin approves it. It already filters on status = 'active',
-- which now means approved.
