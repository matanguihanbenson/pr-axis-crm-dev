-- The contact timeline shows deal stage moves. Opportunities keep only their
-- current stage, so record each stage change going forward. Also add the
-- contact lookup index the timeline and the contact action strip use for
-- customer invoices. Run after 20261216030000_invoice_review6_guards.sql.

create table if not exists public.opportunity_stage_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  from_stage_id uuid references public.pipeline_stages (id) on delete set null,
  to_stage_id uuid references public.pipeline_stages (id) on delete set null,
  moved_at timestamptz not null default now()
);

create index if not exists opportunity_stage_events_contact_idx
  on public.opportunity_stage_events (tenant_id, contact_id, moved_at desc, id desc);
create index if not exists opportunity_stage_events_opportunity_idx
  on public.opportunity_stage_events (opportunity_id);

create or replace function public.record_opportunity_stage_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.stage_id is distinct from old.stage_id then
    insert into public.opportunity_stage_events (
      tenant_id, contact_id, opportunity_id, from_stage_id, to_stage_id
    ) values (
      new.tenant_id, new.contact_id, new.id, old.stage_id, new.stage_id
    );
  end if;
  return null;
end;
$$;

drop trigger if exists opportunities_record_stage_event on public.opportunities;
create trigger opportunities_record_stage_event
after update of stage_id on public.opportunities
for each row execute function public.record_opportunity_stage_event();

alter table public.opportunity_stage_events enable row level security;

drop policy if exists opportunity_stage_events_tenant_select on public.opportunity_stage_events;
create policy opportunity_stage_events_tenant_select on public.opportunity_stage_events
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.opportunity_stage_events from public, anon, authenticated;
grant select on public.opportunity_stage_events to authenticated;
grant all on public.opportunity_stage_events to service_role;

revoke all on function public.record_opportunity_stage_event() from public, anon, authenticated;

create index if not exists customer_invoices_tenant_contact_idx
  on public.customer_invoices (tenant_id, contact_id, updated_at desc, id desc);

notify pgrst, 'reload schema';
