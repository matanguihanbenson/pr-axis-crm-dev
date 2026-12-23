-- A plan change on a live Polar subscription records the amount Polar charged
-- for the days left. That amount can be zero when the month is already paid, so
-- a paid plan order may now hold zero. Nothing else changes.

alter table public.payment_orders
  drop constraint if exists payment_orders_amount_cents_check;

alter table public.payment_orders
  add constraint payment_orders_amount_cents_check check (amount_cents >= 0);

notify pgrst, 'reload schema';
