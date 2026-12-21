-- One read-only page per contact, opened with a link and no sign-in. The token
-- lives on the contact row. It is null for every existing contact, so no page
-- becomes public until an owner asks for the link, and the nullable column
-- rewrites no row.
alter table public.contacts
  add column if not exists client_token text;

-- A token belongs to one contact only. Two contacts must never share a page,
-- and a lookup by token must find at most one row.
create unique index if not exists contacts_client_token_key
  on public.contacts (client_token)
  where client_token is not null;

comment on column public.contacts.client_token is
  'The random 48-character token of this contact''s read-only client page. Null means no page.';
