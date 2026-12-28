-- One hourly rate on the business, so tracked hours can show a value. The
-- default is null: a business with no rate set shows no value anywhere, and no
-- existing row changes. Safe to run twice.
alter table public.tenants
  add column if not exists hourly_rate_cents integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tenants_hourly_rate_cents_range'
  ) then
    alter table public.tenants
      add constraint tenants_hourly_rate_cents_range
      check (
        hourly_rate_cents is null
        or (hourly_rate_cents >= 0 and hourly_rate_cents <= 100000000)
      );
  end if;
end
$$;
