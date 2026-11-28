-- Public booking page (pr-axis-crm-platform-spec.md §7, admin actions spec §4.3.5).
-- A test booking is a real row so the admin sees it in the Calendar, but it is
-- flagged so it never triggers a workflow, never blocks a real slot and can be
-- deleted after the test.

alter table public.appointments
  add column if not exists is_test boolean not null default false;

-- Conflict checks and the Calendar read only ever look at real bookings when
-- deciding whether a slot is free.
create index if not exists appointments_tenant_real_start_idx
  on public.appointments (tenant_id, starts_at)
  where is_test = false;
