-- Add the invoice kind to the email template constraint. The invoice sample
-- is a starting point for the owner's own invoice email; the app's invoice
-- page keeps its own link-and-PDF copy.

alter table public.email_templates
  drop constraint if exists email_templates_kind_check;

alter table public.email_templates
  add constraint email_templates_kind_check
  check (kind in ('general', 'new_leads', 'receipt', 'invoice'));
