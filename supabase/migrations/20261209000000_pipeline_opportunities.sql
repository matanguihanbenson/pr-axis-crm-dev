-- Pipeline rework: a card becomes an opportunity linked to a contact who may
-- belong to a light company. Every existing tenant is migrated into one
-- default pipeline with its current stages, so nothing moves on screen.
-- Apply with: supabase db push (dev project first).

-- ---------------------------------------------------------------------------
-- Companies (light): a name to put on a card, no hierarchy, no lifecycle.
-- ---------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text,
  email text,
  website text,
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Two genuinely different businesses can share a name, so the app warns rather
-- than refusing. The unique index keeps a retry from creating a same-named
-- duplicate, and the app resolves it by offering the existing row.
create unique index companies_tenant_name_idx
  on public.companies (tenant_id, lower(name));
create index companies_tenant_idx on public.companies (tenant_id)
  where archived_at is null;

create trigger companies_set_updated_at
before update on public.companies
for each row execute function public.set_updated_at();

alter table public.contacts
  add column if not exists company_id uuid references public.companies (id) on delete set null;
create index if not exists contacts_company_idx on public.contacts (company_id);

-- ---------------------------------------------------------------------------
-- Pipelines. One default per tenant; names unique among the live pipelines.
-- ---------------------------------------------------------------------------

create table public.pipelines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  position integer not null default 0,
  is_default boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index pipelines_one_default_idx
  on public.pipelines (tenant_id) where is_default and archived_at is null;
create unique index pipelines_tenant_name_idx
  on public.pipelines (tenant_id, lower(name)) where archived_at is null;
create index pipelines_tenant_position_idx on public.pipelines (tenant_id, position);

create trigger pipelines_set_updated_at
before update on public.pipelines
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Stages gain their pipeline. Earlier rows are moved onto the default below.
-- ---------------------------------------------------------------------------

alter table public.pipeline_stages
  add column if not exists pipeline_id uuid references public.pipelines (id) on delete cascade;
alter table public.pipeline_stages
  add column if not exists color text;

alter table public.pipeline_stages drop constraint if exists pipeline_stages_tenant_id_name_key;

-- ---------------------------------------------------------------------------
-- Opportunities: the card itself, linked to one contact.
-- ---------------------------------------------------------------------------

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  pipeline_id uuid not null references public.pipelines (id) on delete cascade,
  stage_id uuid not null references public.pipeline_stages (id) on delete restrict,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  value_amount numeric(14, 2),
  value_currency_code text,
  value_original_amount numeric(14, 2),
  value_original_currency text,
  value_exchange_rate numeric(18, 8),
  value_rate_source text,
  value_converted_at timestamptz,
  tags text[] not null default '{}',
  expected_close_date date,
  notes text,
  position integer not null default 0,
  closed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index opportunities_pipeline_stage_idx
  on public.opportunities (pipeline_id, stage_id, position);
create index opportunities_contact_idx on public.opportunities (contact_id);
create index opportunities_tenant_archived_idx
  on public.opportunities (tenant_id, pipeline_id) where archived_at is not null;

create trigger opportunities_set_updated_at
before update on public.opportunities
for each row execute function public.set_updated_at();

-- The tenant's one display currency. No silent default: the board shows raw
-- amounts only after the tenant chooses a code.
alter table public.tenants add column if not exists currency_code text;
alter table public.tenants drop constraint if exists tenants_currency_code_check;
alter table public.tenants add constraint tenants_currency_code_check
  check (currency_code is null or currency_code ~ '^[A-Z]{3}$');

-- ---------------------------------------------------------------------------
-- Existing tenants: one default pipeline per tenant, current stages and
-- contacts unchanged in name, order and stage.
-- ---------------------------------------------------------------------------

insert into public.pipelines (tenant_id, name, position, is_default)
select t.id, 'Contacts', 0, true
from public.tenants t
where not exists (
  select 1 from public.pipelines p where p.tenant_id = t.id and p.is_default
);

update public.pipeline_stages s
set pipeline_id = p.id
from public.pipelines p
where p.tenant_id = s.tenant_id
  and p.is_default
  and s.pipeline_id is null;

-- A tenant with no stages gets today's seed so the board renders. This runs
-- after the attach above, or every tenant would look stage-less.
insert into public.pipeline_stages (tenant_id, pipeline_id, name, position, is_won, is_lost)
select p.tenant_id, p.id, seed.name, seed.position, seed.is_won, seed.is_lost
from public.pipelines p
cross join (values
  ('New', 0, false, false),
  ('Contacted', 1, false, false),
  ('Booked', 2, false, false),
  ('Won', 3, true, false),
  ('Lost', 4, false, true)
) as seed (name, position, is_won, is_lost)
where p.is_default and p.archived_at is null
  and not exists (
    select 1 from public.pipeline_stages s where s.pipeline_id = p.id
  );

alter table public.pipeline_stages alter column pipeline_id set not null;

create unique index if not exists pipeline_stages_pipeline_name_idx
  on public.pipeline_stages (pipeline_id, lower(name));
create index if not exists pipeline_stages_pipeline_position_idx
  on public.pipeline_stages (pipeline_id, position);

-- One opportunity per live contact, in the stage matching today's stage name.
-- A contact whose stage matches no column lands in the first stage and the
-- move is counted in the notice below. Soft-deleted contacts get none.
do $$
declare
  contact_row record;
  pipeline uuid;
  stage uuid;
  next_position integer;
  unmatched integer := 0;
begin
  for contact_row in
    select c.id, c.tenant_id, c.name, c.stage
    from public.contacts c
    where c.deleted_at is null
    order by c.tenant_id, c.last_activity_at desc nulls last, c.created_at desc
  loop
    select p.id into pipeline
    from public.pipelines p
    where p.tenant_id = contact_row.tenant_id and p.is_default
    limit 1;

    continue when pipeline is null;
    continue when exists (
      select 1 from public.opportunities o
      where o.contact_id = contact_row.id and o.pipeline_id = pipeline
    );

    select s.id into stage
    from public.pipeline_stages s
    where s.pipeline_id = pipeline and s.name = contact_row.stage
    limit 1;

    if stage is null then
      select s.id into stage
      from public.pipeline_stages s
      where s.pipeline_id = pipeline
      order by s.position
      limit 1;
      unmatched := unmatched + 1;
    end if;

    if stage is null then
      continue;
    end if;

    select coalesce(max(o.position), -1) + 1 into next_position
    from public.opportunities o
    where o.pipeline_id = pipeline and o.stage_id = stage;

    insert into public.opportunities (
      tenant_id, pipeline_id, stage_id, contact_id, title, position
    ) values (
      contact_row.tenant_id, pipeline, stage, contact_row.id, contact_row.name, next_position
    );
  end loop;

  if unmatched > 0 then
    raise notice 'Pipeline migration: % contact(s) had a stage name matching no column and landed in the first stage.', unmatched;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- The contacts.stage mirror. Kept only while the readers from the old model
-- still exist; the follow-up spec migrates them and drops the column.
-- ---------------------------------------------------------------------------

create or replace function public.sync_contact_stage(p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  default_pipeline uuid;
  stage_name text;
begin
  select p.id into default_pipeline
  from public.pipelines p
  join public.contacts c on c.tenant_id = p.tenant_id
  where c.id = p_contact_id and p.is_default and p.archived_at is null
  limit 1;

  if default_pipeline is null then
    return;
  end if;

  select st.name into stage_name
  from public.opportunities o
  join public.pipeline_stages st on st.id = o.stage_id
  where o.contact_id = p_contact_id
    and o.pipeline_id = default_pipeline
    and o.archived_at is null
  order by o.updated_at desc
  limit 1;

  if stage_name is not null then
    update public.contacts set stage = stage_name where id = p_contact_id;
  end if;
end;
$$;

create or replace function public.opportunities_sync_contact_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.sync_contact_stage(old.contact_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.sync_contact_stage(new.contact_id);
  end if;
  return null;
end;
$$;

create trigger opportunities_sync_contact_stage
after insert or update of stage_id, archived_at, pipeline_id, contact_id or delete
on public.opportunities
for each row execute function public.opportunities_sync_contact_stage();

create or replace function public.stage_rename_sync_contact_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_default_pipeline boolean;
begin
  if new.name = old.name then
    return null;
  end if;

  select p.is_default into is_default_pipeline
  from public.pipelines p
  where p.id = new.pipeline_id;

  if coalesce(is_default_pipeline, false) then
    update public.contacts c
    set stage = new.name
    where c.id in (
      select o.contact_id from public.opportunities o where o.stage_id = new.id
    );
  end if;

  return null;
end;
$$;

create trigger pipeline_stages_rename_sync_contact_stage
after update of name on public.pipeline_stages
for each row execute function public.stage_rename_sync_contact_stage();

-- ---------------------------------------------------------------------------
-- Write rules the client cannot skip: closed_at from the stage, one pipeline
-- naming rule, the pipeline limit and the default pipeline's protection.
-- ---------------------------------------------------------------------------

create or replace function public.opportunities_set_closed_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  outcome boolean;
begin
  select st.is_won or st.is_lost into outcome
  from public.pipeline_stages st
  where st.id = new.stage_id;

  if coalesce(outcome, false) then
    new.closed_at := coalesce(new.closed_at, now());
  else
    new.closed_at := null;
  end if;

  return new;
end;
$$;

create trigger opportunities_set_closed_at
before insert or update of stage_id on public.opportunities
for each row execute function public.opportunities_set_closed_at();

create or replace function public.opportunities_validate_refs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  stage_pipeline uuid;
  stage_tenant uuid;
  contact_tenant uuid;
begin
  select st.pipeline_id, st.tenant_id into stage_pipeline, stage_tenant
  from public.pipeline_stages st
  where st.id = new.stage_id;

  if stage_tenant is null or stage_tenant is distinct from new.tenant_id then
    raise exception 'CRM_VALIDATION_FAILED: the stage does not belong to this tenant'
      using errcode = '22023';
  end if;

  if stage_pipeline is distinct from new.pipeline_id then
    raise exception 'CRM_VALIDATION_FAILED: the stage does not belong to this pipeline'
      using errcode = '22023';
  end if;

  select c.tenant_id into contact_tenant from public.contacts c where c.id = new.contact_id;
  if contact_tenant is null or contact_tenant is distinct from new.tenant_id then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not belong to this tenant'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger opportunities_validate_refs
before insert or update of pipeline_id, stage_id, contact_id on public.opportunities
for each row execute function public.opportunities_validate_refs();

create or replace function public.pipelines_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  live integer;
  addon boolean;
begin
  if new.archived_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.archived_at is null then
    return new;
  end if;

  select count(*) into live
  from public.pipelines p
  where p.tenant_id = new.tenant_id
    and p.archived_at is null
    and p.id <> new.id;

  select coalesce(tm.enabled, false) into addon
  from public.tenant_modules tm
  where tm.tenant_id = new.tenant_id and tm.module_id = 'extra_pipeline';

  if not coalesce(addon, false) and live >= 1 then
    raise exception 'CRM_PIPELINE_LIMIT: one pipeline is included; the extra pipeline add-on unlocks five more'
      using errcode = '23514';
  end if;

  if coalesce(addon, false) and live >= 6 then
    raise exception 'CRM_PIPELINE_LIMIT: six non-archived pipelines is the maximum'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger pipelines_enforce_limit
before insert or update of archived_at on public.pipelines
for each row execute function public.pipelines_enforce_limit();

create or replace function public.pipelines_protect_default()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    -- A tenant delete cascades here after the tenant row is gone. Only a direct
    -- delete of the tenant's last default is refused.
    if old.is_default and exists (select 1 from public.tenants t where t.id = old.tenant_id) then
      raise exception 'CRM_VALIDATION_FAILED: the default pipeline cannot be deleted'
        using errcode = '23514';
    end if;
    return old;
  end if;

  if old.is_default and new.archived_at is not null then
    raise exception 'CRM_VALIDATION_FAILED: the default pipeline cannot be archived'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger pipelines_protect_default
before update or delete on public.pipelines
for each row execute function public.pipelines_protect_default();

-- ---------------------------------------------------------------------------
-- Structural writes that need more than one row: stage deletion with its cards,
-- pipeline deletion, making a default, and the tenant currency.
-- ---------------------------------------------------------------------------

create or replace function public.delete_pipeline_stage(
  p_stage_id uuid,
  p_destination_stage_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  stage_row record;
  remaining integer;
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select st.id, st.pipeline_id, st.tenant_id into stage_row
  from public.pipeline_stages st
  where st.id = p_stage_id;

  if stage_row.tenant_id is null or stage_row.tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select count(*) into remaining
  from public.pipeline_stages st
  where st.pipeline_id = stage_row.pipeline_id;

  if remaining <= 1 then
    raise exception 'CRM_VALIDATION_FAILED: a pipeline keeps at least one stage'
      using errcode = '23514';
  end if;

  if exists (select 1 from public.opportunities o where o.stage_id = p_stage_id) then
    if p_destination_stage_id is null then
      raise exception 'CRM_VALIDATION_FAILED: choose a stage for the cards in this one'
        using errcode = '23514';
    end if;

    if not exists (
      select 1 from public.pipeline_stages st
      where st.id = p_destination_stage_id
        and st.pipeline_id = stage_row.pipeline_id
        and st.id <> p_stage_id
    ) then
      raise exception 'CRM_VALIDATION_FAILED: the destination stage is not in this pipeline'
        using errcode = '23514';
    end if;

    update public.opportunities
    set stage_id = p_destination_stage_id
    where stage_id = p_stage_id;
  end if;

  delete from public.pipeline_stages where id = p_stage_id;
end;
$$;

create or replace function public.delete_pipeline(p_pipeline_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pipeline_row record;
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.id, p.tenant_id, p.archived_at, p.is_default into pipeline_row
  from public.pipelines p
  where p.id = p_pipeline_id;

  if pipeline_row.tenant_id is null or pipeline_row.tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if pipeline_row.is_default or pipeline_row.archived_at is null then
    raise exception 'CRM_VALIDATION_FAILED: archive a pipeline before deleting it'
      using errcode = '23514';
  end if;

  delete from public.pipelines where id = p_pipeline_id;
end;
$$;

create or replace function public.make_pipeline_default(p_pipeline_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pipeline_row record;
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.id, p.tenant_id, p.archived_at, p.is_default into pipeline_row
  from public.pipelines p
  where p.id = p_pipeline_id;

  if pipeline_row.tenant_id is null or pipeline_row.tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if pipeline_row.archived_at is not null then
    raise exception 'CRM_VALIDATION_FAILED: an archived pipeline cannot be the default'
      using errcode = '23514';
  end if;

  if pipeline_row.is_default then
    return;
  end if;

  update public.pipelines set is_default = false
  where tenant_id = pipeline_row.tenant_id and is_default;

  update public.pipelines set is_default = true where id = p_pipeline_id;

  update public.contacts c
  set stage = coalesce(
    (
      select st.name
      from public.opportunities o
      join public.pipeline_stages st on st.id = o.stage_id
      where o.contact_id = c.id
        and o.pipeline_id = p_pipeline_id
        and o.archived_at is null
      order by o.updated_at desc
      limit 1
    ),
    c.stage
  )
  where c.tenant_id = pipeline_row.tenant_id;
end;
$$;

create or replace function public.set_tenant_currency(p_code text)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.tenants;
  normalized text := upper(trim(p_code));
begin
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if normalized !~ '^[A-Z]{3}$' then
    raise exception 'CRM_VALIDATION_FAILED: a currency is three letters, such as USD'
      using errcode = '22023';
  end if;

  update public.tenants
  set currency_code = normalized
  where id = public.app_current_tenant_id()
  returning * into updated;

  return updated;
end;
$$;

-- ---------------------------------------------------------------------------
-- Provisioning. New tenants land exactly where migrated tenants land: one
-- default pipeline with today's five stages, and no opportunities.
-- ---------------------------------------------------------------------------

-- The default pipeline is created by seed_tenant_pipeline, a trigger of its own,
-- so this function stays the module writer it has always been. A stage row this
-- function inserts without a pipeline is filled by the stage trigger.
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

-- ---------------------------------------------------------------------------
-- Row Level Security and grants. Structure follows the Owner today; the roles
-- and permissions spec will replace this check with pipeline.manage.
-- ---------------------------------------------------------------------------

alter table public.companies enable row level security;
alter table public.pipelines enable row level security;
alter table public.opportunities enable row level security;

create policy companies_client_all on public.companies
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy pipelines_client_select on public.pipelines
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

create policy pipelines_client_write on public.pipelines
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin')
  with check (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin');

create policy opportunities_client_all on public.opportunities
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

grant select, insert, update, delete on public.companies to authenticated;
grant select, insert, update, delete on public.pipelines to authenticated;
grant select, insert, update, delete on public.opportunities to authenticated;
grant select, insert, update, delete on public.companies to service_role;
grant select, insert, update, delete on public.pipelines to service_role;
grant select, insert, update, delete on public.opportunities to service_role;

revoke all on function public.sync_contact_stage(uuid) from public, anon;
revoke all on function public.delete_pipeline_stage(uuid, uuid) from public, anon;
revoke all on function public.delete_pipeline(uuid) from public, anon;
revoke all on function public.make_pipeline_default(uuid) from public, anon;
revoke all on function public.set_tenant_currency(text) from public, anon;

grant execute on function public.delete_pipeline_stage(uuid, uuid) to authenticated;
grant execute on function public.delete_pipeline(uuid) to authenticated;
grant execute on function public.make_pipeline_default(uuid) to authenticated;
grant execute on function public.set_tenant_currency(text) to authenticated;

-- Card statistics in one read: the message count and the next real appointment
-- per contact. Test bookings are excluded from the appointment date.
create or replace function public.contact_card_stats(p_contact_ids uuid[])
returns table (contact_id uuid, message_count bigint, next_appointment timestamptz)
language sql
stable
as $$
  select
    c.id,
    (select count(*) from public.messages m where m.contact_id = c.id),
    (
      select min(a.starts_at)
      from public.appointments a
      where a.contact_id = c.id
        and a.is_test = false
        and a.status in ('booked', 'confirmed')
        and a.starts_at >= now()
    )
  from public.contacts c
  where c.id = any(p_contact_ids);
$$;

grant execute on function public.contact_card_stats(uuid[]) to authenticated;
