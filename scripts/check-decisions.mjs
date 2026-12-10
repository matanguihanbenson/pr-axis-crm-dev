import { readFileSync } from "node:fs";

// Two chats write this file, so an id can be taken twice in one day. A wrong
// pointer is worse than a changed line, so a duplicate fails the check before a
// turn ends. Run it before a turn that touches DECISIONS.md.
//
// Order is reported, not fatal: the file carries two interleaved blocks from
// two chats, and sorting it needs a renumber the owner has not approved yet.
const path = "DECISIONS.md";
const lines = readFileSync(path, "utf8").split(/\r?\n/);

const problems = [];
const warnings = [];
const seen = new Map();
const entries = [];

for (const [index, line] of lines.entries()) {
  const number = index + 1;
  if (line.startsWith("ID:")) {
    const match = /^ID: D-(\d+)$/.exec(line);
    if (!match) {
      problems.push(`line ${number}: "${line}" is not in the form "ID: D-000"`);
      continue;
    }
    const id = Number(match[1]);
    if (id < 1) problems.push(`line ${number}: D-${match[1]} is not a positive id`);
    if (seen.has(id)) {
      problems.push(`line ${number}: D-${match[1]} is already used on line ${seen.get(id)}`);
    } else {
      seen.set(id, number);
    }
    entries.push({ id, number });
    continue;
  }

  if (line.startsWith("Date:")) {
    const previous = lines[index - 1] ?? "";
    if (!previous.startsWith("ID:")) {
      problems.push(`line ${number}: an entry has a Date line but no ID line above it`);
    }
  }
}

if (entries.length === 0) problems.push("no entry has an ID line");

for (let index = 1; index < entries.length; index += 1) {
  const previous = entries[index - 1];
  const current = entries[index];
  if (current.id < previous.id) {
    warnings.push(
      `line ${current.number}: D-${current.id} follows D-${previous.id}, so the file is not in id order there`,
    );
  }
}

const highest = entries.reduce((max, entry) => Math.max(max, entry.id), 0);

if (problems.length > 0) {
  process.stdout.write(`${path}: ${problems.length} problem(s)\n`);
  for (const problem of problems) process.stdout.write(`  ${problem}\n`);
  process.exit(1);
}

for (const warning of warnings) process.stdout.write(`warning: ${warning}\n`);
process.stdout.write(
  `${path}: ${entries.length} entries, highest D-${String(highest).padStart(3, "0")}, no duplicate and no missing id.\n`,
);
