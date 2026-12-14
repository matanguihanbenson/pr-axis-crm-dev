-- A quote the owner sends carries one private link, and the customer's answer
-- through that link is recorded as the customer's answer. The link replaces an
-- older one on every send, so only the newest link works.

alter table public.quotes
  add column if not exists token text,
  add column if not exists token_used_at timestamptz,
  add column if not exists answer_source text;

alter table public.quotes drop constraint if exists quotes_token_check;
alter table public.quotes add constraint quotes_token_check
  check (token is null or char_length(token) between 32 and 64);

alter table public.quotes drop constraint if exists quotes_answer_source_check;
alter table public.quotes add constraint quotes_answer_source_check
  check (answer_source is null or answer_source in ('owner', 'customer'));

create unique index if not exists quotes_token_idx
  on public.quotes (token)
  where token is not null;
