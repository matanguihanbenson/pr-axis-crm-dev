-- Approved plan names, prices and limits. Existing paid codes stay:
-- crm_system is Growth, full_automate is Agency, starter is the free plan.
-- USD values are cents; peso values are centavos.

insert into public.system_settings (key, value)
values
  ('plan_price_starter', '0'),
  ('plan_price_starter_php', '0'),
  ('plan_price_crm_system', '1900'),
  ('plan_price_crm_system_php', '109900'),
  ('plan_price_full_automate', '4900'),
  ('plan_price_full_automate_php', '279900'),
  ('business_limit_starter', '1'),
  ('business_limit_crm_system', '3'),
  ('business_limit_full_automate', '10'),
  ('staff_seat_limit_starter', '1'),
  ('staff_seat_limit_crm_system', '3'),
  ('staff_seat_limit_full_automate', '10'),
  ('business_slot_price', '2500'),
  ('business_slot_monthly', '1500'),
  ('business_slot_price_php', '145000'),
  ('business_slot_monthly_php', '85000')
on conflict (key) do update set value = excluded.value;
