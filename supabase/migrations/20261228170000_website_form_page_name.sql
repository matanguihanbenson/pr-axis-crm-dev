-- Ana's bio link should read like her, not like the business link name. The
-- public lead form from D-614 keeps one page; it now has its own page name on
-- the business. An empty name falls back to tenants.slug, so a link already
-- shared as /book/<business link name> keeps working.
--
-- Safe to run twice: the column and the index use IF NOT EXISTS, and each
-- constraint is added only when it is missing.

alter table public.tenants
  add column if not exists form_page_name text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tenants_form_page_name_length'
  ) then
    alter table public.tenants
      add constraint tenants_form_page_name_length
      check (
        form_page_name is null
        or char_length(form_page_name) between 3 and 40
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'tenants_form_page_name_shape'
  ) then
    alter table public.tenants
      add constraint tenants_form_page_name_shape
      check (
        form_page_name is null
        or form_page_name ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      );
  end if;
end
$$;

-- One name per business, and the same name cannot belong to two businesses.
create unique index if not exists tenants_form_page_name_key
  on public.tenants (lower(form_page_name))
  where form_page_name is not null;
