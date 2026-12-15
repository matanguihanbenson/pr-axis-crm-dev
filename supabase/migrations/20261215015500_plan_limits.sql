-- Approved plan limits for Starter, Growth (crm_system) and Agency
-- (full_automate). Every ceiling is a system_settings row and every read is at
-- runtime. The engine reads these rows through plan_limits_state(), never
-- hard-coded page numbers. Existing paid plan codes stay unchanged.
--
-- Starter is now a real tenant plan code so a business can drop to it without
-- losing any contacts, invoices or files.

alter table public.tenants drop constraint if exists tenants_plan_check;
alter table public.tenants
  add constraint tenants_plan_check
  check (plan in ('starter', 'crm_system', 'full_automate'));

insert into public.system_settings (key, value)
values
  ('business_limit_starter', '1'),
  ('business_limit_crm_system', '3'),
  ('business_limit_full_automate', '10'),
  ('staff_seat_limit_starter', '1'),
  ('staff_seat_limit_crm_system', '3'),
  ('staff_seat_limit_full_automate', '10'),
  ('contact_limit_starter', '200'),
  ('contact_limit_crm_system', '5000'),
  ('contact_limit_full_automate', '50000'),
  ('invoice_month_limit_starter', '5'),
  ('invoice_month_limit_crm_system', 'unlimited'),
  ('invoice_month_limit_full_automate', 'unlimited'),
  ('find_search_day_limit_starter', '3'),
  ('find_search_day_limit_crm_system', '20'),
  ('find_search_day_limit_full_automate', '40'),
  ('find_search_row_limit_starter', '10'),
  ('find_search_row_limit_crm_system', '50'),
  ('find_search_row_limit_full_automate', '50'),
  ('custom_field_limit_starter', '5'),
  ('custom_field_limit_crm_system', '20'),
  ('custom_field_limit_full_automate', '20'),
  ('file_storage_mb_limit_starter', '100'),
  ('file_storage_mb_limit_crm_system', '500'),
  ('file_storage_mb_limit_full_automate', '1024'),
  ('email_month_limit_starter', '300'),
  ('email_month_limit_crm_system', '2000'),
  ('email_month_limit_full_automate', '5000'),
  ('feature_email_branding_starter', 'false'),
  ('feature_email_branding_crm_system', 'true'),
  ('feature_email_branding_full_automate', 'true'),
  ('feature_invoice_pdf_attachment_starter', 'false'),
  ('feature_invoice_pdf_attachment_crm_system', 'true'),
  ('feature_invoice_pdf_attachment_full_automate', 'true'),
  ('feature_automations_starter', 'false'),
  ('feature_automations_crm_system', 'true'),
  ('feature_automations_full_automate', 'true'),
  ('feature_store_starter', 'false'),
  ('feature_store_crm_system', 'true'),
  ('feature_store_full_automate', 'true')
on conflict (key) do update set value = excluded.value;

-- business_plan_limit now knows Starter. Existing create_business and
-- business_add_state call this function, so they enforce the approved ceiling.
create or replace function public.business_plan_limit(p_plan text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_plan = 'starter' then
    return public.business_setting_int('business_limit_starter');
  end if;
  if p_plan = 'crm_system' then
    return public.business_setting_int('business_limit_crm_system');
  end if;
  if p_plan = 'full_automate' then
    return public.business_setting_int('business_limit_full_automate');
  end if;
  raise exception 'CRM_CONFIG_MISSING: unknown plan %', coalesce(p_plan, 'null')
    using errcode = 'P0001';
end;
$$;

revoke all on function public.business_plan_limit(text) from public, anon, authenticated;

-- Internal setting readers. A missing or malformed value reads as null, so the
-- engine refuses the add instead of treating it as zero or unlimited.
create or replace function public.plan_setting_limit(p_key text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when value is null then null
    when lower(btrim(value)) = 'unlimited' then -1
    when btrim(value) ~ '^[0-9]{1,9}$' then btrim(value)::integer
    else null
  end
  from public.system_settings
  where key = p_key;
$$;

revoke all on function public.plan_setting_limit(text) from public, anon, authenticated;

create or replace function public.plan_setting_bool(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case lower(btrim(value))
    when 'true' then true
    when 'false' then false
    else null
  end
  from public.system_settings
  where key = p_key;
$$;

revoke all on function public.plan_setting_bool(text) from public, anon, authenticated;

create or replace function public.plan_definition(p_plan text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_plan is null or p_plan not in ('starter', 'crm_system', 'full_automate') then
    return null;
  end if;

  return jsonb_build_object(
    'limits', jsonb_build_object(
      'businesses', public.plan_setting_limit('business_limit_' || p_plan),
      'staff_seats', public.plan_setting_limit('staff_seat_limit_' || p_plan),
      'contacts', public.plan_setting_limit('contact_limit_' || p_plan),
      'invoices_month', public.plan_setting_limit('invoice_month_limit_' || p_plan),
      'find_searches_day', public.plan_setting_limit('find_search_day_limit_' || p_plan),
      'find_search_rows', public.plan_setting_limit('find_search_row_limit_' || p_plan),
      'custom_fields', public.plan_setting_limit('custom_field_limit_' || p_plan),
      'files_mb', public.plan_setting_limit('file_storage_mb_limit_' || p_plan),
      'emails_month', public.plan_setting_limit('email_month_limit_' || p_plan)
    ),
    'features', jsonb_build_object(
      'email_branding', public.plan_setting_bool('feature_email_branding_' || p_plan),
      'invoice_pdf_attachment', public.plan_setting_bool('feature_invoice_pdf_attachment_' || p_plan),
      'automations', public.plan_setting_bool('feature_automations_' || p_plan),
      'store', public.plan_setting_bool('feature_store_' || p_plan)
    )
  );
end;
$$;

revoke all on function public.plan_definition(text) from public, anon, authenticated;

-- The one read the app uses for a business: the plan, the limits and features
-- for each plan, and the current month's real usage. An authenticated caller
-- may read only its own active business; service role may read any business.
create or replace function public.plan_limits_state(
  p_tenant_id uuid,
  p_day date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_owner uuid;
  v_usage jsonb;
  v_limits jsonb;
  v_features jsonb;
  v_businesses integer := 0;
  v_business_slots integer := 0;
  v_staff_seats integer := 0;
  v_pending_invites integer := 0;
  v_contacts integer := 0;
  v_invoices_month integer := 0;
  v_find_searches_day integer := 0;
  v_custom_person integer := 0;
  v_custom_deal integer := 0;
  v_custom_company integer := 0;
  v_files_bytes bigint := 0;
  v_emails_month integer := 0;
  v_month_start timestamptz := date_trunc('month', now());
  v_month_end timestamptz := date_trunc('month', now()) + interval '1 month';
begin
  if p_tenant_id is null then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  if auth.uid() is not null
     and p_tenant_id is distinct from public.app_current_tenant_id() then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;

  select t.plan into v_plan
  from public.tenants t
  where t.id = p_tenant_id
    and t.deleted_at is null;
  if v_plan is null then
    raise exception 'CRM_TENANT_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Businesses are counted for the owner of this business, across every
  -- business that owner owns. Open slots add capacity beyond the base plan.
  select m.user_id into v_owner
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.role = 'client_admin'
  order by m.created_at
  limit 1;

  if v_owner is not null then
    select count(*) into v_businesses
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = v_owner
      and m.role = 'client_admin'
      and t.deleted_at is null;

    select count(*) into v_business_slots
    from public.business_slots s
    where s.user_id = v_owner
      and s.closed_at is null;
  end if;

  -- Seats are active memberships plus open invites that have not expired.
  select count(*) into v_staff_seats
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.suspended_at is null;

  select count(*) into v_pending_invites
  from public.tenant_invites i
  where i.tenant_id = p_tenant_id
    and i.accepted_at is null
    and i.expires_at > now();
  v_staff_seats := v_staff_seats + v_pending_invites;

  select count(*) into v_contacts
  from public.contacts c
  where c.tenant_id = p_tenant_id
    and c.deleted_at is null;

  select count(*) into v_invoices_month
  from public.customer_invoices inv
  where inv.tenant_id = p_tenant_id
    and inv.created_at >= v_month_start
    and inv.created_at < v_month_end;

  select coalesce(sum(u.used), 0)::integer into v_find_searches_day
  from public.lead_found_search_usage u
  where u.tenant_id = p_tenant_id
    and u.used_on = coalesce(p_day, current_date);

  select
    count(*) filter (where f.record_type = 'person' and f.retired_at is null),
    count(*) filter (where f.record_type = 'deal' and f.retired_at is null),
    count(*) filter (where f.record_type = 'company' and f.retired_at is null)
  into v_custom_person, v_custom_deal, v_custom_company
  from public.custom_field_defs f
  where f.tenant_id = p_tenant_id;

  select coalesce(sum(f.size_bytes), 0) into v_files_bytes
  from public.customer_invoice_files f
  where f.tenant_id = p_tenant_id;

  select count(*) into v_emails_month
  from public.mail_send_ledger l
  where l.tenant_id = p_tenant_id
    and l.created_at >= v_month_start
    and l.created_at < v_month_end;

  v_limits := public.plan_definition(v_plan) -> 'limits';
  v_features := public.plan_definition(v_plan) -> 'features';

  v_usage := jsonb_build_object(
    'businesses', v_businesses,
    'business_slots', v_business_slots,
    'staff_seats', v_staff_seats,
    'contacts', v_contacts,
    'invoices_month', v_invoices_month,
    'find_searches_day', v_find_searches_day,
    'custom_fields', jsonb_build_object(
      'person', v_custom_person,
      'deal', v_custom_deal,
      'company', v_custom_company
    ),
    'files_bytes', v_files_bytes,
    'emails_month', v_emails_month
  );

  return jsonb_build_object(
    'plan', v_plan,
    'limits', v_limits,
    'features', v_features,
    'plans', jsonb_build_object(
      'starter', public.plan_definition('starter'),
      'crm_system', public.plan_definition('crm_system'),
      'full_automate', public.plan_definition('full_automate')
    ),
    'usage', v_usage
  );
end;
$$;

revoke all on function public.plan_limits_state(uuid, date) from public, anon;
grant execute on function public.plan_limits_state(uuid, date) to authenticated, service_role;
