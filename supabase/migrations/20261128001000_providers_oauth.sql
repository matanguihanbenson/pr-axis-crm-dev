-- OAuth connect spec section 10. Re-run safe: every create and alter uses
-- IF NOT EXISTS, every policy is dropped first, every function is replaced.

-- ---------------------------------------------------------------------------
-- providers: one row per integration. No secret is stored here.
-- ---------------------------------------------------------------------------

create table if not exists public.providers (
  id text primary key,
  name text not null,
  category text not null
    check (category in ('telephony', 'email', 'calendar', 'social', 'messaging', 'payment')),
  auth_methods text[] not null default '{}',
  capabilities text[] not null default '{}',
  status text not null default 'coming_soon'
    check (status in ('available', 'beta', 'coming_soon', 'unavailable')),
  status_message text,
  oauth jsonb,
  manual_fields jsonb,
  docs_url text,
  enabled_for uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.providers enable row level security;

drop policy if exists providers_admin_all on public.providers;
create policy providers_admin_all on public.providers
  for all to authenticated
  using (public.is_praxis_admin())
  with check (public.is_praxis_admin());

-- A client sees a provider that is live, and a beta one only when the admin
-- has enabled their tenant. An admin sees every row through the policy above.
drop policy if exists providers_client_read on public.providers;
create policy providers_client_read on public.providers
  for select to authenticated
  using (
    status = 'available'
    or (status = 'beta' and (enabled_for is null or enabled_for = '{}'))
    or (
      status = 'beta'
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.tenant_id = any (providers.enabled_for)
      )
    )
  );

grant select, insert, update, delete on public.providers to authenticated;
grant select, insert, update, delete on public.providers to service_role;

drop trigger if exists providers_set_updated_at on public.providers;
create trigger providers_set_updated_at
before update on public.providers
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- oauth_states: service role only. No browser code reads this table.
-- ---------------------------------------------------------------------------

create table if not exists public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null,
  provider text not null,
  return_to text not null,
  code_verifier text,
  connect_link_id uuid,
  expected_account text,
  created_at timestamptz not null default now(),
  used boolean not null default false
);

create index if not exists oauth_states_created_idx on public.oauth_states (created_at);

alter table public.oauth_states enable row level security;
revoke all on public.oauth_states from anon, authenticated;
grant select, insert, update, delete on public.oauth_states to service_role;

-- ---------------------------------------------------------------------------
-- oauth_connect_links: the admin sends a single-use link, the client connects
-- their own account. Expires in seven days, like the onboarding code.
-- ---------------------------------------------------------------------------

create table if not exists public.oauth_connect_links (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  provider text not null,
  token_hash text not null unique,
  expected_account text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists oauth_connect_links_tenant_idx
  on public.oauth_connect_links (tenant_id, provider);

alter table public.oauth_connect_links enable row level security;
revoke all on public.oauth_connect_links from anon, authenticated;
grant select, insert, update, delete on public.oauth_connect_links to service_role;

-- ---------------------------------------------------------------------------
-- tenant_credentials: OAuth tokens live beside the manual API keys.
-- A row uses encrypted_value (one key) or payload (tokens), never both.
-- ---------------------------------------------------------------------------

alter table public.tenant_credentials add column if not exists payload text;
alter table public.tenant_credentials add column if not exists provider_account_id text;
alter table public.tenant_credentials add column if not exists provider_account_label text;
alter table public.tenant_credentials add column if not exists status text not null default 'connected';
alter table public.tenant_credentials add column if not exists last_tested_at timestamptz;
alter table public.tenant_credentials alter column encrypted_value drop not null;

alter table public.tenant_credentials drop constraint if exists tenant_credentials_provider_check;
alter table public.tenant_credentials
  add constraint tenant_credentials_provider_check
  check (provider in ('plivo', 'twilio', 'resend', 'stripe', 'google', 'gmail', 'facebook', 'whatsapp'));

alter table public.tenant_credentials drop constraint if exists tenant_credentials_status_check;
alter table public.tenant_credentials
  add constraint tenant_credentials_status_check
  check (status in ('connected', 'needs_reconnect', 'revoked', 'error'));

-- One OAuth connection per tenant and provider. Manual keys keep their own
-- rows, so the index covers OAuth rows only and changes no existing data.
create unique index if not exists tenant_credentials_oauth_unique
  on public.tenant_credentials (tenant_id, provider)
  where payload is not null;

-- The one write path for an OAuth binding: replace and insert in one
-- transaction, so a reconnect never leaves a duplicate or a half-bound row.
create or replace function public.save_oauth_credential(
  p_tenant_id uuid,
  p_provider text,
  p_payload text,
  p_provider_account_id text,
  p_provider_account_label text,
  p_status text default 'connected'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.tenant_credentials
   where tenant_id = p_tenant_id
     and provider = p_provider
     and payload is not null;

  insert into public.tenant_credentials (
    tenant_id, provider, label, payload,
    provider_account_id, provider_account_label, status, last_tested_at
  )
  values (
    p_tenant_id, p_provider, coalesce(p_provider_account_label, p_provider),
    p_payload, p_provider_account_id, p_provider_account_label, p_status, now()
  );
end;
$$;

revoke all on function public.save_oauth_credential(uuid, text, text, text, text, text) from public;
grant execute on function public.save_oauth_credential(uuid, text, text, text, text, text) to service_role;

-- Expired states and used states are dead weight. Called from the connect
-- routes; the platform has no cron in v1.
create or replace function public.cleanup_oauth_states()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.oauth_states
   where used = true or created_at < now() - interval '10 minutes';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.cleanup_oauth_states() from public;
grant execute on function public.cleanup_oauth_states() to service_role;

-- ---------------------------------------------------------------------------
-- Seed the v1 registry. Idempotent: an existing row is never overwritten, so a
-- status change made in the admin survives a re-run.
-- ---------------------------------------------------------------------------

insert into public.providers (id, name, category, auth_methods, capabilities, status, status_message, oauth, manual_fields, docs_url)
values
  (
    'google', 'Google Calendar', 'calendar', array['oauth', 'manual'], array['calendar'], 'available', null,
    '{
      "authorizeUrl": "https://accounts.google.com/o/oauth2/v2/auth",
      "tokenUrl": "https://oauth2.googleapis.com/token",
      "revokeUrl": "https://oauth2.googleapis.com/revoke",
      "apiVersion": "v3",
      "callbackPath": "/api/oauth/google/callback",
      "scopes": [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/calendar.events"
      ]
    }'::jsonb,
    '[
      {
        "key": "refreshToken",
        "label": "Refresh token",
        "placeholder": "1//...",
        "hint": "Starts with 1//. The platform gets a new access token from it, so it keeps working without you signing in again.",
        "helpUrl": "https://developers.google.com/oauthplayground/",
        "helpLabel": "Open the Google OAuth Playground"
      }
    ]'::jsonb,
    'https://developers.google.com/identity/protocols/oauth2/web-server'
  ),
  (
    'gmail', 'Gmail', 'email', array['oauth', 'manual'], array['send_email'], 'available', null,
    '{
      "authorizeUrl": "https://accounts.google.com/o/oauth2/v2/auth",
      "tokenUrl": "https://oauth2.googleapis.com/token",
      "revokeUrl": "https://oauth2.googleapis.com/revoke",
      "apiVersion": "v1",
      "callbackPath": "/api/oauth/google/callback",
      "scopes": [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/gmail.send"
      ]
    }'::jsonb,
    '[
      {
        "key": "refreshToken",
        "label": "Refresh token",
        "placeholder": "1//...",
        "hint": "Starts with 1//. Authorize the Gmail send scope in the OAuth Playground with the account to connect.",
        "helpUrl": "https://developers.google.com/oauthplayground/",
        "helpLabel": "Open the Google OAuth Playground"
      }
    ]'::jsonb,
    'https://developers.google.com/gmail/api/guides'
  ),
  (
    'facebook', 'Facebook Page', 'social', array['oauth', 'manual'], array['inbox', 'messaging'], 'available', null,
    '{
      "authorizeUrl": "https://www.facebook.com/v21.0/dialog/oauth",
      "tokenUrl": "https://graph.facebook.com/v21.0/oauth/access_token",
      "revokeUrl": "https://graph.facebook.com/v21.0/me/permissions",
      "apiVersion": "v21.0",
      "callbackPath": "/api/oauth/meta/callback",
      "scopes": ["pages_show_list", "pages_read_engagement", "pages_messaging"]
    }'::jsonb,
    '[
      {
        "key": "accessToken",
        "label": "Page access token",
        "placeholder": "EAAG...",
        "hint": "In the Graph API Explorer pick your page, grant the page scopes, then copy the token.",
        "helpUrl": "https://developers.facebook.com/tools/explorer/",
        "helpLabel": "Open the Graph API Explorer"
      },
      {
        "key": "pageId",
        "label": "Page id",
        "placeholder": "1234567890",
        "hint": "The numeric id of the page, from the same Explorer response or your page settings.",
        "helpUrl": "https://developers.facebook.com/tools/explorer/",
        "helpLabel": "Open the Graph API Explorer"
      }
    ]'::jsonb,
    'https://developers.facebook.com/docs/pages-api'
  ),
  (
    'whatsapp', 'WhatsApp Business', 'messaging', array['oauth', 'manual'], array['send_sms', 'send_whatsapp'], 'unavailable', 'Meta App Review pending',
    '{
      "embeddedSignup": true,
      "apiVersion": "v21.0",
      "callbackPath": "/api/oauth/whatsapp/exchange",
      "scopes": ["whatsapp_business_messaging", "whatsapp_business_management"]
    }'::jsonb,
    '[
      {
        "key": "accessToken",
        "label": "Access token",
        "placeholder": "EAAG...",
        "hint": "A permanent token for the WhatsApp Business account, from Meta Business Suite.",
        "helpUrl": "https://business.facebook.com/settings/system-users",
        "helpLabel": "Open Meta Business Suite"
      },
      {
        "key": "phoneNumberId",
        "label": "Phone number id",
        "placeholder": "1234567890",
        "hint": "In WhatsApp Manager, API setup, copy the phone number id, not the phone number itself.",
        "helpUrl": "https://business.facebook.com/wa/manage/phone-numbers/",
        "helpLabel": "Open WhatsApp Manager"
      }
    ]'::jsonb,
    'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started'
  ),
  (
    'plivo', 'Plivo', 'telephony', array['manual'], array['send_sms'], 'available', null,
    null, null, 'https://www.plivo.com/docs/'
  ),
  (
    'twilio', 'Twilio', 'telephony', array['manual'], array['send_sms'], 'available', null,
    null, null, 'https://www.twilio.com/docs'
  ),
  (
    'resend', 'Resend', 'email', array['manual'], array['send_email'], 'available', null,
    null, null, 'https://resend.com/docs'
  ),
  (
    'stripe', 'Stripe', 'payment', array['manual'], array['payment'], 'available', null,
    null, null, 'https://docs.stripe.com/keys'
  )
on conflict (id) do nothing;
