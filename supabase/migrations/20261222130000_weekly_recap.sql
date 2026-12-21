-- The Monday recap email. `recap_enabled` is the Settings → Emails switch and
-- starts on for every business. `last_recap_week` holds the Monday of the week
-- the recap was sent for, so a second daily run in the same week does nothing.
-- A refused send clears the value again, so the next daily run that week can
-- try.

alter table public.tenants
  add column if not exists recap_enabled boolean not null default true;

alter table public.tenants
  add column if not exists last_recap_week date;

comment on column public.tenants.recap_enabled is
  'The Monday recap email switch in Settings, Emails.';
comment on column public.tenants.last_recap_week is
  'The Monday of the week the recap email was sent for. Null means not sent.';

notify pgrst, 'reload schema';
