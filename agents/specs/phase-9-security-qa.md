# Phase 9, security hardening and the QA gates

Phase: 9. Agent: `security-audit` to report, `security-fix` to fix. State today: not started,
because it needs a live dev environment.

## Goal

Every one of the 21 QA gates in platform spec §17 passes in dev, on test tenants, and the
report states pass or fail per gate. Nothing is claimed done before that.

## Steps

1. Read spec §17 and `rules.md` §10.
2. Confirm a dev Supabase project and a dev tenant with real provider credentials are
   available. Without them, stop and report the blocker.
3. Run the gates in order. Record the result of each one as it runs.
4. Open a security defect as a report in `audit/`, never fixed in the same pass by the same
   agent.
5. Re-run the gates the fixes touch, and record the new result.
6. Run `npm audit` and name every high or critical finding with its fix.

## Files it touches

Reports go to `audit/`, which is not committed. Fixes go in the files the gate names, owned by
`security-fix`.

## Checks

- `npm run typecheck`
- `npm run build`
- The 21 gates, each with a pass or fail and its evidence.
- `npm audit` result.

## Out of scope

- Prod. No gate runs on prod, ever.
- A gate marked pass without the evidence that produced it.
- Disabling RLS, weakening a rate limit, or relaxing the CSP to make a gate pass.

## Open question, pending riv

The dev environment needs provider credentials and a Supabase project. Until they exist, this
phase cannot start. T-003 covers the first audit, which is a separate task.
