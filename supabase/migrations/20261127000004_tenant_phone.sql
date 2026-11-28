-- The number a tenant sends from. Section 8's provisioning form collects the
-- provider and the number, and section 15 rents one number per tenant; the
-- schema had a provider but nowhere to keep the number.
alter table public.tenants add column if not exists phone_number text;
