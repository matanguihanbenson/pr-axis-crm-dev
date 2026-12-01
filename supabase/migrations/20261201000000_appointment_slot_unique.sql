-- One slot, one live booking. The booking action checks availability first for a
-- friendly refusal; this index makes that check hold when two requests race.
--
-- The predicate is the same set listRealBookingStarts counts, so the database
-- can only refuse a slot the page would also have shown as taken: a test
-- booking never blocks a real slot (booking_page migration), and a booking that
-- is cancelled, completed, a no-show or deleted gives its start time back.
create unique index if not exists appointments_tenant_slot_unique
  on public.appointments (tenant_id, starts_at)
  where is_test = false and deleted_at is null and status in ('booked', 'confirmed');
