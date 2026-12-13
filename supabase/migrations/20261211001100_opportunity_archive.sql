-- A deal leaves the open pipeline when its lead is won, lost or set later, and
-- when a pipeline is deleted. Before this table, that delete lost the deal, its
-- value and its stage for good. The trigger keeps the row, the person, the
-- stage and the actor, in the same transaction as the delete.

create table public.opportunity_archive (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  opportunity_id uuid not null,
  contact_id uuid not null,
  contact_name text,
  contact_lifecycle text,
  pipeline_id uuid not null,
  stage_id uuid not null,
  stage_name text,
  title text not null,
  value_amount numeric(14, 2),
  value_currency_code text,
  expected_close_date date,
  archived_at timestamptz not null default now(),
  archived_by uuid,
  archived_by_role text,
  row jsonb not null
);

create index opportunity_archive_tenant_idx
  on public.opportunity_archive (tenant_id, archived_at desc);
create index opportunity_archive_contact_idx
  on public.opportunity_archive (contact_id);

alter table public.opportunity_archive enable row level security;

-- A client reads the deals its own tenant lost. Nobody writes here by hand: the
-- trigger below is the only writer, so a client cannot forge or edit a record.
create policy opportunity_archive_tenant_read on public.opportunity_archive
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.opportunity_archive from public, anon;
revoke insert, update, delete on public.opportunity_archive from authenticated;
grant select on public.opportunity_archive to authenticated;
grant all on public.opportunity_archive to service_role;

create or replace function public.archive_opportunity_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.contacts;
  v_stage text;
begin
  select * into v_contact from public.contacts where id = old.contact_id;
  select name into v_stage from public.pipeline_stages where id = old.stage_id;

  insert into public.opportunity_archive (
    tenant_id, opportunity_id, contact_id, contact_name, contact_lifecycle,
    pipeline_id, stage_id, stage_name, title, value_amount, value_currency_code,
    expected_close_date, archived_by, archived_by_role, row
  )
  values (
    old.tenant_id, old.id, old.contact_id, v_contact.name, v_contact.lifecycle,
    old.pipeline_id, old.stage_id, v_stage, old.title, old.value_amount,
    old.value_currency_code, old.expected_close_date, auth.uid(),
    public.app_current_role(), to_jsonb(old)
  );

  return old;
end
$$;

create trigger opportunities_archive_before_delete
before delete on public.opportunities
for each row execute function public.archive_opportunity_row();
