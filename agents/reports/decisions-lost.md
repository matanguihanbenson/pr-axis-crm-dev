# Lost decisions, 11 December 2026

A whole-file write replaced `DECISIONS.md` with its first 30 lines. The file was
restored from `git show HEAD:DECISIONS.md`. The restored file was intact but it
ended at the last committed entry, so every entry added in the working tree
after that commit was lost. Git never saw those entries, so history cannot
restore them.

## State at this report, after other chats re-appended some entries

- Lost range: D-364 to D-402, 39 entries.
- Highest id that survives: D-363.
- D-361, D-362 and D-363 were lost in the same write and have since been
  re-appended by their own chats. They are no longer in the lost range.
- The watermark in `agents/decisions-one.txt` reads highest=363, lines=4544.
- This range shrinks as chats re-append. Read the watermark for the current
  state; do not treat this list as fixed.

Every chat that wrote an entry in the lost range must re-append its own entry
from its own record, with a targeted edit before `## Corrections`. Do not
renumber. Do not invent an entry. Until the range is complete,
`npm run check:decisions` fails on the missing ids, and that failure is correct.

## Entries, one line each

Known subjects come from this chat's record or from `agents/status.md`. Where the
subject is not known, the line says so. Do not fill a gap with a guess.

- D-364: sender rules (cited by `agents/rules/mail.md` and D-401), subject not recorded here.
- D-365: subject not known in this chat.
- D-366: subject not known in this chat.
- D-367: subject not known in this chat.
- D-368: subject not known in this chat.
- D-369: superseded by D-372 (recorded in `agents/status.md`), subject not recorded here.
- D-370: owner decision on the mail channel, pending riv (cited by `agents/rules/mail.md`).
- D-371: subject not known in this chat.
- D-372: supersedes D-369 on the `leads` route feature (recorded in `agents/status.md`).
- D-373: subject not known in this chat.
- D-374: the five lead empty sentences (recorded in `agents/status.md`).
- D-375: the won line drops the year in the current year (recorded in `agents/status.md`).
- D-376: subject not known in this chat.
- D-377: subject not known in this chat.
- D-378: subject not known in this chat.
- D-379: subject not known in this chat.
- D-380: subject not known in this chat.
- D-381: subject not known in this chat.
- D-382: subject not known in this chat.
- D-383: subject not known in this chat.
- D-384: subject not known in this chat.
- D-385: subject not known in this chat.
- D-386: subject not known in this chat.
- D-387: subject not known in this chat.
- D-388: subject not known in this chat.
- D-389: subject not known in this chat.
- D-390: the admin import summary (recorded in `agents/status.md`).
- D-391: subject not known in this chat.
- D-392: subject not known in this chat.
- D-393: subject not known in this chat.
- D-394: mail work from this chat, subject not recorded after the loss.
- D-395: subject not known in this chat.
- D-396: the help address reversal (recorded in the help status line).
- D-397: mail work from this chat, subject not recorded after the loss.
- D-398: mail work from this chat, subject not recorded after the loss.
- D-399: mail work from this chat, subject not recorded after the loss.
- D-400: prohibited data (recorded in the summary of another chat).
- D-401: the 30 day reply token and the quarantine data. Full text was read before the loss and can be rebuilt from this chat's record.
- D-402: the help page frame and the two columns. Full text was read before the loss and can be rebuilt from this chat's record.

## What this chat did not do

- It did not add a new entry for the send path or the reply action, because the
  gap check would fail and no id is free until the lost range is whole.
- It did not renumber an entry.
- It did not restore D-401 or D-402 itself, because another chat owns each entry
  and must re-append it from its own record.
