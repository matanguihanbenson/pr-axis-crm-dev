-- A tenant delete removes its pipelines through the foreign key cascade. The
-- default guard must not turn that into a failed offboarding, so it refuses a
-- direct delete only while the tenant row still exists.

create or replace function public.pipelines_protect_default()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_default and exists (select 1 from public.tenants t where t.id = old.tenant_id) then
      raise exception 'CRM_VALIDATION_FAILED: the default pipeline cannot be deleted'
        using errcode = '23514';
    end if;
    return old;
  end if;

  if old.is_default and new.archived_at is not null then
    raise exception 'CRM_VALIDATION_FAILED: the default pipeline cannot be archived'
      using errcode = '23514';
  end if;

  return new;
end;
$$;
