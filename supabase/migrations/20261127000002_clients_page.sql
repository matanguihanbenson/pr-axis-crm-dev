-- Clients page (admin). The Clients page spec is the authority for these
-- additions: it lists theme and mode on tenants, defines tenant_notes, and
-- needs the admin to edit any tenant's settings through the one write path.

alter table public.tenants
  add column theme text not null default 'charcoal'
    check (theme in ('charcoal', 'midnight', 'sand', 'forest')),
  add column mode text not null default 'dark'
    check (mode in ('light', 'dark'));

create table public.tenant_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  body text not null check (length(btrim(body)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tenant_notes_tenant_created_idx
  on public.tenant_notes (tenant_id, created_at desc);

alter table public.tenant_notes enable row level security;

-- Admin only in every direction. A client never reads a note, in any form.
create policy tenant_notes_admin_all on public.tenant_notes
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

grant select, insert, update, delete on public.tenant_notes to authenticated;
grant select, insert, update, delete on public.tenant_notes to service_role;

-- The settings write path gains theme and mode, and the admin may use it for
-- any tenant. A client_admin is still limited to their own tenant. The new
-- parameters are last and default to null so the client settings form keeps
-- calling the same function without sending them.
drop function if exists public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text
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
  p_mode text default null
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
    updated_at = now()
  where id = p_tenant_id
  returning * into updated;

  return updated;
end;
$$;

revoke all on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.update_tenant_settings(
  uuid, text, text, text, text, text, text, text, text, text, text, text
) to authenticated, service_role;

-- Credential labels only. The encrypted value is never selected by this
-- function, so no client and no admin page can read it.
create function public.tenant_credential_labels(p_tenant_id uuid)
returns table (
  provider text,
  label text,
  updated_at timestamptz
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
  select c.provider, c.label, c.updated_at
  from public.tenant_credentials c
  where c.tenant_id = p_tenant_id
  order by c.provider;
end;
$$;

revoke all on function public.tenant_credential_labels(uuid) from public, anon;
grant execute on function public.tenant_credential_labels(uuid)
  to authenticated, service_role;
