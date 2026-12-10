-- The onboarding stepper's logo upload. 2 MB, PNG or JPG, public read so the
-- admin screens and the client preview can show it. Writes go through the
-- service role from the server action; no client-side write policy exists.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tenant-logos',
  'tenant-logos',
  true,
  2097152,
  array['image/png', 'image/jpeg']
)
on conflict (id) do nothing;
