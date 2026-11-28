-- The Add client form offers "Not set" for the timezone (Clients and onboarding
-- spec section 3), so the column has to accept null, and the Asia/Manila
-- default has to go: a tenant with no choice must read as unset, not as Manila.
alter table public.tenants alter column timezone drop not null;
alter table public.tenants alter column timezone drop default;
