-- A review request now carries a private token, and the review that comes back
-- carries the stars, the name and the words. Every review column is nullable, so
-- an old request row stays valid and a stars-only review is a real row.
--
-- The request itself is still the day written to contacts.review_link_sent_at,
-- and "the review came back" is still contacts.review_left. This table holds the
-- words and the stars, plus the one token that lets a customer answer.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  -- The private key in the link we mail. Null only for a review recorded by
  -- hand, with no request behind it.
  token text check (token is null or char_length(token) between 32 and 64),
  source text check (source is null or source in ('ours', 'google')),
  rating smallint check (rating is null or rating between 1 and 5),
  reviewer_name text check (reviewer_name is null or length(btrim(reviewer_name)) between 1 and 120),
  body text check (body is null or length(body) <= 2000),
  arrived_at timestamptz,
  -- Set in the same update that saves the review, so a second send finds it and
  -- writes nothing. This is the single-use guard.
  token_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index reviews_token_idx on public.reviews (token) where token is not null;
create index reviews_tenant_arrived_idx on public.reviews (tenant_id, arrived_at desc);
create index reviews_tenant_contact_idx on public.reviews (tenant_id, contact_id);

create trigger reviews_set_updated_at
before update on public.reviews
for each row execute function public.set_updated_at();

-- The business chooses where a customer leaves the review: our page, or its own
-- Google page. It is a plain word with a default, so every existing business
-- keeps the page it already has.
alter table public.tenants
  add column if not exists review_mode text not null default 'ours';

alter table public.tenants drop constraint if exists tenants_review_mode_check;
alter table public.tenants add constraint tenants_review_mode_check
  check (review_mode in ('ours', 'google'));

alter table public.reviews enable row level security;

-- One policy, one business, and no admin policy: a praxis_admin owns no tenant,
-- so app_current_tenant_id() is null and none of a client's reviews reach staff.
create policy reviews_tenant_all on public.reviews
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

-- A review is never deleted from the client app, so there is no delete grant.
revoke all on public.reviews from public, anon;
revoke all on public.reviews from authenticated;
grant select, insert, update on public.reviews to authenticated;
grant all on public.reviews to service_role;

-- The client can read its tenants row but not write it, so the choice goes
-- through one function that names the row, checks the session's own business
-- and the role, and validates the link again on the server.
create or replace function public.set_review_settings(
  p_tenant_id uuid,
  p_mode text,
  p_link text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
begin
  if auth.uid() is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if public.app_current_tenant_id() is distinct from p_tenant_id
     or public.app_current_role() <> 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if p_mode not in ('ours', 'google') then
    raise exception 'CRM_VALIDATION_FAILED: choose where a review is left' using errcode = '22023';
  end if;

  if p_mode = 'google' and (v_link is null or v_link !~* '^https://[^[:space:]]+\.[^[:space:]]+$') then
    raise exception 'CRM_VALIDATION_FAILED: the Google link needs https and a real domain'
      using errcode = '22023';
  end if;

  update public.tenants
     set review_mode = p_mode,
         review_link = case when p_mode = 'google' then v_link else null end
   where id = p_tenant_id;
end
$$;

revoke all on function public.set_review_settings(uuid, text, text) from public, anon;
grant execute on function public.set_review_settings(uuid, text, text) to authenticated;
