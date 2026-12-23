-- The last day a sent quote was chased. The claim compares this instant with
-- the start of the business day before a follow-up email leaves, so a quote is
-- chased at most once per day in the business's own time zone.

alter table public.quotes
  add column if not exists last_chased_at timestamptz;

notify pgrst, 'reload schema';
