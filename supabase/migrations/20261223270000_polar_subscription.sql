-- A business on a paid plan has one Polar subscription. Until now the webhook
-- read the id and threw it away, so the app could open only a second checkout,
-- and Polar refuses a second active subscription. The id and the Polar customer
-- id are stored on the business, filled from the signed webhook and from the
-- checkout return, so an upgrade can change the real subscription and a cancel
-- can stop it.

alter table public.tenants
  add column if not exists polar_subscription_id text;
alter table public.tenants
  add column if not exists polar_customer_id text;

comment on column public.tenants.polar_subscription_id is
  'The live Polar subscription of this business. Read from the webhook or the checkout return, never from the browser.';
comment on column public.tenants.polar_customer_id is
  'The Polar customer of this business, used to find its subscription when the id is not known yet.';

notify pgrst, 'reload schema';
