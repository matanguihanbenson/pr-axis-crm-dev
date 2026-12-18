-- Owner-set booking availability rules for the public booking link.
-- Null availability keeps the existing business_hours behaviour, and the
-- defaults keep the current 30 minute notice with no buffer.

alter table public.tenants
  add column if not exists booking_availability jsonb,
  add column if not exists booking_buffer_minutes integer not null default 0,
  add column if not exists booking_min_notice_minutes integer not null default 30,
  add column if not exists booking_days_off jsonb not null default '[]'::jsonb;

alter table public.tenants drop constraint if exists tenants_booking_availability_check;
alter table public.tenants add constraint tenants_booking_availability_check
  check (booking_availability is null or jsonb_typeof(booking_availability) = 'object');

alter table public.tenants drop constraint if exists tenants_booking_buffer_check;
alter table public.tenants add constraint tenants_booking_buffer_check
  check (booking_buffer_minutes in (0, 15, 30, 60));

alter table public.tenants drop constraint if exists tenants_booking_min_notice_check;
alter table public.tenants add constraint tenants_booking_min_notice_check
  check (booking_min_notice_minutes between 0 and 10080);

alter table public.tenants drop constraint if exists tenants_booking_days_off_check;
alter table public.tenants add constraint tenants_booking_days_off_check
  check (jsonb_typeof(booking_days_off) = 'array');

notify pgrst, 'reload schema';
