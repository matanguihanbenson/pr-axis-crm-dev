-- A project can come from an accepted quote. The link lives on the project, the
-- way a project already names a company and a person, and it is checked by the
-- same reference trigger so no project can point at another business's quote.
-- One quote starts one project: the unique index makes a second press or a
-- racing press write nothing.

alter table public.projects
  add column if not exists quote_id uuid references public.quotes (id) on delete set null;

create index if not exists projects_tenant_quote_idx
  on public.projects (tenant_id, quote_id);

create unique index if not exists projects_quote_once_idx
  on public.projects (quote_id)
  where quote_id is not null;

create or replace function public.projects_validate_refs() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.company_id is not null and not exists (
    select 1 from public.companies co
    where co.id = new.company_id and co.tenant_id = new.tenant_id
  ) then
    raise exception 'That company is not in this business.' using errcode = 'P0001';
  end if;

  if new.contact_id is not null and not exists (
    select 1 from public.contacts c
    where c.id = new.contact_id and c.tenant_id = new.tenant_id
  ) then
    raise exception 'That person is not in this business.' using errcode = 'P0001';
  end if;

  if new.quote_id is not null and not exists (
    select 1 from public.quotes q
    where q.id = new.quote_id and q.tenant_id = new.tenant_id
  ) then
    raise exception 'That quote is not in this business.' using errcode = 'P0001';
  end if;

  return new;
end
$$;

drop trigger if exists projects_validate_refs on public.projects;
create trigger projects_validate_refs
before insert or update of tenant_id, company_id, contact_id, quote_id
on public.projects
for each row execute function public.projects_validate_refs();

revoke all on function public.projects_validate_refs() from public, anon, authenticated;

notify pgrst, 'reload schema';
