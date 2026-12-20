-- How the business's mail looks: the sender name shown in a mail app, a
-- reply-to the owner chooses, and a signature at the foot of client mail.
-- Empty means the business name, no custom reply-to, and no signature.

alter table public.tenants
  add column if not exists email_sender_name text,
  add column if not exists email_reply_to text,
  add column if not exists email_signature text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tenants_email_sender_name_check'
      and conrelid = 'public.tenants'::regclass
  ) then
    alter table public.tenants
      add constraint tenants_email_sender_name_check
      check (email_sender_name is null or length(btrim(email_sender_name)) between 0 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tenants_email_reply_to_check'
      and conrelid = 'public.tenants'::regclass
  ) then
    alter table public.tenants
      add constraint tenants_email_reply_to_check
      check (
        email_reply_to is null
        or (length(btrim(email_reply_to)) between 3 and 254
          and btrim(email_reply_to) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tenants_email_signature_check'
      and conrelid = 'public.tenants'::regclass
  ) then
    alter table public.tenants
      add constraint tenants_email_signature_check
      check (email_signature is null or length(email_signature) <= 2000);
  end if;
end;
$$;

create or replace function public.save_email_identity(
  p_tenant_id uuid,
  p_sender_name text,
  p_reply_to text,
  p_signature text
)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.tenants;
  reply text := nullif(btrim(coalesce(p_reply_to, '')), '');
begin
  if auth.uid() is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not public.is_praxis_admin()
     and (
       public.app_current_tenant_id() is distinct from p_tenant_id
       or public.app_current_role() <> 'client_admin'
     ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if reply is not null and reply !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  update public.tenants set
    email_sender_name = nullif(btrim(coalesce(p_sender_name, '')), ''),
    email_reply_to = reply,
    email_signature = nullif(btrim(coalesce(p_signature, '')), ''),
    updated_at = now()
  where id = p_tenant_id
  returning * into updated;

  if updated.id is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return updated;
end;
$$;

revoke all on function public.save_email_identity(uuid, text, text, text) from public, anon;
grant execute on function public.save_email_identity(uuid, text, text, text)
  to authenticated, service_role;
