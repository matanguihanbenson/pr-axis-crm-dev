-- Platform-wide settings (n8n webhook settings spec section 6). One row per
-- key; n8n_base_url is the first key. No rows are seeded: an empty table means
-- "not set", never a guessed address. Re-run safe.

create table if not exists public.system_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.system_settings enable row level security;

drop policy if exists system_settings_admin_all on public.system_settings;
create policy system_settings_admin_all on public.system_settings
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.system_settings to authenticated;
grant select, insert, update, delete on public.system_settings to service_role;

drop trigger if exists system_settings_set_updated_at on public.system_settings;
create trigger system_settings_set_updated_at
before update on public.system_settings
for each row execute function public.set_updated_at();
