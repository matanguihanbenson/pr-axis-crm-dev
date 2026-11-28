-- pr-axis CRM platform, initial schema.
-- Every table in public has RLS enabled, no exceptions (AGENTS.md, spec 4.2).
-- Client access is always tenant-scoped. The admin reads metadata only.
-- Apply with: supabase db push (dev project first).

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- tenants
-- ---------------------------------------------------------------------------

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  business_name text not null,
  contact_name text,
  contact_email text,
  contact_phone text,
  notify_email text,
  notify_phone text,
  booking_link text,
  review_link text,
  logo_url text,
  brand_color text not null default '#60a5fa'
    check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  timezone text not null default 'Asia/Manila',
  status text not null default 'active'
    check (status in ('active', 'paused', 'offboarded')),
  plan text not null default 'crm_system'
    check (plan in ('crm_system', 'full_automate')),
  provider text not null default 'plivo'
    check (provider in ('plivo', 'twilio')),
  provider_account_id text,
  a2p_status text not null default 'pending'
    check (a2p_status in ('pending', 'approved', 'rejected', 'not_required')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index tenants_status_idx on public.tenants (status) where deleted_at is null;

create trigger tenants_set_updated_at
before update on public.tenants
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  tenant_id uuid references public.tenants (id) on delete set null,
  email text not null,
  full_name text,
  role text not null default 'client_admin'
    check (role in ('client_admin', 'client_user', 'praxis_admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_tenant_idx on public.profiles (tenant_id);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Security definer so a policy can read profiles without re-entering the
-- profiles policies. These must be created after profiles: a language sql
-- body is resolved when the function is created, not when it is called.
create or replace function public.app_current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select tenant_id from public.profiles where id = auth.uid();
$$;

create or replace function public.app_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_praxis_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'praxis_admin'
  );
$$;

-- A new auth user always gets a profile. The admin assigns the tenant and role
-- during provisioning, so a fresh profile belongs to no tenant and no client
-- screen opens until it does.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'client_admin'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- tenant_modules
-- ---------------------------------------------------------------------------

create table public.tenant_modules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  module_id text not null,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  enabled_at timestamptz,
  enabled_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, module_id)
);

create index tenant_modules_tenant_idx on public.tenant_modules (tenant_id);

create trigger tenant_modules_set_updated_at
before update on public.tenant_modules
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tenant_credentials, service role only, never a client read
-- ---------------------------------------------------------------------------

create table public.tenant_credentials (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  provider text not null
    check (provider in ('plivo', 'twilio', 'resend', 'stripe', 'google')),
  label text not null,
  encrypted_value text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tenant_credentials_tenant_idx on public.tenant_credentials (tenant_id);

create trigger tenant_credentials_set_updated_at
before update on public.tenant_credentials
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- pipeline_stages
-- ---------------------------------------------------------------------------

create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  position integer not null default 0,
  is_won boolean not null default false,
  is_lost boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create index pipeline_stages_tenant_idx on public.pipeline_stages (tenant_id, position);

create trigger pipeline_stages_set_updated_at
before update on public.pipeline_stages
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- contacts
-- ---------------------------------------------------------------------------

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  phone text,
  email text,
  source text not null default 'manual'
    check (source in ('form', 'webchat', 'missed_call', 'email', 'manual', 'import')),
  stage text not null default 'New',
  tags text[] not null default '{}',
  custom_fields jsonb not null default '{}'::jsonb,
  last_activity_at timestamptz,
  replied boolean not null default false,
  booked boolean not null default false,
  no_show boolean not null default false,
  job_done boolean not null default false,
  review_left boolean not null default false,
  review_link_sent_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index contacts_tenant_stage_idx on public.contacts (tenant_id, stage);
create index contacts_tenant_activity_idx on public.contacts (tenant_id, last_activity_at);
create index contacts_tenant_phone_idx on public.contacts (tenant_id, phone);

create trigger contacts_set_updated_at
before update on public.contacts
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  channel text not null check (channel in ('sms', 'email')),
  direction text not null check (direction in ('outbound', 'inbound')),
  body text not null,
  subject text,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'delivered', 'failed', 'bounced')),
  provider_message_id text,
  provider_error text,
  workflow text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index messages_tenant_created_idx on public.messages (tenant_id, created_at desc);
create index messages_tenant_contact_idx on public.messages (tenant_id, contact_id);

-- ---------------------------------------------------------------------------
-- appointments
-- ---------------------------------------------------------------------------

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked'
    check (status in ('booked', 'confirmed', 'completed', 'no_show', 'cancelled')),
  calendar_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index appointments_tenant_start_idx on public.appointments (tenant_id, starts_at);

create trigger appointments_set_updated_at
before update on public.appointments
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- workflow_runs
-- ---------------------------------------------------------------------------

create table public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  workflow text not null,
  event text not null,
  channel text check (channel in ('sms', 'email')),
  status text not null check (status in ('ok', 'skipped', 'failed')),
  detail jsonb not null default '{}'::jsonb,
  n8n_execution_id text,
  created_at timestamptz not null default now()
);

create index workflow_runs_tenant_created_idx on public.workflow_runs (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- health_events, heartbeats, audit_log, admin read only
-- ---------------------------------------------------------------------------

create table public.health_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade,
  code text not null,
  module text,
  workflow text,
  severity text not null default 'error'
    check (severity in ('info', 'warning', 'error', 'critical')),
  message text not null,
  detail jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  occurrences integer not null default 1,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index health_events_open_idx on public.health_events (tenant_id, last_seen_at desc)
  where resolved_at is null;

create table public.heartbeats (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  date date not null,
  leads_processed integer not null default 0,
  messages_sent integer not null default 0,
  messages_failed integer not null default 0,
  workflows_run integer not null default 0,
  errors integer not null default 0,
  received_at timestamptz not null default now(),
  unique (tenant_id, date)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete set null,
  actor_id uuid not null,
  actor_role text not null,
  action text not null,
  target_type text,
  target_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_tenant_idx on public.audit_log (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- forms, form_submissions
-- ---------------------------------------------------------------------------

create table public.forms (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  fields jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index forms_tenant_idx on public.forms (tenant_id) where is_active;

create trigger forms_set_updated_at
before update on public.forms
for each row execute function public.set_updated_at();

create table public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index form_submissions_tenant_idx on public.form_submissions (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Provisioning defaults. Keep in step with lib/modules.ts.
-- ---------------------------------------------------------------------------

create or replace function public.seed_tenant_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pipeline_stages (tenant_id, name, position, is_won, is_lost)
  values
    (new.id, 'New', 0, false, false),
    (new.id, 'Contacted', 1, false, false),
    (new.id, 'Booked', 2, false, false),
    (new.id, 'Won', 3, true, false),
    (new.id, 'Lost', 4, false, true);

  insert into public.tenant_modules (tenant_id, module_id, enabled)
  select new.id, module_id, true
  from unnest(array[
    'core_crm',
    'missed_call',
    'instant_reply',
    'nurture',
    'appointment',
    'no_show',
    'stale_lead',
    'review_request',
    'reporting',
    'booking_page'
  ]) as module_id
  on conflict (tenant_id, module_id) do nothing;

  insert into public.tenant_modules (tenant_id, module_id, enabled)
  select new.id, module_id, false
  from unnest(array[
    'payment_link',
    'extra_workflow_pack',
    'extra_channel',
    'extra_pipeline'
  ]) as module_id
  on conflict (tenant_id, module_id) do nothing;

  return new;
end;
$$;

create trigger tenants_seed_defaults
after insert on public.tenants
for each row execute function public.seed_tenant_defaults();

-- ---------------------------------------------------------------------------
-- Tenant settings write path. Column-level protection: authenticated users
-- cannot update tenants directly, only through this function which limits the
-- writable columns and checks the caller's role.
-- ---------------------------------------------------------------------------

create or replace function public.update_tenant_settings(
  p_tenant_id uuid,
  p_business_name text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_notify_email text,
  p_notify_phone text,
  p_booking_link text,
  p_review_link text,
  p_brand_color text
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

  if public.app_current_tenant_id() is distinct from p_tenant_id
     or public.app_current_role() <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_brand_color is not null and p_brand_color !~ '^#[0-9a-fA-F]{6}$' then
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
    brand_color = coalesce(p_brand_color, brand_color)
  where id = p_tenant_id
  returning * into updated;

  return updated;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin health: aggregate metadata only, never contact or message content.
-- ---------------------------------------------------------------------------

create or replace function public.tenant_health()
returns table (
  tenant_id uuid,
  business_name text,
  status text,
  plan text,
  provider text,
  a2p_status text,
  last_heartbeat timestamptz,
  messages_sent_24h bigint,
  messages_failed_24h bigint,
  open_errors bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_praxis_admin() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return query
  select
    t.id,
    t.business_name,
    t.status::text,
    t.plan::text,
    t.provider::text,
    t.a2p_status::text,
    (select max(h.received_at) from public.heartbeats h where h.tenant_id = t.id),
    (select count(*) from public.messages m
      where m.tenant_id = t.id
        and m.direction = 'outbound'
        and m.created_at > now() - interval '24 hours'),
    (select count(*) from public.messages m
      where m.tenant_id = t.id
        and m.status in ('failed', 'bounced')
        and m.created_at > now() - interval '24 hours'),
    (select count(*) from public.health_events e
      where e.tenant_id = t.id and e.resolved_at is null)
  from public.tenants t
  where t.deleted_at is null
  order by t.business_name;
end;
$$;

revoke all on function public.tenant_health() from public, anon;
grant execute on function public.tenant_health() to authenticated;

-- ---------------------------------------------------------------------------
-- Public booking surface. The customer never reads a tenant row: this view
-- exposes only the fields a booking page may show.
-- ---------------------------------------------------------------------------

create or replace view public.public_tenants
with (security_invoker = off)
as
select id, slug, business_name, logo_url, brand_color, timezone, booking_link
from public.tenants
where status = 'active' and deleted_at is null;

grant select on public.public_tenants to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security.
-- ---------------------------------------------------------------------------

alter table public.tenants enable row level security;
alter table public.profiles enable row level security;
alter table public.tenant_modules enable row level security;
alter table public.tenant_credentials enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.contacts enable row level security;
alter table public.messages enable row level security;
alter table public.appointments enable row level security;
alter table public.workflow_runs enable row level security;
alter table public.health_events enable row level security;
alter table public.heartbeats enable row level security;
alter table public.audit_log enable row level security;
alter table public.forms enable row level security;
alter table public.form_submissions enable row level security;

-- tenants: a client sees only their own row. Writes go through
-- update_tenant_settings. The admin sees tenant rows for provisioning.
create policy tenants_client_select on public.tenants
  for select to authenticated
  using (id = public.app_current_tenant_id());

create policy tenants_admin_all on public.tenants
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- profiles: own row only, plus the admin for provisioning.
create policy profiles_self_select on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_self_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.app_current_role());

create policy profiles_admin_all on public.profiles
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- tenant_modules: clients read their own. Only the admin changes enablement.
create policy tenant_modules_client_select on public.tenant_modules
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy tenant_modules_admin_all on public.tenant_modules
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- tenant_credentials: no policy at all. Only the service role reads or writes.
-- A client query returns zero rows, by design.

-- pipeline_stages: tenant-scoped read, owner-only writes.
create policy pipeline_stages_client_select on public.pipeline_stages
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy pipeline_stages_client_write on public.pipeline_stages
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin')
  with check (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin');

create policy pipeline_stages_admin_all on public.pipeline_stages
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- contacts: tenant-scoped, full lifecycle for both client roles.
create policy contacts_client_all on public.contacts
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

-- The admin health view must never read contacts. No admin policy here.

-- messages: clients read their own and send (insert). Updates come from the
-- service role write-back. No admin policy, monitoring reads counts only.
create policy messages_client_select on public.messages
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy messages_client_insert on public.messages
  for insert to authenticated
  with check (tenant_id = public.app_current_tenant_id());

-- appointments: tenant-scoped, clients create and update status.
create policy appointments_client_all on public.appointments
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

-- workflow_runs: clients read their own history. Writes are service role only.
create policy workflow_runs_client_select on public.workflow_runs
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

-- health metadata: admin only.
create policy health_events_admin_select on public.health_events
  for select to authenticated
  using (public.is_praxis_admin());

create policy health_events_admin_update on public.health_events
  for update to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

create policy heartbeats_admin_select on public.heartbeats
  for select to authenticated
  using (public.is_praxis_admin());

-- audit_log: admin reads, admin inserts. No update, no delete.
create policy audit_log_admin_select on public.audit_log
  for select to authenticated
  using (public.is_praxis_admin());

create policy audit_log_admin_insert on public.audit_log
  for insert to authenticated
  with check (public.is_praxis_admin());

-- forms and submissions: tenant-scoped. Public submissions arrive through a
-- server route with the service role, never an anon insert policy.
create policy forms_client_all on public.forms
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy form_submissions_client_select on public.form_submissions
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

-- ---------------------------------------------------------------------------
-- Least privilege baseline: nothing in public is readable by anon except the
-- public booking view above.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;

revoke update, insert, delete on public.tenants from authenticated;
