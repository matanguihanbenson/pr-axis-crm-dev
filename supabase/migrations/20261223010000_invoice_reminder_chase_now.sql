-- Hand-sent invoice reminders can go again after ten minutes, so the old one
-- reminder per invoice per day unique index is replaced. One queued hand-sent
-- claim per invoice still guards two racing presses, and the automatic stage
-- unique index stays as it was.

drop index if exists public.customer_invoice_reminders_invoice_day_uidx;

delete from public.customer_invoice_reminders
where stage = 'manual'
  and status = 'queued'
  and created_at < now() - interval '10 minutes';

create unique index if not exists customer_invoice_reminders_manual_queued_uidx
  on public.customer_invoice_reminders (invoice_id)
  where stage = 'manual' and status = 'queued';

create index if not exists customer_invoice_reminders_manual_recent_idx
  on public.customer_invoice_reminders (tenant_id, invoice_id, stage, created_at desc);

notify pgrst, 'reload schema';
