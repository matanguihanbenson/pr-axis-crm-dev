# one chat, and the jobs it hands out

Decision, benny, 14 Dec 2026. The role chats stop taking new work. One chat owns
the CRM. This file says how that chat works and what it must not do.

## 1. The model

1. **OC1.** One chat is the owner of the repository. It holds the tree, the
   checks and the commits. It is the only writer that commits.
2. **OC2.** Each job is handed to one subagent. A job is one piece of work with
   one purpose, small enough to finish and check in one pass.
3. **OC3.** The owner writes the brief before the subagent starts. A subagent
   never guesses what it may touch.
4. **OC4.** The owner reads what comes back, runs the checks itself, and commits
   only the paths that job wrote.
5. **OC5.** If the owner has no subagent tool in a session, it does the job
   itself under the same brief and rules. It says so and never pretends to
   delegate.

## 2. The brief

Every brief carries these six parts, in this order:

1. **What to make.** One paragraph. The result, not the steps.
2. **The files it may touch.** Exact paths. A path not on the list is a stop.
3. **What done looks like.** The behaviour a person can see, and the test that
   proves it, with the words that must appear.
4. **The checks.** The exact commands, and which one proves this job.
5. **What it must not touch.** The other agents' files, the specs, the
   decisions file, the pricing keys, and any path another job holds.
6. **The report.** What changed, what the test proves, how it was proved to
   fail first, the check results, and any file that stopped it.

## 3. One writer per file

1. **OC6.** One file has one writer at a time. The owner keeps the list of files
   a job holds until that job is committed.
2. **OC7.** A job that needs a file another job holds stops and reports the path
   and the reason. It does not edit the file, and it does not copy the code into
   a second place.
3. **OC8.** A job that finds half-done work in another chat's file leaves it
   alone. It does not revert, delete or tidy it.
4. **OC9.** The owner commits with the paths named, never a bare commit:
   `git commit -F - -- <paths>`. Other work may sit staged in the index, and a
   bare commit sweeps it.
5. **OC10.** Right before every commit the owner runs
   `git diff --cached --name-only` and unstages anything it did not write with
   `git restore --staged <paths>`.

## 4. The checks

1. **OC11.** A job is done when `npm test`, `npm run typecheck`,
   `npm run test:rls`, `node scripts/check-tenant-scope.mjs`,
   `npm run check:ai-input`, `npm run check:prohibited`, `npm run check:help`
   and `npm run check:decisions` pass, or the owner says which one failed and
   which file that failure belongs to.
2. **OC12.** `npm test` runs every file in `tests/` in its own process through
   `scripts/test-all.mjs`, and it loads `.env.local`. The mail tests need it:
   they import `bun:test`, so `node --test` cannot run them.
3. **OC13.** A check that fails on another job's file is reported, not fixed
   here. The owner names the file and what it breaks.

## 5. What the owner never does

- Never commits another job's files, even to "get the tree clean".
- Never reverts, deletes or reformats another job's half-done work.
- Never takes a shortcut that weakens a security or tenant check.
- Never changes a price key or a price.
- Never marks its own call as ratified by riv.

## 6. The deploy list

These migrations are on the owner's list to run before a deploy, in filename
order. A database that has none of them needs all of them, oldest first.

- `20261210000800`
- `20261210000900`
- `20261211000100` to `20261211000900` (in order)
- `20261211000600` (listed again because the mail work reads it)
- `20261211001100`
- `20261211001200`
- `20261211001300`
- `20261211001400`
- `20261213000000`

A migration on this list that is not in the repository is a defect of the job
that wrote it, and the owner reports it instead of writing the file again.
