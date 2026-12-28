-- A client's own hourly rate, in the business currency. Null means the client
-- follows the business rate from 20261228180000_tenant_hourly_rate.sql, and the
-- default is null so every existing client stays on the business rate. Safe to
-- run twice.
alter table public.contacts
  add column if not exists hourly_rate_cents integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'contacts_hourly_rate_cents_range'
  ) then
    alter table public.contacts
      add constraint contacts_hourly_rate_cents_range
      check (
        hourly_rate_cents is null
        or (hourly_rate_cents >= 0 and hourly_rate_cents <= 100000000)
      );
  end if;
end
$$;
