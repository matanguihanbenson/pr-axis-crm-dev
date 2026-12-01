-- Per-module feature control, mirroring tenant_modules in 20261127000000_initial_schema.sql.
-- Tenant feature rows are lazily created: a missing row means the registry default.
-- Platform rows are service-role only: a missing row means the platform switch is on
-- and the default follows the registry.

create table if not exists public.tenant_module_features (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  module_id text not null,
  feature_id text not null,
  enabled boolean not null,
  enabled_at timestamptz,
  enabled_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, module_id, feature_id)
);

create index if not exists tenant_module_features_tenant_idx
  on public.tenant_module_features (tenant_id);

drop trigger if exists tenant_module_features_set_updated_at on public.tenant_module_features;
create trigger tenant_module_features_set_updated_at
before update on public.tenant_module_features
for each row execute function public.set_updated_at();

alter table public.tenant_module_features enable row level security;

drop policy if exists tenant_module_features_client_select on public.tenant_module_features;
create policy tenant_module_features_client_select on public.tenant_module_features
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists tenant_module_features_admin_all on public.tenant_module_features;
create policy tenant_module_features_admin_all on public.tenant_module_features
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.tenant_module_features to authenticated;
grant select, insert, update, delete on public.tenant_module_features to service_role;

create table if not exists public.platform_modules (
  module_id text primary key,
  platform_enabled boolean not null default true,
  default_enabled boolean,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

drop trigger if exists platform_modules_set_updated_at on public.platform_modules;
create trigger platform_modules_set_updated_at
before update on public.platform_modules
for each row execute function public.set_updated_at();

alter table public.platform_modules enable row level security;

create table if not exists public.platform_module_features (
  module_id text not null,
  feature_id text not null,
  platform_enabled boolean not null default true,
  default_enabled boolean,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (module_id, feature_id)
);

drop trigger if exists platform_module_features_set_updated_at on public.platform_module_features;
create trigger platform_module_features_set_updated_at
before update on public.platform_module_features
for each row execute function public.set_updated_at();

alter table public.platform_module_features enable row level security;

-- No authenticated policy: these are platform-wide settings read and written by
-- the service role, exactly like tenant_credentials.
grant select, insert, update, delete on public.platform_modules to service_role;
grant select, insert, update, delete on public.platform_module_features to service_role;

-- New tenants read the platform default when the admin has set one. The app's
-- Add client action writes the form selection after this trigger, so an
-- explicit choice still wins. The feature rows are written by the app because
-- the feature list lives in the TypeScript registry.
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
  select
    new.id,
    defaults.module_id,
    defaults.always_on or coalesce(platform.default_enabled, defaults.default_enabled)
  from (values
    ('core_crm', true, true),
    ('missed_call', true, false),
    ('instant_reply', true, false),
    ('nurture', true, false),
    ('appointment', true, false),
    ('no_show', true, false),
    ('stale_lead', true, false),
    ('review_request', true, false),
    ('reporting', true, false),
    ('booking_page', true, false),
    ('payment_link', false, false),
    ('extra_workflow_pack', false, false),
    ('extra_channel', false, false),
    ('extra_pipeline', false, false)
  ) as defaults (module_id, default_enabled, always_on)
  left join public.platform_modules as platform on platform.module_id = defaults.module_id
  on conflict (tenant_id, module_id) do nothing;

  return new;
end;
$$;
