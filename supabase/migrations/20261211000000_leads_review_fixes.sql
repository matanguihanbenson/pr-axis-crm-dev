-- CR-01 removed the card archive state. ME-01 and ME-02 close the two gaps the
-- first review found in the lead writers.

create or replace function public.win_lead(
  p_contact_id uuid,
  p_company_id uuid,
  p_company_name text,
  p_company_phone text,
  p_company_email text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_contact public.contacts;
  v_company uuid;
  v_name text := nullif(btrim(p_company_name), '');
  v_phone text := nullif(btrim(p_company_phone), '');
  v_email text := nullif(lower(btrim(p_company_email)), '');
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_contact from public.contacts where id = p_contact_id for update;

  if v_contact.id is null then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not exist' using errcode = '22023';
  end if;
  if v_contact.tenant_id is distinct from v_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_contact.lifecycle <> 'lead' then
    raise exception 'CRM_VALIDATION_FAILED: only a lead can be won' using errcode = '22023';
  end if;

  if p_company_id is not null then
    select id into v_company from public.companies
    where id = p_company_id and tenant_id = v_tenant;
    if v_company is null then
      raise exception 'CRM_VALIDATION_FAILED: the company does not exist' using errcode = '22023';
    end if;
  elsif v_name is not null then
    select id into v_company from public.companies
    where tenant_id = v_tenant
      and (
        lower(name) = lower(v_name)
        or (v_phone is not null and phone = v_phone)
        or (v_email is not null and lower(email) = v_email)
      )
    order by (lower(name) = lower(v_name)) desc, created_at
    limit 1;

    if v_company is null then
      insert into public.companies (tenant_id, name, phone, email)
      values (v_tenant, v_name, v_phone, v_email)
      returning id into v_company;
    end if;
  end if;

  update public.contacts
  set lifecycle = 'won', won_at = now(), company_id = v_company
  where id = p_contact_id;

  delete from public.opportunities where contact_id = p_contact_id;

  perform public.audit_log_insert(
    v_tenant, auth.uid(), public.app_current_role(), 'lead.won', 'contact', p_contact_id,
    jsonb_build_object('company_id', v_company)
  );

  return v_company;
end
$$;

create or replace function public.close_lead(
  p_contact_id uuid,
  p_state text,
  p_reason text,
  p_later_until date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
  v_contact public.contacts;
  v_state text := lower(btrim(p_state));
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_tenant is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select * into v_contact from public.contacts where id = p_contact_id for update;

  if v_contact.id is null then
    raise exception 'CRM_VALIDATION_FAILED: the contact does not exist' using errcode = '22023';
  end if;
  if v_contact.tenant_id is distinct from v_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_contact.lifecycle <> 'lead' then
    raise exception 'CRM_VALIDATION_FAILED: only a lead can be closed' using errcode = '22023';
  end if;

  if v_state not in ('lost', 'later') then
    raise exception 'CRM_VALIDATION_FAILED: the state must be lost or later' using errcode = '22023';
  end if;

  if v_state = 'lost' and v_reason is null then
    raise exception 'CRM_VALIDATION_FAILED: a lost lead needs a reason' using errcode = '22023';
  end if;

  if v_state = 'lost'
    and v_reason not in ('Price', 'No answer', 'Chose a competitor', 'Not ready', 'Out of area', 'Other')
  then
    raise exception 'CRM_VALIDATION_FAILED: the lost reason is not one of the six' using errcode = '22023';
  end if;

  if v_state = 'later' and p_later_until is null then
    raise exception 'CRM_VALIDATION_FAILED: a later lead needs a revisit date' using errcode = '22023';
  end if;

  if v_state = 'later' and p_later_until < current_date then
    raise exception 'CRM_VALIDATION_FAILED: the revisit date must be today or later' using errcode = '22023';
  end if;

  update public.contacts
  set lifecycle = v_state,
      won_at = null,
      lost_at = case when v_state = 'lost' then now() end,
      lost_reason = case when v_state = 'lost' then v_reason end,
      later_until = case when v_state = 'later' then p_later_until end
  where id = p_contact_id;

  delete from public.opportunities where contact_id = p_contact_id;

  perform public.audit_log_insert(
    v_tenant, auth.uid(), public.app_current_role(), 'lead.' || v_state, 'contact', p_contact_id,
    jsonb_build_object('reason', v_reason, 'later_until', p_later_until)
  );
end
$$;
