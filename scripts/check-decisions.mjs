import { readFileSync, writeFileSync } from "node:fs";

// Two chats write this file, so an id can be taken twice in one day. A duplicate
// or a hole makes a later pointer land on the wrong entry, so both fail here.
// Order is only warned about: the file carries two interleaved blocks from two
// chats, and sorting them needs a renumber the owner has not approved.
const path = "DECISIONS.md";
const watermarkPath = "agents/decisions-one.txt";
const text = readFileSync(path, "utf8");
const lines = text.split(/\r?\n/);
const lineCount = text.endsWith("\n") ? lines.length - 1 : lines.length;

const problems = [];
const ids = [];
const seenAt = new Map();

lines.forEach((line, index) => {
  const number = index + 1;

  if (line.startsWith("ID:")) {
    const match = /^ID: D-(\d+)$/.exec(line);
    if (!match) {
      problems.push(`line ${number}: "${line}" is not in the form "ID: D-000"`);
      return;
    }
    const id = Number(match[1]);
    if (id < 1) {
      problems.push(`line ${number}: D-${match[1]} is not a positive id`);
      return;
    }
    if (seenAt.has(id)) {
      problems.push(
        `line ${number}: D-${String(id).padStart(3, "0")} is already used on line ${seenAt.get(id)}`,
      );
      return;
    }
    seenAt.set(id, number);
    ids.push({ id, number });
    return;
  }

  if (line.startsWith("Date:") && !(lines[index - 1] ?? "").startsWith("ID:")) {
    problems.push(`line ${number}: a Date line has no ID line above it`);
  }
});

if (ids.length === 0) {
  problems.push("no line starts with \"ID: D-\", so the file has no entries");
} else {
  const highest = ids.reduce((max, entry) => Math.max(max, entry.id), 0);
  const missing = [];
  for (let id = 1; id <= highest; id += 1) {
    if (!seenAt.has(id)) missing.push(`D-${String(id).padStart(3, "0")}`);
  }
  if (missing.length > 0) {
    problems.push(`missing id(s) below the highest, D-${String(highest).padStart(3, "0")}: ${missing.join(", ")}`);
  }

  const outOfOrder = ids.filter((entry, index) => index > 0 && entry.id < ids[index - 1].id);
  if (outOfOrder.length > 0) {
    const first = outOfOrder[0];
    process.stdout.write(
      `warning: ${outOfOrder.length} entr(y/ies) follow a higher id, first at line ${first.number}: D-${String(first.id).padStart(3, "0")}\n`,
    );
  }
}

const highest = ids.length > 0 ? Math.max(...ids.map((entry) => entry.id)) : 0;

// Uncommitted entries were lost once by a whole-file write. Git cannot guard
// that. This watermark can: the file may grow, never shrink.
let watermark = { highest: 0, lines: 0 };
let watermarkError = null;
try {
  for (const row of readFileSync(watermarkPath, "utf8").split(/\r?\n/)) {
    const pair = /^(highest|lines)=(\d+)$/.exec(row.trim());
    if (pair) watermark[pair[1]] = Number(pair[2]);
  }
} catch (cause) {
  watermarkError = cause instanceof Error ? cause.message : String(cause);
}

if (watermarkError) {
  problems.push(`cannot read ${watermarkPath}: ${watermarkError}`);
}
if (highest < watermark.highest) {
  problems.push(
    `DECISIONS LOST: the highest id is D-${String(highest).padStart(3, "0")}, below the saved D-${String(watermark.highest).padStart(3, "0")}. Restore the lost entries before you continue.`,
  );
}
if (lineCount < watermark.lines) {
  problems.push(
    `DECISIONS LOST: the file has ${lineCount} lines, below the saved ${watermark.lines}. Restore the lost entries before you continue.`,
  );
}

if (problems.length > 0) {
  process.stdout.write(`${path}: ${problems.length} problem(s)\n`);
  for (const problem of problems) process.stdout.write(`  ${problem}\n`);
  process.exit(1);
}

if (highest > watermark.highest || lineCount > watermark.lines) {
  writeFileSync(
    watermarkPath,
    `highest=${Math.max(highest, watermark.highest)}\nlines=${Math.max(lineCount, watermark.lines)}\n`,
  );
}

process.stdout.write(
  `${path}: ${ids.length} entries, highest D-${String(highest).padStart(3, "0")}, no duplicate and no missing id. Watermark ${watermarkPath}: highest=${Math.max(highest, watermark.highest)} lines=${Math.max(lineCount, watermark.lines)}.\n`,
);
