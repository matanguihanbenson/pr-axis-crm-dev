-- Bulk archive and remove keep records without hard deletion. Contacts gain
-- archived_at beside the existing 30-day deleted_at bin. Opportunities gain
-- archived_at and deleted_at so a card can leave the board and keep its data.

alter table public.contacts
  add column if not exists archived_at timestamptz;
create index if not exists contacts_tenant_archived_idx
  on public.contacts (tenant_id)
  where archived_at is null;

alter table public.opportunities
  add column if not exists archived_at timestamptz;
alter table public.opportunities
  add column if not exists deleted_at timestamptz;
create index if not exists opportunities_tenant_archived_idx
  on public.opportunities (tenant_id, pipeline_id)
  where archived_at is null and deleted_at is null;

-- One writer for one contact's archive state, reused by the bulk action loop.
create or replace function public.set_tenant_contact_archived(
  p_contact_id uuid,
  p_archived boolean
)
returns public.contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_tenant uuid;
  updated public.contacts;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();
  actor_tenant := public.app_current_tenant_id();

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.contacts as c
     set archived_at = case when p_archived then now() else null end
   where c.id = p_contact_id
     and c.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.audit_log_insert(
    actor_tenant,
    actor,
    actor_role,
    case when p_archived then 'contact.archived' else 'contact.restored' end,
    'contact',
    updated.id,
    jsonb_build_object('name', updated.name)
  );

  return updated;
end
$$;

revoke all on function public.set_tenant_contact_archived(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_contact_archived(uuid, boolean)
  to authenticated, service_role;

-- The same tenant-checked single-row writer for a pipeline card, reused by the
-- row menu and any later multi-row call.
create or replace function public.set_tenant_opportunity_archived(
  p_opportunity_id uuid,
  p_archived boolean
)
returns public.opportunities
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_tenant uuid;
  updated public.opportunities;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();
  actor_tenant := public.app_current_tenant_id();

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.opportunities as o
     set archived_at = case when p_archived then now() else null end
   where o.id = p_opportunity_id
     and o.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_OPPORTUNITY_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.audit_log_insert(
    actor_tenant,
    actor,
    actor_role,
    case when p_archived then 'opportunity.archived' else 'opportunity.restored' end,
    'opportunity',
    updated.id,
    jsonb_build_object('title', updated.title)
  );

  return updated;
end
$$;

revoke all on function public.set_tenant_opportunity_archived(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_opportunity_archived(uuid, boolean)
  to authenticated, service_role;

create or replace function public.set_tenant_opportunity_deleted(
  p_opportunity_id uuid,
  p_deleted boolean
)
returns public.opportunities
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_tenant uuid;
  updated public.opportunities;
begin
  if actor is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  actor_role := public.app_current_role();
  actor_tenant := public.app_current_tenant_id();

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.opportunities as o
     set deleted_at = case when p_deleted then now() else null end
   where o.id = p_opportunity_id
     and o.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_OPPORTUNITY_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.audit_log_insert(
    actor_tenant,
    actor,
    actor_role,
    case when p_deleted then 'opportunity.removed' else 'opportunity.restored' end,
    'opportunity',
    updated.id,
    jsonb_build_object('title', updated.title)
  );

  return updated;
end
$$;

revoke all on function public.set_tenant_opportunity_deleted(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_opportunity_deleted(uuid, boolean)
  to authenticated, service_role;

notify pgrst, 'reload schema';
