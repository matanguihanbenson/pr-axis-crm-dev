-- The draft editor writes through this function as the signed-in user, so it
-- needs owner rights to change the invoice and its lines. The function checks
-- the tenant and the role itself before any write.

alter function public.invoice_update_draft(uuid, timestamptz, text, date, date, jsonb)
  security definer;

revoke all on function public.invoice_update_draft(uuid, timestamptz, text, date, date, jsonb)
  from public, anon;

grant execute on function public.invoice_update_draft(uuid, timestamptz, text, date, date, jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
