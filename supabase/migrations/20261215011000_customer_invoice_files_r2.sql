-- Move invoice files from Supabase Storage to Cloudflare R2. The old migration
-- 20261215009000 is already applied in dev, so this later migration drops its
-- bucket policy and empty bucket, and records which storage each row uses.

alter table public.customer_invoice_files
  add column if not exists storage_backend text;

update public.customer_invoice_files
  set storage_backend = 'supabase'
  where storage_backend is null;

alter table public.customer_invoice_files
  alter column storage_backend set default 'r2';

alter table public.customer_invoice_files
  alter column storage_backend set not null;

alter table public.customer_invoice_files
  drop constraint if exists customer_invoice_files_storage_backend_check;

alter table public.customer_invoice_files
  add constraint customer_invoice_files_storage_backend_check
  check (storage_backend in ('r2', 'supabase'));

drop policy if exists invoice_files_tenant_read on storage.objects;

notify pgrst, 'reload schema';
