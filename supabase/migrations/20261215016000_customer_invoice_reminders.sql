-- Late invoice reminders. Manual reminders are claimed with a unique row per
-- invoice and day. Automatic reminders are queued by a pg_cron database job
-- with one unique row per invoice and stage, so a second run changes nothing.

create table public.customer_invoice_reminder_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  mode text not null default 'off' check (mode in ('off', 'remind', 'auto_3_days')),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger customer_invoice_reminder_settings_set_updated_at
before update on public.customer_invoice_reminder_settings
for each row execute function public.set_updated_at();

create table public.customer_invoice_reminders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_id uuid not null references public.customer_invoices (id) on delete cascade,
  stage text not null check (stage in ('manual', 'auto_3_days')),
  reminder_day date not null,
  to_email text not null check (length(btrim(to_email)) between 3 and 320),
  status text not null default 'queued' check (status in ('queued', 'sent', 'skipped')),
  sent_at timestamptz,
  message_id uuid references public.messages (id) on delete set null,
  last_error text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index customer_invoice_reminders_tenant_idx
  on public.customer_invoice_reminders (tenant_id);
create index customer_invoice_reminders_invoice_idx
  on public.customer_invoice_reminders (invoice_id, sent_at desc);
create index customer_invoice_reminders_queue_idx
  on public.customer_invoice_reminders (status, created_at)
  where stage = 'auto_3_days';

create unique index customer_invoice_reminders_invoice_day_uidx
  on public.customer_invoice_reminders (invoice_id, reminder_day);
create unique index customer_invoice_reminders_auto_stage_uidx
  on public.customer_invoice_reminders (invoice_id)
  where stage = 'auto_3_days';

alter table public.customer_invoice_reminder_settings enable row level security;
alter table public.customer_invoice_reminders enable row level security;

drop policy if exists customer_invoice_reminder_settings_tenant_select
  on public.customer_invoice_reminder_settings;
create policy customer_invoice_reminder_settings_tenant_select
  on public.customer_invoice_reminder_settings
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

drop policy if exists customer_invoice_reminders_tenant_select
  on public.customer_invoice_reminders;
create policy customer_invoice_reminders_tenant_select
  on public.customer_invoice_reminders
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.customer_invoice_reminder_settings from public, anon, authenticated;
revoke all on public.customer_invoice_reminders from public, anon, authenticated;
grant select on public.customer_invoice_reminder_settings to authenticated;
grant select on public.customer_invoice_reminders to authenticated;
grant all on public.customer_invoice_reminder_settings to service_role;
grant all on public.customer_invoice_reminders to service_role;

create or replace function public.set_customer_invoice_reminder_mode(
  p_tenant uuid,
  p_mode text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := public.app_current_tenant_id();
begin
  if v_tenant is null or v_tenant is distinct from p_tenant then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if public.app_current_role() is distinct from 'client_admin' then
    raise exception 'CRM_UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_mode not in ('off', 'remind', 'auto_3_days') then
    raise exception 'CRM_VALIDATION_FAILED: that reminder setting is not valid'
      using errcode = '22023';
  end if;

  if p_mode = 'off' then
    delete from public.customer_invoice_reminder_settings
    where tenant_id = v_tenant;
  else
    insert into public.customer_invoice_reminder_settings (tenant_id, mode, updated_by)
    values (v_tenant, p_mode, auth.uid())
    on conflict (tenant_id) do update
      set mode = excluded.mode,
          updated_by = excluded.updated_by;
  end if;

  return true;
end;
$$;

-- The database schedule looks for sent invoices past their due day with money
-- still owed, in active businesses whose reminder mode is auto_3_days. The
-- unique auto stage index turns a second run for the same invoice into a no-op.
create or replace function public.queue_due_customer_invoice_reminders(
  p_today date default current_date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  insert into public.customer_invoice_reminders (
    tenant_id, invoice_id, stage, reminder_day, to_email, status
  )
  select
    i.tenant_id,
    i.id,
    'auto_3_days',
    greatest(i.due_date + 3, coalesce(p_today, current_date)),
    btrim(c.email),
    'queued'
  from public.customer_invoices i
  join public.tenants t
    on t.id = i.tenant_id
   and t.deleted_at is null
   and t.status = 'active'
  join public.customer_invoice_reminder_settings s
    on s.tenant_id = i.tenant_id
   and s.mode = 'auto_3_days'
  join public.contacts c
    on c.id = i.contact_id
   and c.tenant_id = i.tenant_id
   and c.deleted_at is null
  where i.state = 'sent'
    and i.due_date + 3 <= coalesce(p_today, current_date)
    and c.email is not null
    and length(btrim(c.email)) >= 3
    and i.total_cents - coalesce((
      select sum(p.amount_cents)
      from public.customer_invoice_payments p
      where p.invoice_id = i.id and p.tenant_id = i.tenant_id
    ), 0) > 0
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.set_customer_invoice_reminder_mode(uuid, text)
  from public, anon;
grant execute on function public.set_customer_invoice_reminder_mode(uuid, text)
  to authenticated, service_role;

revoke all on function public.queue_due_customer_invoice_reminders(date)
  from public, anon, authenticated;
grant execute on function public.queue_due_customer_invoice_reminders(date)
  to service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'queue-customer-invoice-reminders';

select cron.schedule(
  'queue-customer-invoice-reminders',
  '15 * * * *',
  'select public.queue_due_customer_invoice_reminders()'
);

notify pgrst, 'reload schema';
