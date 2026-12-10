-- Sidenav badges, client seen markers (pr-axis-crm-sidenav-badges spec §5 and §7).
-- Additive only: no existing table, row or column changes.

create table public.tenant_nav_seen (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  link text not null,
  seen_at timestamptz not null,
  updated_at timestamptz not null,
  -- The unique constraint is also the lookup index the badge loader needs, so
  -- a second index on the same two columns would be a duplicate.
  unique (tenant_id, link)
);

alter table public.tenant_nav_seen enable row level security;

-- A member reads and writes only their own tenant's rows. The session tenant
-- is resolved by the same helper every other tenant policy uses.
create policy tenant_nav_seen_tenant_all on public.tenant_nav_seen
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy tenant_nav_seen_admin_all on public.tenant_nav_seen
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.tenant_nav_seen to authenticated;
grant select, insert, update, delete on public.tenant_nav_seen to service_role;
