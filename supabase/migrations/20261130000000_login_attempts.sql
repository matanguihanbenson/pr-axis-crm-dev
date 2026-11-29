-- Sign-in rate limiting reads and writes this table through the service role.
-- It holds no passwords or sessions, but it is still not client-readable.
create table if not exists public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ip text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists login_attempts_email_idx
  on public.login_attempts (email, attempted_at);

create index if not exists login_attempts_ip_idx
  on public.login_attempts (ip, attempted_at);

alter table public.login_attempts enable row level security;

revoke all on public.login_attempts from public, anon, authenticated, service_role;
grant select, insert, delete on public.login_attempts to service_role;
