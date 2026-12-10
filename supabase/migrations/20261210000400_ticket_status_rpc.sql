-- A client changes a ticket status through one function (SEC-008, audit/run-1).
-- The old update policy constrained only the status value, so a hand-made
-- PostgREST call could rewrite the description, the assignee, the ticket
-- number, the rating and the timestamps. The table-wide update grant is gone;
-- the function writes the three status-owned columns itself.
-- Run after 20261210000300_revoke_session_by_user.sql.

drop policy if exists support_tickets_tenant_update on public.support_tickets;
revoke update on public.support_tickets from authenticated;

-- Security definer, so it writes past the table grant, but the row is still
-- scoped to the caller's active tenant. A status outside the client's three
-- moves raises before any row is touched.
create or replace function public.set_client_ticket_status(
  p_ticket_id uuid,
  p_status text
)
returns public.support_tickets
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.support_tickets;
begin
  if p_status is null or p_status not in ('Open', 'Resolved', 'Closed') then
    raise exception 'CRM_TICKET_STATUS_INVALID' using errcode = 'check_violation';
  end if;

  update public.support_tickets
     set status = p_status,
         resolved_at = case when p_status = 'Resolved' then now() else null end,
         closed_at = case when p_status = 'Closed' then now() else null end
   where id = p_ticket_id
     and tenant_id = public.app_current_tenant_id()
  returning * into result;

  return result;
end;
$$;

revoke all on function public.set_client_ticket_status(uuid, text)
  from public, anon;
grant execute on function public.set_client_ticket_status(uuid, text)
  to authenticated;
