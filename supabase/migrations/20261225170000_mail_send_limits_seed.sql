-- `reserve_mail_send` reads four limits and one cost from `system_settings`
-- before every send, and refuses the send when any of them is missing. No
-- migration ever seeded them, so a database built only from migrations refused
-- every quote, invoice and test email with a config refusal. These rows are
-- seeded here, once, and an existing value is never replaced.

insert into public.system_settings (key, value)
values
  ('mail_plan_day_crm_system', '500'),
  ('mail_plan_day_full_automate', '2000'),
  ('mail_minute_limit', '10'),
  ('mail_tenant_day_limit', '300'),
  ('mail_global_day_limit', '2000'),
  ('mail_cost_micros', '250'),
  ('mail_warn_percent', '80')
on conflict (key) do nothing;
