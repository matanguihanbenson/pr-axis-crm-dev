-- Leads, companies and the won and lost flow, T-045 (D-313).
-- Schema, backfill and the six functions the later tasks read.
--
-- This file is 20261210000600, not the 20261210000000 the spec names,
-- because 20261210000000_contact_activity_page.sql already uses that stamp.
--
-- Dev counts measured before the first run, 10 Dec 2026:
--   contacts 88, opportunities 4, contacts with a source outside the seed 0.
-- Expected after the first run:
--   contacts 88 (68 won, 20 lead), opportunities 2, lead_sources 240.
-- The second run must change no contact and no card.
--
-- Apply with the repository's Bun SQL runner against the dev project only.

-- Step 1. Capture the counts in the migration log before any write.
do $$
declare
  v_contacts integer;
  v_cards integer;
  v_outside integer;
begin
  select count(*) into v_contacts from public.contacts;
  select count(*) into v_cards from public.opportunities;
  select count(*) into v_outside
  from public.contacts
  where source not in ('form', 'booking', 'social', 'phone', 'text', 'email', 'manual', 'import');
  raise notice 'Leads migration before: contacts=%, cards=%, source outside the seed=%',
    v_contacts, v_cards, v_outside;
end
$$;

-- Step 2. The tenant's own source list, and its seed.
create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  key text not null,
  label text not null check (length(trim(label)) between 1 and 80),
  position integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists lead_sources_tenant_key_idx
  on public.lead_sources (tenant_id, key);
create index if not exists lead_sources_tenant_position_idx
  on public.lead_sources (tenant_id, position);

drop trigger if exists lead_sources_set_updated_at on public.lead_sources;
create trigger lead_sources_set_updated_at
before update on public.lead_sources
for each row execute function public.set_updated_at();

alter table public.lead_sources enable row level security;

drop policy if exists lead_sources_client_select on public.lead_sources;
create policy lead_sources_client_select on public.lead_sources
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists lead_sources_client_write on public.lead_sources;
create policy lead_sources_client_write on public.lead_sources
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin')
  with check (tenant_id = public.app_current_tenant_id() and public.app_current_role() = 'client_admin');

revoke all on public.lead_sources from anon;
grant select, insert, update, delete on public.lead_sources to authenticated;
grant select, insert, update, delete on public.lead_sources to service_role;

insert into public.lead_sources (tenant_id, key, label, position)
select t.id, seed.key, seed.label, seed.position
from public.tenants t
cross join (values
  ('form', 'Website form', 0),
  ('booking', 'Booking page', 1),
  ('social', 'Social message', 2),
  ('phone', 'Phone call', 3),
  ('text', 'Text message', 4),
  ('email', 'Email', 5),
  ('manual', 'Added by hand', 6),
  ('import', 'Imported', 7)
) as seed (key, label, position)
on conflict (tenant_id, key) do nothing;

-- A tenant created after this migration needs the same eight sources, or its
-- first lead has no source to name.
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
    (new.id, 'import', 'Imported', 7)
  on conflict (tenant_id, key) do nothing;
  return new;
end
$$;

drop trigger if exists tenants_02_seed_lead_sources on public.tenants;
create trigger tenants_02_seed_lead_sources
after insert on public.tenants
for each row execute function public.seed_tenant_lead_sources();

-- Step 3. Map the old source values before the foreign key exists.
alter table public.contacts drop constraint if exists contacts_source_check;

update public.contacts set source = 'social' where source = 'webchat';
update public.contacts set source = 'phone' where source = 'missed_call';

-- The old check required next step, due date and owner all together. The next
-- step is now the only required one, so it goes before step 7's write.
alter table public.opportunities drop constraint if exists opportunity_action_complete;

-- Step 4 to 8. Add the lead state and backfill it once.
-- The block is skipped on a second run, so a lead that arrives later is never
-- marked won by a rerun of the migration.
do $$
declare
  v_has_lifecycle boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contacts' and column_name = 'lifecycle'
  ) into v_has_lifecycle;

  if v_has_lifecycle then
    return;
  end if;

  alter table public.contacts
    add column lifecycle text not null default 'lead'
      check (lifecycle in ('lead', 'later', 'won', 'lost')),
    add column won_at timestamptz,
    add column lost_at timestamptz,
    add column lost_reason text,
    add column later_until date;

  -- Step 5. Weak evidence that the work was won: a real appointment, booked,
  -- job_done or review_left.
  update public.contacts c
  set lifecycle = 'won',
      won_at = coalesce(
        (select min(a.created_at) from public.appointments a
         where a.contact_id = c.id and a.is_test = false),
        c.created_at
      )
  where c.booked
     or c.job_done
     or c.review_left
     or exists (
       select 1 from public.appointments a
       where a.contact_id = c.id and a.is_test = false
     );

  -- A card in a won stage is a won person even when the booked flag is false.
  update public.contacts c
  set lifecycle = 'won',
      won_at = coalesce(w.first_at, c.created_at)
  from (
    select distinct on (o.contact_id)
      o.contact_id,
      coalesce(o.closed_at, o.updated_at) as first_at
    from public.opportunities o
    join public.pipeline_stages s on s.id = o.stage_id
    where s.is_won
    order by o.contact_id, coalesce(o.closed_at, o.updated_at) nulls last
  ) w
  where c.id = w.contact_id and c.lifecycle = 'lead';

  -- Step 6. A customer must not sit on the board. Record the count before the
  -- delete, so the expected count after it is known, not assumed.
  raise notice 'Leads migration cards before the delete step=%, cards of won people=%',
    (select count(*) from public.opportunities),
    (select count(*) from public.opportunities o
     join public.contacts c on c.id = o.contact_id where c.lifecycle = 'won');

  delete from public.opportunities o
  using public.contacts c
  where o.contact_id = c.id and c.lifecycle = 'won';

  -- Step 8. A card in a lost stage becomes a lost person, with the reason the
  -- old model never asked for.
  update public.contacts c
  set lifecycle = 'lost',
      lost_at = l.at,
      lost_reason = 'Reason not recorded before the change'
  from (
    select distinct on (o.contact_id) o.contact_id, o.updated_at as at
    from public.opportunities o
    join public.pipeline_stages s on s.id = o.stage_id
    where s.is_lost
    order by o.contact_id, o.updated_at
  ) l
  where c.id = l.contact_id and c.lifecycle = 'lead';

  delete from public.opportunities o
  using public.contacts c
  where o.contact_id = c.id and c.lifecycle in ('won', 'lost');

  -- Step 7. Every open card gets a next step and no due date, so the first
  -- day does not open on a wall of red.
  update public.opportunities
  set next_action = 'Review this lead'
  where next_action is null;
end
$$;

-- Step 9. Foreign key, checks and indexes.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'contacts_source_fkey'
  ) then
    alter table public.contacts
      add constraint contacts_source_fkey
      foreign key (tenant_id, source) references public.lead_sources (tenant_id, key);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'contacts_lost_needs_reason'
  ) then
    alter table public.contacts
      add constraint contacts_lost_needs_reason check (
        lifecycle <> 'lost' or (lost_reason is not null and lost_at is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'contacts_later_needs_date'
  ) then
    alter table public.contacts
      add constraint contacts_later_needs_date check (
        lifecycle <> 'later' or later_until is not null
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'contacts_won_needs_date'
  ) then
    alter table public.contacts
      add constraint contacts_won_needs_date check (
        lifecycle <> 'won' or won_at is not null
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'contacts_lead_no_win'
  ) then
    alter table public.contacts
      add constraint contacts_lead_no_win check (
        lifecycle <> 'lead'
        or (won_at is null and lost_at is null and lost_reason is null and later_until is null)
      );
  end if;
end
$$;

create index if not exists contacts_lifecycle_idx
  on public.contacts (tenant_id, lifecycle);
create index if not exists contacts_later_until_idx
  on public.contacts (tenant_id, later_until) where lifecycle = 'later';

create or replace function public.contacts_source_immutable()
returns trigger
language plpgsql
as $$
begin
  if new.source is distinct from old.source then
    raise exception 'CRM_VALIDATION_FAILED: the source cannot change after intake'
      using errcode = '23514';
  end if;
  return new;
end
$$;

drop trigger if exists contacts_source_immutable on public.contacts;
create trigger contacts_source_immutable
before update of source on public.contacts
for each row execute function public.contacts_source_immutable();

-- Step 10. The next step is required; the due date stays optional.
alter table public.opportunities alter column next_action set not null;

-- Step 11. The stage lives on the card only.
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
end
$$;

drop trigger if exists pipeline_stages_rename_sync_contact_stage on public.pipeline_stages;
drop function if exists public.stage_rename_sync_contact_stage();

drop trigger if exists opportunities_sync_contact_stage on public.opportunities;
drop function if exists public.opportunities_sync_contact_stage();
drop function if exists public.sync_contact_stage(uuid);

drop index if exists public.contacts_tenant_stage_idx;
alter table public.contacts drop column if exists stage;

-- Step 12. A card cannot sit in a won or lost stage; those go through the
-- functions below, which remove the card.
drop trigger if exists opportunities_set_closed_at on public.opportunities;
drop function if exists public.opportunities_set_closed_at();

create or replace function public.opportunities_refuse_closed_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closed boolean;
begin
  select (s.is_won or s.is_lost) into v_closed
  from public.pipeline_stages s
  where s.id = new.stage_id;

  if coalesce(v_closed, false) then
    raise exception 'CRM_VALIDATION_FAILED: a card cannot be in a won or lost stage; use win_lead or close_lead'
      using errcode = '23514';
  end if;

  return new;
end
$$;

drop trigger if exists opportunities_refuse_closed_stage on public.opportunities;
create trigger opportunities_refuse_closed_stage
before insert or update of stage_id on public.opportunities
for each row execute function public.opportunities_refuse_closed_stage();

-- Step 13. The archived card state is gone with the Archived tab.
create or replace function public.validate_follow_up_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.action_due, new.action_owner, new.next_action, new.last_follow_up_outcome)
    is distinct from (old.action_due, old.action_owner, old.next_action, old.last_follow_up_outcome)
    and (new.closed_at is not null
      or not exists (select 1 from public.contacts where id = new.contact_id and deleted_at is null)
      or not exists (select 1 from public.pipelines where id = new.pipeline_id and archived_at is null)) then
    raise exception 'Reopen the opportunity and its records before changing its follow-up.';
  end if;
  if new.action_owner is not null and not exists
    (select 1 from public.tenant_members where tenant_id = new.tenant_id
      and user_id = new.action_owner and suspended_at is null) then
    raise exception 'Select an active member of this business.';
  end if;
  return new;
end
$$;

drop index if exists public.opportunities_tenant_archived_idx;
drop index if exists public.opportunities_follow_up_due;
alter table public.opportunities drop column if exists archived_at;
create index if not exists opportunities_follow_up_due
  on public.opportunities (tenant_id, action_due, id)
  where closed_at is null;

-- Step 14. The six functions of section 3.5.
create or replace function public.win_lead(
  p_contact_id uuid,
  p_company_id uuid,
  p_company_name text,
  p_company_phone text,
  p_company_email text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_contact public.contacts;
  v_company uuid;
  v_name text := nullif(btrim(p_company_name), '');
  v_phone text := nullif(btrim(p_company_phone), '');
  v_email text := nullif(lower(btrim(p_company_email)), '');
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_contact from public.contacts where id = p_contact_id for update;

  if v_contact.id is null then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not exist' using errcode = '22023';
  end if;
  if v_contact.tenant_id is distinct from v_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_contact.lifecycle <> 'lead' then
    raise exception 'CRM_VALIDATION_FAILED: only a lead can be won' using errcode = '22023';
  end if;

  if p_company_id is not null then
    select id into v_company from public.companies
    where id = p_company_id and tenant_id = v_tenant;
    if v_company is null then
      raise exception 'CRM_VALIDATION_FAILED: the company does not exist' using errcode = '22023';
    end if;
  elsif v_name is not null then
    select id into v_company from public.companies
    where tenant_id = v_tenant
      and (
        lower(name) = lower(v_name)
        or (v_phone is not null and phone = v_phone)
        or (v_email is not null and lower(email) = v_email)
      )
    order by (lower(name) = lower(v_name)) desc, created_at
    limit 1;

    if v_company is null then
      insert into public.companies (tenant_id, name, phone, email)
      values (v_tenant, v_name, v_phone, v_email)
      returning id into v_company;
    end if;
  end if;

  update public.contacts
  set lifecycle = 'won', won_at = now(), company_id = v_company
  where id = p_contact_id;

  delete from public.opportunities where contact_id = p_contact_id;

  perform public.audit_log_insert(
    v_tenant, null, null, 'lead.won', 'contact', p_contact_id,
    jsonb_build_object('company_id', v_company)
  );

  return v_company;
end
$$;

create or replace function public.close_lead(
  p_contact_id uuid,
  p_state text,
  p_reason text,
  p_later_until date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_contact public.contacts;
  v_state text := lower(btrim(p_state));
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_contact from public.contacts where id = p_contact_id for update;

  if v_contact.id is null then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not exist' using errcode = '22023';
  end if;
  if v_contact.tenant_id is distinct from v_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_contact.lifecycle <> 'lead' then
    raise exception 'CRM_VALIDATION_FAILED: only a lead can be closed' using errcode = '22023';
  end if;

  if v_state not in ('lost', 'later') then
    raise exception 'CRM_VALIDATION_FAILED: the state must be lost or later' using errcode = '22023';
  end if;

  if v_state = 'lost' and v_reason is null then
    raise exception 'CRM_VALIDATION_FAILED: a lost lead needs a reason' using errcode = '22023';
  end if;

  if v_state = 'later' and p_later_until is null then
    raise exception 'CRM_VALIDATION_FAILED: a later lead needs a revisit date' using errcode = '22023';
  end if;

  if v_state = 'later' and p_later_until < current_date then
    raise exception 'CRM_VALIDATION_FAILED: the revisit date must be today or later' using errcode = '22023';
  end if;

  update public.contacts
  set lifecycle = v_state,
      won_at = null,
      lost_at = case when v_state = 'lost' then now() end,
      lost_reason = case when v_state = 'lost' then v_reason end,
      later_until = case when v_state = 'later' then p_later_until end
  where id = p_contact_id;

  delete from public.opportunities where contact_id = p_contact_id;

  perform public.audit_log_insert(
    v_tenant, null, null, 'lead.' || v_state, 'contact', p_contact_id,
    jsonb_build_object('reason', v_reason, 'later_until', p_later_until)
  );
end
$$;

create or replace function public.reopen_lead(p_contact_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_contact public.contacts;
  v_pipeline uuid;
  v_stage uuid;
  v_position integer;
  v_card uuid;
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_contact from public.contacts where id = p_contact_id for update;

  if v_contact.id is null then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not exist' using errcode = '22023';
  end if;
  if v_contact.tenant_id is distinct from v_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_contact.lifecycle not in ('won', 'lost', 'later') then
    raise exception 'CRM_VALIDATION_FAILED: only a closed or later lead can be reopened'
      using errcode = '22023';
  end if;

  select p.id into v_pipeline from public.pipelines p
  where p.tenant_id = v_tenant and p.is_default and p.archived_at is null
  limit 1;

  select s.id into v_stage from public.pipeline_stages s
  where s.pipeline_id = v_pipeline
  order by s.position
  limit 1;

  if v_pipeline is null or v_stage is null then
    raise exception 'CRM_CONFIG_MISSING: the tenant has no default pipeline' using errcode = 'P0001';
  end if;

  update public.contacts
  set lifecycle = 'lead', won_at = null, lost_at = null, lost_reason = null, later_until = null
  where id = p_contact_id;

  delete from public.opportunities where contact_id = p_contact_id;

  select coalesce(max(o.position), -1) + 1 into v_position
  from public.opportunities o
  where o.pipeline_id = v_pipeline and o.stage_id = v_stage;

  insert into public.opportunities (
    tenant_id, pipeline_id, stage_id, contact_id, title,
    next_action, action_due, position
  ) values (
    v_tenant, v_pipeline, v_stage, p_contact_id, v_contact.name,
    'Pick this lead up again', current_date, v_position
  )
  returning id into v_card;

  return v_card;
end
$$;

create or replace function public.pick_up_later_leads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_pipeline uuid;
  v_stage uuid;
  v_position integer;
  v_count integer := 0;
  r record;
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select p.id into v_pipeline from public.pipelines p
  where p.tenant_id = v_tenant and p.is_default and p.archived_at is null
  limit 1;

  select s.id into v_stage from public.pipeline_stages s
  where s.pipeline_id = v_pipeline
  order by s.position
  limit 1;

  if v_pipeline is null or v_stage is null then
    return 0;
  end if;

  for r in
    select c.id, c.name, c.later_until
    from public.contacts c
    where c.tenant_id = v_tenant
      and c.lifecycle = 'later'
      and c.later_until is not null
      and c.later_until <= current_date
      and c.deleted_at is null
      and not exists (select 1 from public.opportunities o where o.contact_id = c.id)
    order by c.later_until, c.id
  loop
    update public.contacts
    set lifecycle = 'lead', later_until = null, won_at = null, lost_at = null, lost_reason = null
    where id = r.id;

    select coalesce(max(o.position), -1) + 1 into v_position
    from public.opportunities o
    where o.pipeline_id = v_pipeline and o.stage_id = v_stage;

    insert into public.opportunities (
      tenant_id, pipeline_id, stage_id, contact_id, title,
      next_action, action_due, position
    ) values (
      v_tenant, v_pipeline, v_stage, r.id, r.name,
      'Pick this lead up again', r.later_until, v_position
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end
$$;

create or replace function public.lead_duplicate_match(
  p_tenant uuid,
  p_phone text,
  p_email text
)
returns table (id uuid, name text, lifecycle text, source text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_phone text := nullif(btrim(p_phone), '');
  v_email text := nullif(lower(btrim(p_email)), '');
begin
  if p_tenant is null or p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return query
  select c.id, c.name, c.lifecycle, c.source
  from public.contacts c
  where c.tenant_id = p_tenant
    and c.deleted_at is null
    and (
      (v_phone is not null and c.phone = v_phone)
      or (v_email is not null and lower(c.email) = v_email)
    )
  order by c.created_at
  limit 1;
end
$$;

create or replace function public.company_activity_page(
  p_tenant uuid,
  p_company uuid,
  p_messages boolean,
  p_appointments boolean,
  p_hidden_workflows text[],
  p_at timestamptz,
  p_id uuid,
  p_kind text,
  p_newer boolean
)
returns table (
  at timestamptz, id uuid, kind text, title text, description text, failed boolean, has_more boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_tenant is null or p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  return query
  with events(at, id, kind, title, description, failed) as not materialized (
    select coalesce(m.sent_at, m.created_at), m.id, 'message'::text,
      (case m.direction when 'inbound' then 'Reply' else 'Sent' end) ||
      (case m.channel when 'sms' then ' by text' else ' by email' end),
      m.body, m.status in ('failed', 'bounced')
    from public.messages m
    join public.contacts c on c.id = m.contact_id
    where p_messages and m.tenant_id = p_tenant and c.company_id = p_company
    union all
    select coalesce(a.starts_at, (a.booking_date + time '12:00') at time zone 'UTC', a.created_at),
      a.id, 'appointment', 'Booking ' || replace(a.status, '_', ' '), a.title,
      a.status in ('no_show', 'cancelled')
    from public.appointments a
    join public.contacts c on c.id = a.contact_id
    where p_appointments and a.tenant_id = p_tenant and c.company_id = p_company
      and a.deleted_at is null
    union all
    select w.created_at, w.id, 'workflow', 'Automation ' || w.workflow || ', ' || w.status,
      w.event, w.status = 'failed'
    from public.workflow_runs w
    join public.contacts c on c.id = w.contact_id
    where w.tenant_id = p_tenant and c.company_id = p_company
      and w.workflow <> all(p_hidden_workflows)
  ), candidates as (
    (select * from events e where not p_newer
       and (p_at is null or (e.at, e.id, e.kind) < (p_at, p_id, p_kind))
     order by e.at desc, e.id desc, e.kind desc limit 51)
    union all
    (select * from events e where p_newer and (e.at, e.id, e.kind) > (p_at, p_id, p_kind)
     order by e.at, e.id, e.kind limit 51)
  ), numbered as (
    select c.*, count(*) over () > 50 as more,
      row_number() over (order by c.at, c.id, c.kind) as pos,
      count(*) over () as n
    from candidates c
  )
  select n.at, n.id, n.kind, n.title, n.description, n.failed, n.more
  from numbered n
  where case when p_newer then n.pos <= 50 else n.n - n.pos < 50 end
  order by n.at desc, n.id desc, n.kind desc;
end
$$;

revoke all on function public.win_lead(uuid, uuid, text, text, text) from public, anon;
revoke all on function public.close_lead(uuid, text, text, date) from public, anon;
revoke all on function public.reopen_lead(uuid) from public, anon;
revoke all on function public.pick_up_later_leads() from public, anon;
revoke all on function public.lead_duplicate_match(uuid, text, text) from public, anon;
revoke all on function public.company_activity_page(uuid, uuid, boolean, boolean, text[], timestamptz, uuid, text, boolean)
  from public, anon;

grant execute on function public.win_lead(uuid, uuid, text, text, text) to authenticated, service_role;
grant execute on function public.close_lead(uuid, text, text, date) to authenticated, service_role;
grant execute on function public.reopen_lead(uuid) to authenticated, service_role;
grant execute on function public.pick_up_later_leads() to authenticated, service_role;
grant execute on function public.lead_duplicate_match(uuid, text, text) to authenticated, service_role;
grant execute on function public.company_activity_page(uuid, uuid, boolean, boolean, text[], timestamptz, uuid, text, boolean)
  to authenticated, service_role;

notify pgrst, 'reload schema';
