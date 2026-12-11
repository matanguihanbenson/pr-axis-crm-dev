-- The Lost dialog asks for a note when the reason is Other (spec step 5). The
-- note belongs with the reason in the audit row, not in the visible reason.

drop function if exists public.close_lead(uuid, text, text, date);

create function public.close_lead(
  p_contact_id uuid,
  p_state text,
  p_reason text,
  p_later_until date,
  p_note text default null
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
  v_note text := nullif(btrim(p_note), '');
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
    jsonb_build_object('reason', v_reason, 'later_until', p_later_until, 'note', v_note)
  );
end
$$;

revoke all on function public.close_lead(uuid, text, text, date, text) from public, anon;
grant execute on function public.close_lead(uuid, text, text, date, text) to authenticated, service_role;

notify pgrst, 'reload schema';
