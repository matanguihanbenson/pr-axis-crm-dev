alter table public.opportunities
  add column next_action text check (length(trim(next_action)) between 1 and 200),
  add column action_due date,
  add column action_owner uuid,
  add column last_follow_up_outcome text check (length(trim(last_follow_up_outcome)) between 1 and 500),
  add constraint opportunity_action_complete check
    (num_nonnulls(next_action, action_due, action_owner) in (0,3));

create index opportunities_follow_up_due on public.opportunities (tenant_id, action_due, id)
  where closed_at is null and archived_at is null;

create function public.follow_up_assignees()
returns table(id uuid, label text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(nullif(p.full_name,''),p.email)
  from public.tenant_members m join public.profiles p on p.id=m.user_id
  where m.tenant_id=public.app_current_tenant_id() and m.suspended_at is null
  order by 2,1
$$;
revoke all on function public.follow_up_assignees() from public, anon;
grant execute on function public.follow_up_assignees() to authenticated;

create function public.validate_follow_up_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.action_due, new.action_owner, new.next_action, new.last_follow_up_outcome)
    is distinct from (old.action_due, old.action_owner, old.next_action, old.last_follow_up_outcome)
    and (new.closed_at is not null or new.archived_at is not null
      or not exists (select 1 from public.contacts where id=new.contact_id and deleted_at is null)
      or not exists (select 1 from public.pipelines where id=new.pipeline_id and archived_at is null)) then
    raise exception 'Reopen the opportunity and its records before changing its follow-up.';
  end if;
  if new.action_owner is not null and not exists
    (select 1 from public.tenant_members where tenant_id=new.tenant_id
      and user_id=new.action_owner and suspended_at is null) then
    raise exception 'Select an active member of this business.';
  end if;
  return new;
end $$;
create trigger opportunities_validate_follow_up before insert or update of
  next_action, action_due, action_owner, last_follow_up_outcome, tenant_id on public.opportunities
  for each row execute function public.validate_follow_up_owner();
