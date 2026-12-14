-- Custom fields, first slice (agents/specs/custom-fields-spec.md). A business
-- keeps its own facts on a person without a new column per client: one row per
-- field in custom_field_defs, one row per field per record in
-- custom_field_values. The value table is shared by every record type, so the
-- rules, the export and the record cards read one thing.
--
-- A field is set aside, never deleted by the press: retired_at is set, the
-- values stay, and a read hides the field. After 30 days a sweep removes the
-- definition and its values together.
--
-- No health or identity data belongs in a custom field. That is copy, not a
-- database rule, because no column can tell what a word means.

create table public.custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  record_type text not null default 'person'
    check (record_type in ('person', 'deal', 'company', 'visit', 'task')),
  label text not null check (length(btrim(label)) between 1 and 60),
  type text not null check (type in ('text', 'number', 'money', 'date', 'yesno', 'choice')),
  choices jsonb not null default '[]'::jsonb
    check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) <= 20),
  is_required boolean not null default false,
  position integer not null default 0,
  retired_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id)
);

-- One label per record type. The app compares labels without regard to case or
-- spaces around them, so the index does too.
create unique index custom_field_defs_label_idx
  on public.custom_field_defs (tenant_id, record_type, lower(btrim(label)));

create index custom_field_defs_order_idx
  on public.custom_field_defs (tenant_id, record_type, position);

create table public.custom_field_values (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  field_id uuid not null,
  record_id uuid not null,
  value_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (field_id, record_id),
  foreign key (field_id, tenant_id)
    references public.custom_field_defs (id, tenant_id) on delete cascade
);

create index custom_field_values_record_idx
  on public.custom_field_values (tenant_id, record_id);

create trigger custom_field_defs_set_updated_at
before update on public.custom_field_defs
for each row execute function public.set_updated_at();

create trigger custom_field_values_set_updated_at
before update on public.custom_field_values
for each row execute function public.set_updated_at();

alter table public.custom_field_defs enable row level security;
alter table public.custom_field_values enable row level security;

-- One policy on each table, on the business. There is no admin policy on
-- purpose: a praxis_admin belongs to no tenant, so no client's field is
-- admitted to staff.
create policy custom_field_defs_tenant_all on public.custom_field_defs
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

create policy custom_field_values_tenant_all on public.custom_field_values
  for all to authenticated
  using (tenant_id = public.app_current_tenant_id())
  with check (tenant_id = public.app_current_tenant_id());

revoke all on public.custom_field_defs from public, anon;
revoke all on public.custom_field_values from public, anon;
revoke all on public.custom_field_defs from authenticated;
revoke all on public.custom_field_values from authenticated;
grant select, insert, update on public.custom_field_defs to authenticated;
grant select, insert, update on public.custom_field_values to authenticated;
grant all on public.custom_field_defs to service_role;
grant all on public.custom_field_values to service_role;

-- A retired field is removed with its values after 30 days. The press never
-- deletes, so this is the one place a definition goes. The caller may only
-- sweep its own business.
create or replace function public.custom_fields_sweep(p_tenant uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_tenant uuid := public.app_current_tenant_id();
  removed integer;
begin
  -- The server itself has no session (auth.uid is null) and names the tenant.
  if auth.uid() is not null
     and (actor_tenant is null or p_tenant is distinct from actor_tenant) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  with gone as (
    delete from public.custom_field_defs d
     where d.tenant_id = p_tenant
       and d.retired_at is not null
       and d.retired_at < now() - interval '30 days'
    returning 1
  )
  select count(*) into removed from gone;

  return coalesce(removed, 0);
end;
$$;

revoke all on function public.custom_fields_sweep(uuid) from public, anon;
grant execute on function public.custom_fields_sweep(uuid) to authenticated, service_role;
