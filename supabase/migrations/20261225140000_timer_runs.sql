-- One short line per timer run that did work. A run that found nothing to do
-- writes nothing, so an idle week leaves no rows to read or pay for. The line
-- keeps only what a reader needs: the route, the outcome, a short message and
-- the time. Service role writes it; a platform admin may read it.

create table if not exists public.timer_runs (
  id uuid primary key default gen_random_uuid(),
  route text not null check (char_length(route) between 1 and 120),
  outcome text not null check (outcome in ('ok', 'failed')),
  message text not null check (char_length(message) between 1 and 200),
  ran_at timestamptz not null default now()
);

create index if not exists timer_runs_ran_at_idx
  on public.timer_runs (ran_at desc);

alter table public.timer_runs enable row level security;

drop policy if exists timer_runs_admin_select on public.timer_runs;
create policy timer_runs_admin_select on public.timer_runs
  for select
  using (public.is_praxis_admin());

grant select on public.timer_runs to authenticated;
grant all on public.timer_runs to service_role;

comment on table public.timer_runs is
  'One line per timer run that did work. An empty run writes no row.';
