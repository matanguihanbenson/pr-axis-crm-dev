-- D-312 amendment (15 Dec 2026): the staff face must not read a tenant's
-- contact or message content, not even masked.
--
-- Two staff jobs need an answer about a contact without carrying the row:
--   1. Delete a customer's data, and merge two contacts: resolve a full email
--      address or phone number typed by the staff member to one contact id.
--   2. Import contacts: check whether each email or phone in the uploaded file
--      is already on a contact, as a yes/no per entry.
--
-- Both functions return only an id or booleans. Neither returns a name, email,
-- phone, note or any other contact field. Both are service-role only, because
-- only the admin server calls them after its own role check.

create or replace function public.find_tenant_contact_id_by_identity(
  p_tenant_id uuid,
  p_email text,
  p_phone_key text
)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id
  from public.contacts c
  where c.tenant_id = p_tenant_id
    and c.deleted_at is null
    and (
      (p_email is not null and lower(trim(coalesce(c.email, ''))) = lower(trim(p_email)))
      or (
        p_phone_key is not null
        and case
          when length(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')) >= 10
            then right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10)
          when length(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')) >= 7
            then regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')
          else null
        end = p_phone_key
      )
    )
  order by c.created_at asc, c.id asc
  limit 1;
$$;

revoke all on function public.find_tenant_contact_id_by_identity(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.find_tenant_contact_id_by_identity(uuid, text, text)
  to service_role;

create or replace function public.tenant_import_identity_matches(
  p_tenant_id uuid,
  p_emails text[],
  p_phones text[]
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with known as (
    select
      nullif(lower(trim(coalesce(c.email, ''))), '') as email,
      case
        when length(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')) >= 10
          then right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10)
        when length(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')) >= 7
          then regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')
        else null
      end as phone
    from public.contacts c
    where c.tenant_id = p_tenant_id
  )
  select jsonb_build_object(
    'emails', coalesce(
      (
        select jsonb_agg(
          exists (
            select 1 from known k
            where k.email = nullif(lower(trim(coalesce(e.value, ''))), '')
          )
          order by e.ord
        )
        from unnest(coalesce(p_emails, array[]::text[])) with ordinality as e(value, ord)
      ),
      '[]'::jsonb
    ),
    'phones', coalesce(
      (
        select jsonb_agg(
          exists (
            select 1 from known k
            where k.phone = p.value
          )
          order by p.ord
        )
        from unnest(coalesce(p_phones, array[]::text[])) with ordinality as p(value, ord)
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.tenant_import_identity_matches(uuid, text[], text[])
  from public, anon, authenticated;
grant execute on function public.tenant_import_identity_matches(uuid, text[], text[])
  to service_role;
