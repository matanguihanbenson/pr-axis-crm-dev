-- Sign-in and security for the business owner:
-- * one tenant-scoped table of sign-in attempts, readable only by that user;
-- * a service-role function to sign out every session of one user except the
--   current one;
-- * a service-role prune that keeps 90 days of events for the daily cron.

create table if not exists public.sign_in_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  result text not null check (result in ('signed_in', 'failed')),
  user_agent text,
  ip_prefix text,
  created_at timestamptz not null default now()
);

create index if not exists sign_in_events_user_idx
  on public.sign_in_events (tenant_id, user_id, created_at desc);

create index if not exists sign_in_events_created_idx
  on public.sign_in_events (created_at);

alter table public.sign_in_events enable row level security;

drop policy if exists sign_in_events_own_select on public.sign_in_events;
create policy sign_in_events_own_select on public.sign_in_events
  for select
  using (tenant_id = public.app_current_tenant_id() and user_id = auth.uid());

revoke all on public.sign_in_events from anon, authenticated;
grant select on public.sign_in_events to authenticated;
grant all on public.sign_in_events to service_role;

create or replace function public.revoke_other_user_sessions(
  p_user_id uuid,
  p_keep_session_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  if p_user_id is null or p_keep_session_id is null then
    return 0;
  end if;

  delete from auth.sessions
   where user_id = p_user_id
     and id <> p_keep_session_id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.revoke_other_user_sessions(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.revoke_other_user_sessions(uuid, uuid) to service_role;

create or replace function public.prune_sign_in_events(p_keep_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
  keep_days integer := greatest(coalesce(p_keep_days, 90), 1);
begin
  delete from public.sign_in_events
   where created_at < now() - make_interval(days => keep_days);
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.prune_sign_in_events(integer) from public, anon, authenticated;
grant execute on function public.prune_sign_in_events(integer) to service_role;

notify pgrst, 'reload schema';
