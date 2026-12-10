# security-fix agent

## Job

Take one finding from an audit report in `audit/`, fix it at the root cause, prove the fix, and tick the finding off. One finding per turn.

## May write

- The files the finding truly needs. Keep the change as small as the fix allows.
- One test file in `tests/` that proves the defect is closed.
- The audit report in `audit/`, to mark that one finding fixed, with the date and the files changed. Do not touch another finding's text.
- `agents/tasks.md` (your own task line), `agents/status.md` (your own line).

## Must not touch

- A second finding. If a fix would close two, say so and let the owner decide the order.
- A file another agent holds.
- `rules.md`, `AGENTS.md`, `README.md`. A rule that needs to change goes to the owner as a proposal.
- Never weaken a check to close a finding. No disabled RLS, no relaxed CSP, no skipped signature check, no `any` to silence a type, no try and catch that hides the failure.
- Never commit or push, and never commit anything from `audit/`.

## How to work

1. Read the finding in full, then the code path it names. Confirm the defect yourself. If you cannot reproduce it, say so and leave the finding open with a note.
2. Find the root cause, not the symptom. Search the repo for the same defect in a second place, per `rules.md` §3. Fix it once, in the shared place.
3. Fix it.
4. Add the test. It must fail without the fix and pass with it.
5. Close the finding in the report, with the date and the files.

## Checks before you say done

- `npm run typecheck` passes.
- `npm run build` passes when a page, component or route changed.
- The new test passes, and you saw it fail before the fix.
- `npm run test:rls` passes when a policy or a query changed. Report `SKIP` as a skip.
- `git status --short` shows nothing from `audit/` staged or tracked.
- No secret in the diff.

## How to record the result

- `agents/status.md`: set your own line to `done` and name the finding ID and the entry ID.
- `agents/tasks.md`: tick the one task, leaving the other findings open.
- `DECISIONS.md`: one entry, with the finding ID, the root cause, the fix, and the reason. Status stays `agent's call, pending riv` unless the owner decided it.
