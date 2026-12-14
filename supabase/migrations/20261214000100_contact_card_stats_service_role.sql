-- The surface sweep of 20261213000000 granted contact_card_stats to
-- authenticated only, so every service-role read of the pipeline cards failed
-- with 42501. The admin app, a server job and the QA gates read cards with the
-- service role, so the function is granted there too.
grant execute on function public.contact_card_stats(uuid[]) to service_role;
