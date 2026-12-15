-- A quote link is written in one guarded step, and a customer's answer or
-- used token cannot be undone by another update path. A second door later
-- (a direct update, another server action) still hits the trigger.

create or replace function public.write_quote_link(
  p_tenant_id uuid,
  p_quote_id uuid,
  p_token text,
  p_now timestamptz,
  p_today date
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
         sent_at = p_now,
         answer_source = null
   where tenant_id = p_tenant_id
     and id = p_quote_id
     and status in ('draft', 'sent')
     and token_used_at is null
     and (valid_until is null or valid_until >= p_today)
     and token is distinct from p_token;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function public.write_quote_link(uuid, uuid, text, timestamptz, date)
  from public, anon, authenticated;
grant execute on function public.write_quote_link(uuid, uuid, text, timestamptz, date)
  to service_role;

create or replace function public.quotes_guard_answer_and_token()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status in ('accepted', 'declined', 'expired') and new.status = 'sent' then
    raise exception 'CRM_QUOTE_CLOSED_TO_SENT' using errcode = 'P0001';
  end if;

  if old.token_used_at is not null and new.token_used_at is distinct from old.token_used_at then
    raise exception 'CRM_QUOTE_TOKEN_USED_LOCKED' using errcode = 'P0001';
  end if;

  if old.token is not null and old.token_used_at is not null
     and (
       new.token is distinct from old.token
       or new.id is distinct from old.id
       or new.tenant_id is distinct from old.tenant_id
     ) then
    raise exception 'CRM_QUOTE_TOKEN_USED_LOCKED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.quotes_guard_answer_and_token() from public, anon, authenticated;

drop trigger if exists quotes_guard_answer_and_token on public.quotes;
create trigger quotes_guard_answer_and_token
before update on public.quotes
for each row execute function public.quotes_guard_answer_and_token();
