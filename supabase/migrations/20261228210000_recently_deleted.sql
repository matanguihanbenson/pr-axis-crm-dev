-- Recently deleted lists what a business removed in the last 30 days.
-- Contacts already carried deleted_at; projects, customer invoices and quotes
-- did not, and no table kept who deleted a row. Every statement is guarded, so
-- the file runs twice. Nothing is backfilled: a record deleted before this
-- migration has no timestamp and does not appear on the page.

alter table public.contacts add column if not exists deleted_by uuid;
alter table public.projects add column if not exists deleted_at timestamptz;
alter table public.projects add column if not exists deleted_by uuid;
alter table public.customer_invoices add column if not exists deleted_at timestamptz;
alter table public.customer_invoices add column if not exists deleted_by uuid;
alter table public.quotes add column if not exists deleted_at timestamptz;
alter table public.quotes add column if not exists deleted_by uuid;

create index if not exists contacts_tenant_deleted_idx
  on public.contacts (tenant_id, deleted_at desc) where deleted_at is not null;
create index if not exists projects_tenant_deleted_idx
  on public.projects (tenant_id, deleted_at desc) where deleted_at is not null;
create index if not exists customer_invoices_tenant_deleted_idx
  on public.customer_invoices (tenant_id, deleted_at desc) where deleted_at is not null;
create index if not exists quotes_tenant_deleted_idx
  on public.quotes (tenant_id, deleted_at desc) where deleted_at is not null;

-- The client app deletes a contact through this function, so it stamps who did
-- it. A restore clears the stamp with the timestamp.
create or replace function public.set_tenant_contact_deleted(
  p_contact_id uuid,
  p_deleted boolean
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

  select p.role, p.tenant_id into actor_role, actor_tenant
  from public.profiles as p
  where p.id = actor;

  if actor_tenant is null or actor_role not in ('client_admin', 'client_user') then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  update public.contacts as c
     set deleted_at = case when p_deleted then now() else null end,
         deleted_by = case when p_deleted then actor else null end
   where c.id = p_contact_id
     and c.tenant_id = actor_tenant
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_CONTACT_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.audit_log (
    tenant_id, actor_id, actor_role, action, target_type, target_id, detail
  )
  values (
    actor_tenant,
    actor,
    actor_role,
    case when p_deleted then 'contact.deleted' else 'contact.restored' end,
    'contact',
    updated.id,
    jsonb_build_object('name', updated.name)
  );

  return updated;
end;
$$;

revoke all on function public.set_tenant_contact_deleted(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_contact_deleted(uuid, boolean) to authenticated;
