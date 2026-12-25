-- One read-only statement link per contact. The token lives on the contact
-- row, is null until someone copies a statement link, and is cleared when the
-- link is turned off. The nullable column rewrites no existing row.
alter table public.contacts
  add column if not exists statement_token text;

alter table public.contacts drop constraint if exists contacts_statement_token_check;
alter table public.contacts add constraint contacts_statement_token_check
  check (statement_token is null or char_length(statement_token) between 32 and 64);

-- A token belongs to one contact only. A lookup by token finds at most one row.
create unique index if not exists contacts_statement_token_key
  on public.contacts (statement_token)
  where statement_token is not null;

comment on column public.contacts.statement_token is
  'The random 48-character token of this contact''s read-only statement link. Null means the link is off.';
