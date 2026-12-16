-- Payment instructions shown on the public invoice link. The page reads the
-- column with the token-scoped service-role read; only the business owner can
-- change it, through this security-definer setter.

alter table public.tenants
  add column if not exists payment_instructions text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tenants_payment_instructions_length'
      and conrelid = 'public.tenants'::regclass
  ) then
    alter table public.tenants
      add constraint tenants_payment_instructions_length
      check (payment_instructions is null or char_length(payment_instructions) <= 1000);
  end if;
end;
$$;

create or replace function public.set_invoice_payment_instructions(
  p_tenant uuid,
  p_payment_instructions text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_text text := nullif(trim(coalesce(p_payment_instructions, '')), '');
begin
  if auth.uid() is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if not public.is_praxis_admin()
     and (
       public.app_current_tenant_id() is distinct from p_tenant
       or public.app_current_role() <> 'client_admin'
     ) then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if v_text is not null and char_length(v_text) > 1000 then
    raise exception 'CRM_VALIDATION_FAILED' using errcode = '22023';
  end if;

  update public.tenants
  set payment_instructions = v_text,
      updated_at = now()
  where id = p_tenant;

  if not found then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.set_invoice_payment_instructions(uuid, text) from public, anon;
grant execute on function public.set_invoice_payment_instructions(uuid, text)
  to authenticated, service_role;
