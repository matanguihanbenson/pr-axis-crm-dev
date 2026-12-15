-- Find clients on the Leads page: the Found source, the platform-wide place
-- claim, the saved search answer and the daily search count.
--
-- The public map is OpenStreetMap through Overpass. No key, no paid service.
-- This migration is safe to run twice.

-- Step 1. Every business gets the Found source. A tenant created later gets it
-- from the same trigger that seeds the other eight sources.
insert into public.lead_sources (tenant_id, key, label, position)
select t.id, 'found', 'Found', 8
from public.tenants t
on conflict (tenant_id, key) do nothing;

create or replace function public.seed_tenant_lead_sources()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.lead_sources (tenant_id, key, label, position)
  values
    (new.id, 'form', 'Website form', 0),
    (new.id, 'booking', 'Booking page', 1),
    (new.id, 'social', 'Social message', 2),
    (new.id, 'phone', 'Phone call', 3),
    (new.id, 'text', 'Text message', 4),
    (new.id, 'email', 'Email', 5),
    (new.id, 'manual', 'Added by hand', 6),
    (new.id, 'import', 'Imported', 7),
    (new.id, 'found', 'Found', 8)
  on conflict (tenant_id, key) do nothing;
  return new;
end
$$;

-- Step 2. A public place is taken for the whole platform. The row names the
-- business and the lead only for the server; no client can read this table.
create table if not exists public.lead_found_places (
  place_key text primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  taken_at timestamptz not null default now(),
  released_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint lead_found_places_key_check
    check (place_key ~ '^(node|way|relation)/[0-9]+$')
);

create index if not exists lead_found_places_tenant_idx
  on public.lead_found_places (tenant_id);
create index if not exists lead_found_places_contact_idx
  on public.lead_found_places (contact_id)
  where contact_id is not null;

drop trigger if exists lead_found_places_set_updated_at on public.lead_found_places;
create trigger lead_found_places_set_updated_at
before update on public.lead_found_places
for each row execute function public.set_updated_at();

alter table public.lead_found_places enable row level security;
revoke all on public.lead_found_places from public, anon, authenticated;
grant all on public.lead_found_places to service_role;

-- Step 3. One saved answer per business and search. The rows are the scored
-- places, so a repeat search reads them without calling the map service.
create table if not exists public.lead_found_search_cache (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  cache_key text not null check (length(cache_key) between 1 and 400),
  rows jsonb not null default '[]'::jsonb check (jsonb_typeof(rows) = 'array'),
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, cache_key)
);

drop trigger if exists lead_found_search_cache_set_updated_at on public.lead_found_search_cache;
create trigger lead_found_search_cache_set_updated_at
before update on public.lead_found_search_cache
for each row execute function public.set_updated_at();

alter table public.lead_found_search_cache enable row level security;

drop policy if exists lead_found_search_cache_client on public.lead_found_search_cache;
create policy lead_found_search_cache_client on public.lead_found_search_cache
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

revoke all on public.lead_found_search_cache from anon;
grant select, insert, update, delete on public.lead_found_search_cache to authenticated;
grant select, insert, update, delete on public.lead_found_search_cache to service_role;

-- Step 4. The daily count is written only by the function below, so two
-- searches at the same moment cannot both take the last place under the cap.
create table if not exists public.lead_found_search_usage (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  used_on date not null,
  used integer not null default 0 check (used between 0 and 20),
  primary key (tenant_id, used_on)
);

alter table public.lead_found_search_usage enable row level security;
revoke all on public.lead_found_search_usage from public, anon, authenticated;
grant all on public.lead_found_search_usage to service_role;

-- Step 5. A dropped lead releases its place, but the place stays hidden for 30
-- days. A restore inside those 30 days takes it back.
create or replace function public.lead_found_places_sync_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    update public.lead_found_places
    set released_at = coalesce(released_at, now()), updated_at = now()
    where contact_id = old.id and released_at is null;
    return old;
  end if;

  if new.deleted_at is not null or new.lifecycle = 'lost' then
    update public.lead_found_places
    set released_at = coalesce(released_at, now()), updated_at = now()
    where contact_id = new.id and released_at is null;
  elsif old.deleted_at is not null or old.lifecycle = 'lost' then
    update public.lead_found_places
    set released_at = null, updated_at = now()
    where contact_id = new.id
      and released_at is not null
      and released_at > now() - interval '30 days';
  end if;
  return new;
end
$$;

drop trigger if exists contacts_found_place_release_update on public.contacts;
create trigger contacts_found_place_release_update
after update of deleted_at, lifecycle on public.contacts
for each row execute function public.lead_found_places_sync_contact();

drop trigger if exists contacts_found_place_release_delete on public.contacts;
create trigger contacts_found_place_release_delete
before delete on public.contacts
for each row execute function public.lead_found_places_sync_contact();

-- Step 6. The only read a business gets from the claim table: the keys that are
-- still taken. It never returns a business or a lead.
create or replace function public.lead_found_taken_keys(
  p_tenant uuid,
  p_keys text[]
)
returns setof text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return query
  select lp.place_key
  from public.lead_found_places lp
  where lp.place_key = any(coalesce(p_keys, '{}'::text[]))
    and (
      lp.released_at is null
      or lp.released_at > now() - interval '30 days'
    );
end
$$;

-- Step 7. Take one search from today's 20, atomically. A refused search writes
-- nothing and the caller calls no map service.
create or replace function public.lead_found_use_search(
  p_tenant uuid,
  p_day date
)
returns table (allowed boolean, used integer, remaining integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_day is null then
    raise exception 'CRM_VALIDATION_FAILED: a search needs a day' using errcode = '22023';
  end if;

  insert into public.lead_found_search_usage (tenant_id, used_on, used)
  values (p_tenant, p_day, 0)
  on conflict (tenant_id, used_on) do nothing;

  select u.used into v_used
  from public.lead_found_search_usage u
  where u.tenant_id = p_tenant and u.used_on = p_day
  for update;

  if v_used >= 20 then
    return query select false, v_used, 0;
    return;
  end if;

  update public.lead_found_search_usage u
  set used = v_used + 1
  where u.tenant_id = p_tenant and u.used_on = p_day
  returning u.used into v_used;

  return query select true, v_used, 20 - v_used;
end
$$;

-- Step 8. Claim the place and create the lead in one transaction. The claim
-- lock is taken before the lead writer's person lock, so two businesses cannot
-- both take one place and a repeat save cannot make a second lead.
create or replace function public.lead_found_save_lead(
  p_tenant uuid,
  p_place_key text,
  p_name text,
  p_phone text,
  p_email text default null,
  p_notes text default null,
  p_next_action text default 'Review this lead'
)
returns table (status text, contact_id uuid, name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.lead_found_places%rowtype;
  v_lead record;
begin
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_place_key is null or p_place_key !~ '^(node|way|relation)/[0-9]+$' then
    raise exception 'CRM_VALIDATION_FAILED: that place is not a map place' using errcode = '22023';
  end if;
  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'CRM_VALIDATION_FAILED: a found lead needs a name' using errcode = '22023';
  end if;
  if btrim(coalesce(p_phone, '')) = '' then
    raise exception 'CRM_VALIDATION_FAILED: a found lead needs a phone number' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('found-place:' || p_place_key)::bigint);

  select * into v_existing
  from public.lead_found_places lp
  where lp.place_key = p_place_key
  for update;

  if v_existing.place_key is not null
     and (
       v_existing.released_at is null
       or v_existing.released_at > now() - interval '30 days'
     ) then
    return query select 'taken'::text, null::uuid, null::text;
    return;
  end if;

  select * into v_lead
  from public.create_lead(
    p_tenant,
    p_name,
    p_phone,
    p_email,
    'found',
    p_notes,
    '{}'::text[],
    p_next_action,
    null::date
  );

  if not v_lead.created then
    return query select 'duplicate'::text, v_lead.match_id, v_lead.match_name;
    return;
  end if;

  if v_existing.place_key is null then
    insert into public.lead_found_places (place_key, tenant_id, contact_id, taken_at, released_at)
    values (p_place_key, p_tenant, v_lead.contact_id, now(), null);
  else
    update public.lead_found_places
    set tenant_id = p_tenant,
        contact_id = v_lead.contact_id,
        taken_at = now(),
        released_at = null,
        updated_at = now()
    where place_key = p_place_key;
  end if;

  return query select 'created'::text, v_lead.contact_id, btrim(p_name);
end
$$;

revoke all on function public.lead_found_taken_keys(uuid, text[]) from public, anon;
grant execute on function public.lead_found_taken_keys(uuid, text[]) to authenticated, service_role;

revoke all on function public.lead_found_use_search(uuid, date) from public, anon;
grant execute on function public.lead_found_use_search(uuid, date) to authenticated, service_role;

revoke all on function public.lead_found_save_lead(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.lead_found_save_lead(uuid, text, text, text, text, text, text) to authenticated, service_role;
