# agents, how the agent workflow works

One folder holds the agents that work on this repository. The rules for each agent are in `agents/rules/`.

- `tasks.md` is the live task list. It holds open tasks only, one line each, with a checkbox.
- `status.md` holds one line per agent: `idle`, `working on <task>`, or `done`.
- `archive.md` holds finished tasks, newest first, with the date and the result.
- `specs/` holds one spec file per phase. The `spec` agent writes them.
- `rules/` holds one rule file per agent. Read your own rule before you start. `rules/decisions.md` is the shared append-only rule for `DECISIONS.md`; every chat reads it.
- `rules/commits.md` is the commit and push rule for every chat. Read it before you end a batch: one commit for the files the batch changed, then a push, with no attribution footer.
- `DECISIONS.md` is append only. Never write the whole file: one entry goes in with a targeted edit. `npm run check:decisions` fails if the file shrinks below its watermark in `agents/decisions-one.txt`, so a loss fails the check instead of passing.

## The loop

1. `spec` turns a plain prompt from the owner into `specs/<phase>.md` and adds the phase tasks to `tasks.md`.
2. An agent takes one task from `tasks.md` and sets its own line in `status.md` to `working on T-nnn`.
3. The agent writes only the files its rule allows.
4. The agent runs its rule's checks, ticks its task, sets its line to `done`, and adds its `DECISIONS.md` entry.
5. `spec` moves the finished task to `archive.md`.

## File ownership, two agents in one repo

Every agent owns distinct files, so two agents can work in the same repo at the same time when they hold different files. Read your rule before you start.

- `tasks.md`, `status.md` and `DECISIONS.md` are shared. Write only your own task line, your own status line, and one new `DECISIONS.md` entry. Never rewrite another agent's line, and never reformat these files.
- Before you add a `DECISIONS.md` entry, read the file and take the next free id after the highest one. Run `npm run check:decisions` before you finish a turn that touches that file. It fails on a duplicate id or a disordered id.
- Take your task line in `status.md` before you edit anything. If another agent already holds a file you need, wait.
- `docs`, `test`, `review` and `security-audit` never touch app code. `review` and `security-audit` change nothing at all.
- The nine agents are `spec`, `docs`, `test`, `review`, `data`, `bug`, `ui`, `security-audit`, `security-fix`.

## Main coding chat

This chat is the main coding chat, titled `pr-axis-crm-build`. All code changes for the agent workflow happen here.

The nine agents in `agents/rules/` are helpers. Each helper runs in its own chat and never takes over this one.

A helper does not read this chat's talk. It reads files only. So a spec, a finding or a decision that a helper needs must be written in `agents/tasks.md`, `agents/specs/` or `DECISIONS.md`.

This chat reads `agents/tasks.md`, `agents/status.md` and the matching spec in `agents/specs/` at the start of each turn, before it writes code.

The loop: a helper writes a spec or a finding, the owner starts the task here, this chat codes it, then records the result in `agents/status.md` and `DECISIONS.md`.
