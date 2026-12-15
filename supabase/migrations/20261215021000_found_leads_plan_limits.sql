-- Find clients daily search usage now follows the plan ceiling in plan_limits_state
-- instead of the old fixed 20-search cap. The ledger can grow above 20 for Growth
-- and Agency plans, so the old upper check constraint goes away.
alter table public.lead_found_search_usage
  drop constraint if exists lead_found_search_usage_used_check;

alter table public.lead_found_search_usage
  add constraint lead_found_search_usage_used_check check (used >= 0);

create or replace function public.lead_found_use_search(
  p_tenant uuid,
  p_day date
)
returns table (allowed boolean, used integer, remaining integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
  v_limit_text text;
  v_limit integer;
begin
  if p_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() is not null
     and p_tenant is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_day is null then
    raise exception 'CRM_VALIDATION_FAILED: a search needs a day' using errcode = '22023';
  end if;

  insert into public.lead_found_search_usage (tenant_id, used_on, used)
  values (p_tenant, p_day, 0)
  on conflict (tenant_id, used_on) do nothing;

  select u.used into v_used
  from public.lead_found_search_usage u
  where u.tenant_id = p_tenant and u.used_on = p_day
  for update;

  select public.plan_limits_state(p_tenant, p_day) -> 'limits' ->> 'find_searches_day'
  into v_limit_text;

  if v_limit_text is null or v_limit_text !~ '^-?[0-9]+$' then
    return query select false, v_used, 0;
    return;
  end if;

  v_limit := v_limit_text::integer;
  if v_limit >= 0 and v_used >= v_limit then
    return query select false, v_used, 0;
    return;
  end if;

  update public.lead_found_search_usage u
  set used = v_used + 1
  where u.tenant_id = p_tenant and u.used_on = p_day
  returning u.used into v_used;

  if v_limit < 0 then
    return query select true, v_used, null::integer;
    return;
  end if;

  return query select true, v_used, greatest(v_limit - v_used, 0);
end
$$;

revoke all on function public.lead_found_use_search(uuid, date) from public, anon;
grant execute on function public.lead_found_use_search(uuid, date) to authenticated, service_role;
