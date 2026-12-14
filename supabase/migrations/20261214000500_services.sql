-- A service is one thing the business sells: its name, what it costs, how long
-- it takes and whether it is still offered. The price is stored in whole cents,
-- so no money number is ever a floating point guess. Nothing here is shared with
-- another business, and no admin reads it.
--
-- The older tenants.services jsonb list stays as it is: onboarding writes names
-- there before a tenant has this table, and the admin screen still shows it. This
-- table is the priced catalog the client app reads.

create table public.services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  price_cents integer not null default 0 check (price_cents between 0 and 100000000),
  length_minutes integer not null default 60 check (length_minutes between 1 and 1440),
  description text check (length(description) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One name per business. The app compares names without regard to case or
-- spaces around them, so the index does too, and a race cannot slip a second
-- "Bike tune-up" in.
create unique index services_tenant_name_idx
  on public.services (tenant_id, lower(btrim(name)));

create trigger services_set_updated_at
before update on public.services
for each row execute function public.set_updated_at();

-- A booking names the service it was for. Without this column the app knows a
-- service only as a word on the appointment, and no count or money per service
-- can be true. Nullable, because every booking taken before this table has no
-- service to point at.
alter table public.appointments
  add column if not exists service_id uuid references public.services (id) on delete set null;

create index if not exists appointments_tenant_service_idx
  on public.appointments (tenant_id, service_id)
  where service_id is not null;

alter table public.services enable row level security;

-- One policy, one business. There is no admin policy on purpose: a praxis_admin
-- belongs to no tenant, so app_current_tenant_id() is null and this admits none
-- of a client's services to staff.
create policy services_tenant_all on public.services
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

-- A service is set aside, never deleted, so its past bookings keep a name. That
-- is why there is no delete grant.
revoke all on public.services from public, anon;
revoke all on public.services from authenticated;
grant select, insert, update on public.services to authenticated;
grant all on public.services to service_role;
