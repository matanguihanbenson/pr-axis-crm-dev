-- A quote send claims the row with a compare-and-set on the state the sender
-- read. If a customer's answer, another send, or any edit lands between the
-- read and this write, the claim fails and the sender sends nothing.

drop function if exists public.write_quote_link(uuid, uuid, text, timestamptz, date);

create function public.write_quote_link(
  p_tenant_id uuid,
  p_quote_id uuid,
  p_token text,
  p_now timestamptz,
  p_today date,
  p_expected_updated_at timestamptz default null,
  p_expected_token text default null,
  p_expected_status text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.quotes
     set token = p_token,
         token_used_at = null,
         status = 'sent',
         sent_at = case when token is distinct from p_token then p_now else sent_at end,
         answer_source = null
   where tenant_id = p_tenant_id
     and id = p_quote_id
     and status in ('draft', 'sent')
     and token_used_at is null
     and (valid_until is null or valid_until >= p_today)
     and (p_expected_status is null or status = p_expected_status)
     and (
       case
         when p_expected_updated_at is null then token is distinct from p_token
         else updated_at = p_expected_updated_at
          and token is not distinct from p_expected_token
       end
     );
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function public.write_quote_link(
  uuid, uuid, text, timestamptz, date, timestamptz, text, text
) from public, anon, authenticated;
grant execute on function public.write_quote_link(
  uuid, uuid, text, timestamptz, date, timestamptz, text, text
) to service_role;
