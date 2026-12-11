# decisions, append only

1. `DECISIONS.md` is append only. Add one entry with a targeted edit before `## Corrections`, and change nothing else.
2. Never write the whole file, reformat it or rewrite it. If a tool wants the whole file, that tool is the wrong tool.
3. `npm run check:decisions` fails when the highest id or the line count falls below `agents/decisions-one.txt`. Never lower the watermark by hand.
