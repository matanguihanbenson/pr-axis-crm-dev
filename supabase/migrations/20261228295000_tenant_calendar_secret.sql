-- The phone calendar address is a long secret per business. Whoever holds the
-- address can read that business's due days, so it is separate from the
-- booking link and can be replaced at any time. The old value stops working
-- the moment the column is overwritten.
alter table public.tenants
  add column if not exists calendar_secret text;

alter table public.tenants drop constraint if exists tenants_calendar_secret_shape;
alter table public.tenants
  add constraint tenants_calendar_secret_shape
  check (calendar_secret is null or calendar_secret ~ '^[A-Za-z0-9_-]{32,64}$');

create unique index if not exists tenants_calendar_secret_idx
  on public.tenants (calendar_secret)
  where calendar_secret is not null;

comment on column public.tenants.calendar_secret is
  'The secret in the phone calendar address. Empty until the business first opens the card.';
