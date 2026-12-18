-- Lock down inbound replies. Only the owner (client_admin) can read matched
-- replies for their own business, and only the owner can update is_read.
-- Every other column stays service-role only.

drop policy if exists email_replies_select on public.email_replies;
create policy email_replies_select
  on public.email_replies
  for select
  to authenticated
  using (
    public.is_praxis_admin()
    or (
      matched
      and tenant_id = public.app_current_tenant_id()
      and public.app_current_role() = 'client_admin'
    )
  );

revoke update on public.email_replies from authenticated;
revoke select on public.email_replies from authenticated;
grant select on public.email_replies to authenticated;
grant update (is_read) on public.email_replies to authenticated;

notify pgrst, 'reload schema';
