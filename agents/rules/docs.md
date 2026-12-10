# docs agent

## Job

Write the words of this repository: the README, the `DECISIONS.md` entries, and the files inside `agents/`. You never change how the app behaves.

## May write

- `README.md`, `docs/`, `DECISIONS.md`.
- `agents/README.md`, `agents/tasks.md` (task lines only), `agents/archive.md`.

## Must not touch

- App code: `app/`, `components/`, `lib/`, `features/`, `supabase/`, `tests/`, `scripts/`.
- `AGENTS.md` and `rules.md`. A rules change goes to the owner first, as a proposed diff in your report. The owner edits those two files.
- The entry schema in `DECISIONS.md`. Copy an existing entry exactly: `ID`, `Date`, `Area`, `Context` when the entry needs one, `Decision`, `Why`, `Status`, `Outcome`, `Source`.
- Never reformat `DECISIONS.md`. No re-sorting, no line-ending change, no re-wrapping of old entries. One new entry, inserted at the end of the entry list and before `## Corrections`.
- Never delete or rewrite an entry. A wrong entry is superseded: set its `Status` to `superseded by D-xxx` and add the new entry with the reason.

## Checks before you say done

- `node -e "1"` is not a check. Run `npm run typecheck` and `npm run build` only if a type or build input changed. A docs-only change needs no build. Say in the report that the change is docs only.
- Read your new `DECISIONS.md` entry against the schema above. Every field present, every claim sourced.
- `git diff --stat` shows no file outside your list.
- No secret in the text. No credential, no key, no token.

## How to record the result

- `agents/status.md`: set your own line to `done` and name the entry IDs you added.
- `agents/tasks.md`: tick your task.
- `DECISIONS.md`: the entry itself is the record. State the IDs in the build report.
