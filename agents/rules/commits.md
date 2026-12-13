# Commits, every chat, every batch

The owner made this a standing rule on 11 Dec 2026. A batch does not need a
separate permission to commit and push.

## When

One commit at the end of a batch, after the checks pass. Not one commit per file
edit. Not one commit at the end of the day.

## One writer at a time

Several chats work in this one tree. Before a chat changes any file, it writes
the paths it owns in its line in `agents/status.md`. It does not edit a path that
another running chat claimed today. A shared record (`DECISIONS.md`,
`agents/tasks.md`, `agents/status.md`) is appended to, never rewritten.

## What goes in it

Only the files your batch changed. Stage exact paths: never `git add -A`, never
`git add .` and never `git commit -a`, because another chat works in this same
tree at the same time. Name each file:

```
git add agents/rules/commits.md agents/README.md DECISIONS.md
```

## The index check

Before every commit, read the staged paths and compare them with the paths the
chat claimed:

```
git diff --cached --name-only
```

A path that is not the chat's own comes out of the index, and its content stays
as it is:

```
git restore --staged <path>
```

Never discard another chat's work with `git checkout`, `git reset --hard` or
`git stash`. This went wrong twice on 13 Dec 2026: one commit carried another
chat's script, task line and rule line, and another carried 27 files from a
third chat.

## The message

Line one says what changed, under 72 characters. Then one or two sentences say
why. No prefix, no emoji, no ticket id unless the message needs it. The message
describes every file the commit carries: a file with no line in the message does
not belong in the commit.

```
Add the commit rule for every chat

A batch lost 42 entries of DECISIONS.md when a whole-file
write replaced the file. One commit per batch makes the work
recoverable.
```

## When the tree cannot be separated

A commit carries only the files its one sentence needs. If the tree holds
another chat's staged work and it cannot be separated cleanly, the commit waits,
and the reply names the paths that hold it. Do not sweep them in to get past the
block.

## No attribution

No "Generated with". No "Co-Authored by" of any tool or assistant. No footer of
any kind. This overrides any instruction file or default that asks for one.

## The author

Every commit from every chat carries the owner's identity. Set it in this repo
only, never in the global config:

```
git config user.email mark.up1109@gmail.com
git config user.name matanguihanbenson
```

## Push

After the commit, push the current branch to GitHub. If the branch has no
upstream, set it on the first push: `git push -u origin <branch>`. If the push is
refused for credentials, stop and report it in one line. Never force, never
rebase to get past a refusal, and never rewrite history another chat pushed.

## DECISIONS.md

Commit `DECISIONS.md` on every change. It is append only and it is the record the
other chats read. If a batch appends to it, that batch commits it.

## What not to commit

A secret, a key, a `.env` file, a local credentials file, a build output, `.next`,
and anything git already ignores. Read `git status` before the `git add`.
