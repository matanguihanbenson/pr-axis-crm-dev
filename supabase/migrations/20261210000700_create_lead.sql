-- T-046, one lead writer (D-346). The duplicate check and the new person row
-- must be one transaction, or two intakes of the same person at the same moment
-- write two rows. The app writer calls this function, so every intake path
-- takes the same check, the same lock and the same first card.
--
-- Public intake has no session, so a service-role caller names the tenant and
-- an authenticated caller is held to their own tenant. Anon cannot execute.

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
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  -- A service-role caller has no session (auth.uid is null) and is the server
  -- itself. Any other caller must name their own tenant.
  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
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

create or replace function public.create_lead(
  p_tenant uuid,
  p_name text,
  p_phone text,
  p_email text,
  p_source text,
  p_notes text default null,
  p_tags text[] default '{}',
  p_next_action text default 'Review this lead',
  p_action_due date default null
)
returns table (
  created boolean,
  contact_id uuid,
  card_id uuid,
  match_id uuid,
  match_name text,
  match_lifecycle text,
  match_source text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(p_name);
  v_phone text := btrim(p_phone);
  v_email text := nullif(lower(btrim(p_email)), '');
  v_source text := btrim(p_source);
  v_next text := coalesce(nullif(btrim(p_next_action), ''), 'Review this lead');
  v_match record;
  v_pipeline uuid;
  v_stage uuid;
  v_position integer;
  v_contact uuid;
  v_card uuid;
  v_lock_a text;
  v_lock_b text;
  v_swap text;
begin
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if v_name = '' then
    raise exception 'CRM_VALIDATION_FAILED: a lead needs a name' using errcode = '22023';
  end if;
  if v_phone = '' then
    raise exception 'CRM_VALIDATION_FAILED: a lead needs a phone number' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.lead_sources s
    where s.tenant_id = p_tenant and s.key = v_source
  ) then
    raise exception 'CRM_VALIDATION_FAILED: choose a source from this business''s list'
      using errcode = '22023';
  end if;

  -- One lock per person key, taken in a fixed order so two intakes cannot
  -- deadlock. A second intake with the same phone or the same email waits here
  -- and then finds the first row, instead of writing a second one.
  v_lock_a := 'lead:' || p_tenant::text || ':email:' || coalesce(v_email, '');
  v_lock_b := 'lead:' || p_tenant::text || ':phone:' || v_phone;
  if v_lock_b < v_lock_a then
    v_swap := v_lock_a;
    v_lock_a := v_lock_b;
    v_lock_b := v_swap;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_lock_a)::bigint);
  if v_lock_b <> v_lock_a then
    perform pg_advisory_xact_lock(hashtext(v_lock_b)::bigint);
  end if;

  select * into v_match
  from public.lead_duplicate_match(p_tenant, v_phone, v_email) m;

  if v_match.id is not null then
    return query
    select false, null::uuid, null::uuid, v_match.id, v_match.name, v_match.lifecycle, v_match.source;
    return;
  end if;

  select p.id into v_pipeline
  from public.pipelines p
  where p.tenant_id = p_tenant and p.is_default and p.archived_at is null
  limit 1;

  select s.id into v_stage
  from public.pipeline_stages s
  where s.pipeline_id = v_pipeline
  order by s.position
  limit 1;

  if v_pipeline is null or v_stage is null then
    raise exception 'CRM_CONFIG_MISSING: the business has no default pipeline' using errcode = 'P0001';
  end if;

  insert into public.contacts (
    tenant_id, name, phone, email, source, notes, tags, lifecycle, last_activity_at
  ) values (
    p_tenant, v_name, v_phone, v_email, v_source, nullif(btrim(p_notes), ''), coalesce(p_tags, '{}'),
    'lead', now()
  )
  returning id into v_contact;

  select coalesce(max(o.position), -1) + 1 into v_position
  from public.opportunities o
  where o.pipeline_id = v_pipeline and o.stage_id = v_stage;

  insert into public.opportunities (
    tenant_id, pipeline_id, stage_id, contact_id, title,
    next_action, action_due, position
  ) values (
    p_tenant, v_pipeline, v_stage, v_contact, v_name,
    v_next, p_action_due, v_position
  )
  returning id into v_card;

  return query
  select true, v_contact, v_card, null::uuid, null::text, null::text, null::text;
end
$$;

revoke all on function public.create_lead(uuid, text, text, text, text, text, text[], text, date)
  from public, anon;
grant execute on function public.create_lead(uuid, text, text, text, text, text, text[], text, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
