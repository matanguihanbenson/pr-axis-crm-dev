-- An activity row now names the record it is about. A webhook sends that id as
-- record_id, so the receiving tool opens the right record instead of guessing
-- from a label. Older rows keep a null id, and the Activity page and the contact
-- Timeline read the same columns as before.

alter table public.activity_log
  add column if not exists target_id uuid;

create index if not exists activity_log_target_idx
  on public.activity_log (tenant_id, target_type, target_id);

notify pgrst, 'reload schema';
