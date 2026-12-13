-- Every function in public was callable by the anon key through the default
-- PUBLIC grant. A function no visitor reaches must not be callable at all.
revoke execute on all functions in schema public from public, anon;

-- A revoke from PUBLIC also takes these from authenticated. They run inside
-- RLS policies or a signed-in RPC, so they need a direct grant.
grant execute on function public.app_current_tenant_id() to authenticated, service_role;
grant execute on function public.app_current_role() to authenticated, service_role;
grant execute on function public.is_praxis_admin() to authenticated, service_role;
grant execute on function public.contact_card_stats(uuid[]) to authenticated;

-- No function is granted back to anon. The booking page reads the
-- public_tenants view and writes through a server route, which uses the
-- service role. The view grant is unchanged.
