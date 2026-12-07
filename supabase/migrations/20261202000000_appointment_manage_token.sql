-- A visitor with the manage link has no session, so the token in the URL is the
-- whole credential. It is stored on the appointment and looked up by its own
-- value, unique so one token can never open two bookings.

alter table public.appointments
  add column if not exists manage_token text;

alter table public.appointments drop constraint if exists appointments_manage_token_check;
alter table public.appointments add constraint appointments_manage_token_check
  check (manage_token is null or char_length(manage_token) between 32 and 64);

create unique index if not exists appointments_manage_token_idx
  on public.appointments (manage_token)
  where manage_token is not null;

-- Onboarding supplies its own tenant slug, so the app's reserved word list
-- cannot stop a tenant being called manage and shadowing the manage page.
alter table public.tenants drop constraint if exists tenants_slug_route_word_check;
alter table public.tenants add constraint tenants_slug_route_word_check
  check (lower(slug) <> 'manage');
