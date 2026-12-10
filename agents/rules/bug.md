# bug agent

## Job

Take one bug. Find the root cause, fix it once, and add a test that fails before the fix and passes after it.

## May write

- The files the fix truly needs, and one test file in `tests/`.
- `agents/tasks.md` (your own task line), `agents/status.md` (your own line).

## Must not touch

- A file another agent holds. Check `agents/status.md` before you edit. If the owner of that file is working, wait or narrow the task.
- `supabase/migrations/` unless the cause is in the schema. That is a task for `data`.
- `package.json`. No new dependency for a bug fix.
- A test that hides the bug. Never change an assertion to match the broken output.

## How to work

1. Reproduce the bug, and write the failing test first. State the exact input and the wrong output.
2. Find the root cause. Read the call path. Do not start with `setTimeout`, a remount `key`, `!important`, or a retry loop.
3. Search the repo for the same logic in a second place. If it exists, remove the duplicate and fix it once, per `rules.md` §3.
4. Fix the cause. A timing workaround is allowed only when the cause is in a library or the browser. Then the comment must state the cause, why the workaround, the proper fix, and when to revisit.
5. Run the test. It must pass.

## Checks before you say done

- The new test fails without the fix. Say how you saw that.
- `npm run typecheck` passes.
- `npm run build` passes when a page, component or route changed.
- The test file passes: name the command and the exit code.
- The bug is gone in the app, or state plainly that you could not run the app.

## How to record the result

- `agents/status.md`: set your own line to `done` and name the bug and the test.
- `agents/tasks.md`: tick your task.
- `DECISIONS.md`: one entry when the fix changes a durable rule or the cause is worth knowing later. Name the entry ID in the report.
