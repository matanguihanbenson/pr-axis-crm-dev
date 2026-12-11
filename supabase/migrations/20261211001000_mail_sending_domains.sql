-- A client's own sending domain and its DNS check. One domain per tenant. The
-- shared domain stays live until this one is verified, and a failed check
-- never takes it away. Run after 20261211000900_mail_outbox_thread.sql.

create table if not exists public.mail_sending_domains (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants (id) on delete cascade,
  domain text not null,
  state text not null default 'not_checked'
    check (state in ('not_checked', 'checking', 'verified', 'failed')),
  dkim_selector text not null,
  dkim_public_key text not null,
  spf_ok boolean not null default false,
  dkim_ok boolean not null default false,
  dmarc_ok boolean not null default false,
  last_error text,
  last_checked_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mail_sending_domains enable row level security;

drop policy if exists mail_sending_domains_client_select on public.mail_sending_domains;
create policy mail_sending_domains_client_select on public.mail_sending_domains
  for select
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.mail_sending_domains from anon;
grant select on public.mail_sending_domains to authenticated;
grant all on public.mail_sending_domains to service_role;

-- One press, one check. A second press while a check is fresh takes nothing, so
-- two tabs cannot run two DNS reads at once. A stale claim can be taken again.
create or replace function public.claim_domain_check(
  p_tenant_id uuid,
  p_stale_seconds integer default 120
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_taken boolean;
begin
  update public.mail_sending_domains
     set state = 'checking',
         updated_at = now()
   where tenant_id = p_tenant_id
     and (
       state <> 'checking'
       or updated_at < now() - make_interval(secs => p_stale_seconds)
     )
  returning true into v_taken;

  return coalesce(v_taken, false);
end;
$$;

revoke all on function public.claim_domain_check(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.claim_domain_check(uuid, integer) to service_role;
