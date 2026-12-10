-- Public booking page read limit, durable (SEC-102, audit/run-2).
-- The page GET had no limit, and each render reads the tenant, the feature
-- flags and every live booking. This store is the app level guard; the CDN
-- cache and the WAF rule are hosting settings, not code.
-- Run after 20261210000400_ticket_status_rpc.sql.

create table if not exists public.booking_page_views (
  id bigint generated always as identity primary key,
  ip text not null,
  slug text not null,
  viewed_at timestamptz not null default now()
);

create index if not exists booking_page_views_key_idx
  on public.booking_page_views (ip, slug, viewed_at desc);
create index if not exists booking_page_views_age_idx
  on public.booking_page_views (viewed_at);

alter table public.booking_page_views enable row level security;

-- Service role only: no policy is added, and no app role holds a grant.
revoke all on public.booking_page_views from public, anon, authenticated, service_role;
grant select, insert, delete on public.booking_page_views to service_role;

-- One transaction per view: the advisory lock serializes two instances that
-- take the same (ip, slug) pair, so the count they read is the count that
-- writes. A refusal writes no row, so a blocked request cannot extend the
-- window by retrying.
create or replace function public.record_booking_page_view(
  p_ip text,
  p_slug text,
  p_window_seconds integer,
  p_limit integer
)
returns table (allowed boolean, view_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - make_interval(secs => p_window_seconds);
  used integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_ip || ':' || p_slug)::bigint);

  -- Best effort retention: a row outside every window is dead weight.
  delete from public.booking_page_views
   where viewed_at < now() - interval '1 hour';

  select count(*)::integer into used
    from public.booking_page_views
   where ip = p_ip
     and slug = p_slug
     and viewed_at >= cutoff;

  if used >= p_limit then
    return query select false, used;
    return;
  end if;

  insert into public.booking_page_views (ip, slug) values (p_ip, p_slug);
  return query select true, used + 1;
end;
$$;

revoke all on function public.record_booking_page_view(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_booking_page_view(text, text, integer, integer)
  to service_role;
