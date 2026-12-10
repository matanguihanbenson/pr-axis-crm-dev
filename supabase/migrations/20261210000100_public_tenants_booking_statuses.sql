-- The public booking view must agree with the booking rule: a booking page is
-- open for active, onboarding and ready_for_review, and closed for every other
-- status (D-313, D-314). Only the status filter changes here; the columns and
-- the grants on the view stay the same.

create or replace view public.public_tenants
with (security_invoker = off)
as
select id, slug, business_name, logo_url, brand_color, timezone, booking_link
from public.tenants
where status in ('active', 'onboarding', 'ready_for_review') and deleted_at is null;

notify pgrst, 'reload schema';
