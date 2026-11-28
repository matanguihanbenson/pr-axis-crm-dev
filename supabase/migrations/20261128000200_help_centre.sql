-- Help centre, phase 0 (pr-axis-crm-help-centre-spec.md §6 and §9).
-- Run after 20261128000100_support_tickets.sql: the last statement alters it.

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  title text not null check (length(btrim(title)) > 0),
  category text not null
    check (category in ('Billing', 'Technical', 'Account', 'Automation', 'Data', 'Integration', 'Onboarding', 'General')),
  excerpt text not null check (length(btrim(excerpt)) > 0),
  body text not null,
  -- "order" is reserved in SQL, so the column is quoted every time it is
  -- written by hand; PostgREST reaches it as order without the quotes.
  "order" integer not null default 1,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  deleted_at timestamptz
);

create index guides_category_order_idx
  on public.guides (category, "order") where deleted_at is null;

create trigger guides_set_updated_at
before update on public.guides
for each row execute function public.set_updated_at();

alter table public.guides enable row level security;

create policy guides_admin_all on public.guides
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- A client reads published guides only: never a draft, never a deleted one,
-- and never anything the editor has not published yet.
create policy guides_published_read on public.guides
  for select to authenticated
  using (status = 'published' and deleted_at is null);

grant select, insert, update, delete on public.guides to authenticated;
grant select, insert, update, delete on public.guides to service_role;

-- Votes and views key on the slug rather than a foreign key, so they survive
-- a guide being deleted and restored.
create table public.guide_votes (
  id uuid primary key default gen_random_uuid(),
  guide_slug text not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  helpful boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (guide_slug, user_id)
);

create index guide_votes_slug_idx on public.guide_votes (guide_slug);

create trigger guide_votes_set_updated_at
before update on public.guide_votes
for each row execute function public.set_updated_at();

alter table public.guide_votes enable row level security;

create policy guide_votes_admin_read on public.guide_votes
  for select to authenticated
  using (public.is_praxis_admin());

create policy guide_votes_own_all on public.guide_votes
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id() and user_id = auth.uid())
  with check (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

grant select, insert, update on public.guide_votes to authenticated;
grant select, insert, update, delete on public.guide_votes to service_role;

create table public.guide_views (
  id uuid primary key default gen_random_uuid(),
  guide_slug text not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('help_centre', 'ticket_form', 'direct')),
  session_id text,
  viewed_at timestamptz not null default now()
);

create index guide_views_slug_viewed_idx on public.guide_views (guide_slug, viewed_at desc);
create index guide_views_session_idx on public.guide_views (session_id) where session_id is not null;

alter table public.guide_views enable row level security;

create policy guide_views_admin_read on public.guide_views
  for select to authenticated
  using (public.is_praxis_admin());

-- Write once: a view is recorded, never corrected. No update or delete policy.
create policy guide_views_own_insert on public.guide_views
  for insert to authenticated
  with check (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

grant select, insert on public.guide_views to authenticated;
grant select, insert, delete on public.guide_views to service_role;

-- The New ticket form's session id, so a guide view from the form can be
-- matched to the ticket submitted from the same session.
alter table public.support_tickets add column ticket_form_session text;
