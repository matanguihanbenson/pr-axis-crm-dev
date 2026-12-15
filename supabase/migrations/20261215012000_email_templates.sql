-- Email templates, one row per saved template and business. The app validates
-- the block JSON; the database keeps the tenant boundary and the allowed kinds.

create table if not exists public.email_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('general', 'new_leads')),
  subject text not null
    check (char_length(btrim(subject)) between 1 and 200 and subject !~ '[\r\n]'),
  blocks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) between 1 and 20),
  accent_color text not null default '#60a5fa'
    check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  font text not null default 'sans' check (font in ('sans', 'serif', 'mono')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists email_templates_tenant_name_idx
  on public.email_templates (tenant_id, lower(name));

create index if not exists email_templates_tenant_updated_idx
  on public.email_templates (tenant_id, updated_at desc);

alter table public.email_templates enable row level security;

drop policy if exists email_templates_tenant_read on public.email_templates;
create policy email_templates_tenant_read on public.email_templates
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists email_templates_tenant_write on public.email_templates;
create policy email_templates_tenant_write on public.email_templates
  for all to authenticated
  using (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  )
  with check (
    tenant_id = public.app_current_tenant_id()
    and public.app_current_role() = 'client_admin'
  );

drop policy if exists email_templates_admin_all on public.email_templates;
create policy email_templates_admin_all on public.email_templates
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

revoke all on table public.email_templates from public, anon;
grant select, insert, update, delete on table public.email_templates to authenticated;
grant select, insert, update, delete on table public.email_templates to service_role;

notify pgrst, 'reload schema';
