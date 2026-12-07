-- The greeting a business writes for the top of its booking page. Empty means
-- the page shows no introduction (D-197).

alter table public.tenants
  add column if not exists booking_intro text not null default '';
