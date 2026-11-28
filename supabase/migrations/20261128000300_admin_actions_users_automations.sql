-- Admin actions, phase 2 (pr-axis-crm-admin-actions-spec.md §4.2 and §4.3).
-- Run after 20261128000200_help_centre.sql.

-- §4.2.2 marks the profiles row as suspended alongside the auth ban, so the
-- admin's Users table can show Suspended without reading auth.users.
alter table public.profiles add column suspended_at timestamptz;

-- §4.3.3 logs the test send as a message "with a test flag", and its recipient
-- is the client's own number and email, not a contact.
alter table public.messages add column is_test boolean not null default false;
alter table public.messages alter column contact_id drop not null;
alter table public.messages
  add constraint messages_contact_or_test check (is_test or contact_id is not null);

-- §4.3.2 links the resent message to the one that failed.
alter table public.messages
  add column resent_from uuid references public.messages (id) on delete set null;

-- The Users table needs last_sign_in_at, which only auth.users holds. The
-- admin session cannot read that schema, so this function is the one door and
-- it stays service-role only.
create or replace function public.admin_list_tenant_users(p_tenant_id uuid)
returns table (
  id uuid,
  email text,
  full_name text,
  role text,
  suspended_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.email, p.full_name, p.role, p.suspended_at, u.last_sign_in_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.tenant_id = p_tenant_id
  order by (p.role = 'client_admin') desc, p.email;
$$;

revoke all on function public.admin_list_tenant_users(uuid) from public, anon, authenticated;
grant execute on function public.admin_list_tenant_users(uuid) to service_role;
