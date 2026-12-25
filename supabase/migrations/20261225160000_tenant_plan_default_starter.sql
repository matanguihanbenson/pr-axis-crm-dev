-- Starter is the free plan, so it is what a new account starts on. The column
-- kept an older default of Growth, and the sign-up insert names no plan, so
-- every new account was created on a paid plan without paying. The check
-- constraint already allows all three plans; only the default was stale.

alter table public.tenants alter column plan set default 'starter';

comment on column public.tenants.plan is
  'The business plan. A new business starts on starter, the free plan.';
