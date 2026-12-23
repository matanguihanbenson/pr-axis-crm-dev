-- The Contacts strip counts live contacts, the companies they belong to, the
-- contacts created in the current and previous 30-day window, and the unpaid
-- balance on sent invoices linked to live contacts, grouped per currency.
-- The balance rule is the same as reports_owed: a sent invoice owes its total
-- minus its payments, floored at zero. The function runs with the caller's own
-- rights, so the same row rules apply.

create or replace function public.contacts_strip_summary(
  p_tenant uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_previous_start timestamptz,
  p_previous_end timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with live as (
    select
      c.id,
      c.company_id,
      c.tags,
      c.created_at
    from public.contacts c
    where c.tenant_id = p_tenant
      and c.lifecycle = 'won'
      and c.deleted_at is null
      and c.archived_at is null
  ),
  owed_invoices as (
    select
      i.contact_id,
      i.currency,
      greatest(
        i.total_cents - coalesce((
          select sum(p.amount_cents)
          from public.customer_invoice_payments p
          where p.invoice_id = i.id
            and p.tenant_id = i.tenant_id
        ), 0),
        0
      )::bigint as owed_cents
    from public.customer_invoices i
    join live l on l.id = i.contact_id
    where i.tenant_id = p_tenant
      and i.state = 'sent'
  ),
  owed as (
    select
      contact_id,
      currency,
      sum(owed_cents)::bigint as owed_cents
    from owed_invoices
    where owed_cents > 0
    group by contact_id, currency
  ),
  owed_by_currency as (
    select currency, sum(owed_cents)::bigint as owed_cents
    from owed
    group by currency
    order by currency
  ),
  owed_contacts as (
    select distinct contact_id from owed
  )
  select jsonb_build_object(
    'contacts', (select count(*) from live),
    'companies', (
      select count(distinct company_id)
      from live
      where company_id is not null
    ),
    'noTags', (
      select count(*)
      from live
      where cardinality(tags) = 0
    ),
    'newContacts', (
      select count(*)
      from live
      where created_at >= p_start
        and created_at < p_end
    ),
    'previousContacts', (
      select count(*)
      from live
      where p_previous_start is not null
        and p_previous_end is not null
        and created_at >= p_previous_start
        and created_at < p_previous_end
    ),
    'owedByCurrency', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'currency', currency,
          'owedCents', owed_cents
        )
        order by currency
      )
      from owed_by_currency
    ), '[]'::jsonb),
    'owedContactIds', coalesce((
      select jsonb_agg(contact_id order by contact_id)
      from owed_contacts
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.contacts_strip_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz)
  from public, anon;
grant execute on function public.contacts_strip_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz)
  to authenticated, service_role;

notify pgrst, 'reload schema';
