-- The stepper now records five steps: business, hours, contact, services and
-- brand. branding stays for rows written before the split.
alter table public.onboarding_progress
  drop constraint if exists onboarding_progress_step_check;

alter table public.onboarding_progress
  add constraint onboarding_progress_step_check
  check (step in ('business', 'branding', 'hours', 'contact', 'services', 'brand'));
