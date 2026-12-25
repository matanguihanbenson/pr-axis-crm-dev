import { execFileSync } from "node:child_process";

/**
 * Checks the staged change before it is committed: no conflict markers, no
 * attribution footer, no environment file, and the author email the repo wants.
 * A clean tree or an empty stage passes, so it can run before every commit.
 */

const problems = [];

function git(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8" });
  } catch {
    return "";
  }
}

const email = git(["config", "user.email"]).trim();
if (email && email !== "mark.up1109@gmail.com") {
  problems.push(`the commit author email is ${email}; it must be mark.up1109@gmail.com`);
}

const staged = git(["diff", "--cached", "--name-only"]).trim().split("\n").filter(Boolean);
// This file names the markers and the footer it looks for, so it is not read.
const added = git(["diff", "--cached", "-U0", "--", ".", ":(exclude)scripts/check-commit.mjs"]);

for (const file of staged) {
  if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith(".env.example")) {
    problems.push(`an environment file is staged: ${file}`);
  }
}

for (const line of added.split("\n")) {
  if (!line.startsWith("+") || line.startsWith("+++")) continue;
  if (/^\+.*(<<<<<<<|>>>>>>>)/.test(line)) problems.push("a conflict marker is staged");
  if (/co-authored-by:\s*freebuff/i.test(line) || /generated with freebuff/i.test(line)) {
    problems.push("an attribution footer is staged");
  }
  if (/^\+.*\b(sk-[A-Za-z0-9]{20,}|service_role_key\s*=\s*ey[A-Za-z0-9])/.test(line)) {
    problems.push("a secret is staged");
  }
}

if (problems.length > 0) {
  process.stdout.write(`check:commit failed with ${problems.length} problem(s):\n`);
  for (const problem of problems) process.stdout.write(`  ${problem}\n`);
  process.exit(1);
}

process.stdout.write(
  `check:commit passed: ${staged.length} staged file(s), author email ${email || "not set"}.\n`,
);
