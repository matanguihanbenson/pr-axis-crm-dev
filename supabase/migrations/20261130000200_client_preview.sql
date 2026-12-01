-- The client preview is a separate no-login bearer link. Its token is distinct
-- from review_token because the review token opens the real-data admin preview.
alter table public.tenants
  add column if not exists preview_enabled boolean not null default false,
  add column if not exists preview_token text not null
    default encode(gen_random_bytes(24), 'hex'),
  add column if not exists preview_expires_at timestamptz;

create index if not exists tenants_preview_token_idx on public.tenants (preview_token);
