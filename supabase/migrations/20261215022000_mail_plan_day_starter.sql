-- Starter can send invoice mail too. The mail reservation reads one daily plan
-- setting keyed by the tenant's plan; without this row a Starter send refuses
-- with a config error before the invoice mail can leave.

insert into public.system_settings (key, value)
values ('mail_plan_day_starter', '50')
on conflict (key) do nothing;
