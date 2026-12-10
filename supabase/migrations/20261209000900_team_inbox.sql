create table public.team_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  sender uuid default auth.uid() references auth.users on delete set null,
  sender_name text not null,
  body text not null check(length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
alter table public.team_messages enable row level security;
create policy team_read on public.team_messages for select to authenticated
  using (tenant_id=public.app_current_tenant_id());
create policy team_send on public.team_messages for insert to authenticated
  with check (tenant_id=public.app_current_tenant_id() and sender=auth.uid());
create index team_messages_feed on public.team_messages(tenant_id,created_at desc);
grant select on public.team_messages to authenticated;
grant insert(tenant_id,body) on public.team_messages to authenticated;
create function public.label_team_message() returns trigger language plpgsql set search_path='' as $$
begin
  select coalesce(nullif(full_name,''),email) into new.sender_name from public.profiles where id=auth.uid();
  return new;
end $$;
create trigger team_message_sender before insert on public.team_messages for each row execute function public.label_team_message();

create table public.inbox_reads (
  tenant_id uuid not null references public.tenants on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  platform text not null check(platform in ('team','sms','email')),
  message_id uuid not null,
  primary key(tenant_id,user_id,platform,message_id)
);
alter table public.inbox_reads enable row level security;
create policy inbox_read_own on public.inbox_reads for select to authenticated using
  (tenant_id=public.app_current_tenant_id() and user_id=auth.uid());
create policy inbox_mark_own on public.inbox_reads for insert to authenticated with check
  (tenant_id=public.app_current_tenant_id() and user_id=auth.uid());
grant select,insert on public.inbox_reads to authenticated;

create view public.inbox_messages with (security_invoker=true) as
select m.*, m.received and r.message_id is null as unread from (
  select t.id,t.tenant_id,'team'::text platform,t.sender_name as label,t.body,t.created_at,
    null::uuid contact_id,t.sender is distinct from auth.uid() as received,null::text status
    from public.team_messages t
  union all
  select m.id,m.tenant_id,m.channel,c.name,m.body,m.created_at,m.contact_id,
    m.direction='inbound',m.status from public.messages m
    join public.contacts c on c.id=m.contact_id and c.tenant_id=m.tenant_id
    where m.deleted_at is null and c.deleted_at is null and not m.is_test
) m left join public.inbox_reads r on r.message_id=m.id and r.platform=m.platform
  and r.tenant_id=m.tenant_id and r.user_id=auth.uid();
grant select on public.inbox_messages to authenticated;
