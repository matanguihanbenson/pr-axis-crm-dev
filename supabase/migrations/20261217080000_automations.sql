-- Tenant automations and their idempotent run log. An automation is a short,
-- ordered list of steps that the app runs when one of its three triggers fires.
-- The run log claims one row per source record and step, so a retry cannot send
-- the same email or add the same note twice.

create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  active boolean not null default true,
  trigger_type text not null
    check (trigger_type in ('new_lead', 'booking_created', 'deal_won')),
  delay_minutes integer not null default 0
    check (delay_minutes between 0 and 43200),
  steps jsonb not null
    check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists automations_tenant_name_idx
  on public.automations (tenant_id, lower(name));

create index if not exists automations_tenant_trigger_idx
  on public.automations (tenant_id, trigger_type, active);

drop trigger if exists automations_set_updated_at on public.automations;
create trigger automations_set_updated_at
before update on public.automations
for each row execute function public.set_updated_at();

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  automation_id uuid not null references public.automations (id) on delete cascade,
  trigger_type text not null
    check (trigger_type in ('new_lead', 'booking_created', 'deal_won')),
  source_record_id uuid not null,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  step_index integer not null check (step_index >= 0),
  action jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'ok', 'skipped', 'failed')),
  due_at timestamptz not null default now(),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (automation_id, source_record_id, step_index)
);

create index if not exists automation_runs_due_idx
  on public.automation_runs (status, due_at);

create index if not exists automation_runs_tenant_idx
  on public.automation_runs (tenant_id, created_at desc);

drop trigger if exists automation_runs_set_updated_at on public.automation_runs;
create trigger automation_runs_set_updated_at
before update on public.automation_runs
for each row execute function public.set_updated_at();

alter table public.automations enable row level security;

drop policy if exists automations_tenant_read on public.automations;
create policy automations_tenant_read on public.automations
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists automations_tenant_write on public.automations;
create policy automations_tenant_write on public.automations
  for all to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  )
  with check (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  );

drop policy if exists automations_admin_all on public.automations;
create policy automations_admin_all on public.automations
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

alter table public.automation_runs enable row level security;

drop policy if exists automation_runs_tenant_read on public.automation_runs;
create policy automation_runs_tenant_read on public.automation_runs
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists automation_runs_admin_all on public.automation_runs;
create policy automation_runs_admin_all on public.automation_runs
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.automations from public, anon;
grant select, insert, update, delete on table public.automations to authenticated;
grant select, insert, update, delete on table public.automations to service_role;

revoke all on table public.automation_runs from public, anon;
grant select on table public.automation_runs to authenticated;
grant select, insert, update, delete on table public.automation_runs to service_role;

-- Add the Automations module to new tenants and to existing tenants.
create or replace function public.seed_tenant_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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
    ('automations', true, false),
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

insert into public.tenant_modules (tenant_id, module_id, enabled)
select id, 'automations', true from public.tenants
on conflict (tenant_id, module_id) do nothing;

notify pgrst, 'reload schema';
