import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";

/**
 * Decision D-393 keeps healthcare out of the product, and D-392 keeps client
 * records out of support. This check is the gate behind both:
 *
 * 1. no health word in the client copy or the seed data;
 * 2. no health trade offered as a niche, a module or a signup choice;
 * 3. no Business Associate Agreement promise anywhere in the copy;
 * 4. no key value committed outside `.env*`, and no `service_role` key in a
 *    client component.
 *
 * It reads the working tree, so the same task that writes the word fails here.
 * A true sentence stays only through ALLOWLIST, with its exact words and a
 * reason. An entry that matches nothing fails the check, so the list cannot
 * grow quietly.
 */

/** One entry per allowed match. `words` is the exact text on the line. */
export const ALLOWLIST = [
  // No entry today. The tree is clean.
];

const COPY_ROOTS = [
  "lib/guides-content.ts",
  "app/(public)",
  "app/(client)",
  "app/signup",
  "app/(auth)",
  "app/onboarding",
  "app/page.tsx",
];

/** A promise of a BAA or of HIPAA compliance is read in the components too. */
const PROMISE_ROOTS = [...COPY_ROOTS, "components"];

const SEED_ROOTS = ["lib", "supabase"];

const HEALTH_WORDS = [
  ["patient", /\bpatients?\b/i],
  ["medical record", /\bmedical records?\b/i],
  ["diagnosis", /\bdiagnos(?:is|es)\b/i],
  ["prescription", /\bprescriptions?\b/i],
  ["HIPAA", /\bHIPAA\b/i],
  ["BAA", /\bBAA\b/i],
  ["clinical", /\bclinical(?:ly)?\b/i],
  ["clinic", /\bclinics?\b/i],
  ["doctor's notes", /\bdoctor['\u2019]s notes?\b/i],
  ["treatment plan", /\btreatment plans?\b/i],
];

const PROMISE_WORDS = [
  ["BAA", /\bBAA\b/i],
  ["business associate", /\bbusiness associates?\b/i],
  ["HIPAA compliant", /\bHIPAA[\s-]+compliant\b/i],
  ["we are compliant", /\bwe are compliant\b/i],
];

/** A trade named in a short quoted choice is an offered niche, not prose. */
const TRADE_WORDS = /\b(health|dental|therap(?:y|ist|ies)|medical|clinics?)\b/i;
const CHOICE_FILES = [
  "lib/modules.ts",
  "lib/niches.ts",
  "lib/onboarding-tenant-defaults.ts",
  "lib/onboarding-fields.ts",
];

const SECRET_PATTERNS = [
  ["a Stripe live key", /\bsk_live_[A-Za-z0-9]{8,}/],
  ["a Resend key", /\bre_[A-Za-z0-9]{20,}/],
  ["a GitHub token", /\bghp_[A-Za-z0-9]{20,}/],
  ["a Slack token", /\bxoxb-[A-Za-z0-9-]{12,}/],
  [
    "a Supabase service key",
    /\bSUPABASE_SERVICE[A-Z_]*\s*[:=]\s*["']?[A-Za-z0-9._-]{20,}/,
  ],
];

const SECRET_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".js",
  ".jsx",
  ".json",
  ".md",
  ".sql",
  ".css",
  ".yml",
  ".yaml",
  ".toml",
  ".txt",
  ".sh",
  ".ps1",
  ".html",
]);

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  ".claude",
  ".agents",
  ".freebuff",
]);

const SELF = "scripts/check-prohibited.mjs";

const findings = [];
const notes = [];

function toPosix(path) {
  return path.split(sep).join("/");
}

function walk(directory) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      found.push(...walk(path));
    } else if (entry.isFile()) {
      found.push(path);
    }
  }
  return found;
}

function expand(root) {
  let stats;
  try {
    stats = statSync(root);
  } catch {
    return [];
  }
  if (stats.isFile()) return [root];
  return walk(root);
}

function copyFiles() {
  const paths = COPY_ROOTS.flatMap(expand);
  for (const root of SEED_ROOTS) {
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.name.startsWith("seed")) continue;
      const path = join(root, entry.name);
      if (entry.isDirectory()) paths.push(...walk(path));
      else paths.push(path);
    }
  }
  return [...new Set(paths.map(toPosix))];
}

function report(path, number, kind, words) {
  const line = readFileSync(path, "utf8").split(/\r?\n/)[number - 1] ?? "";
  findings.push({ file: path, line: number, kind, words, text: line });
}

function scanWords(paths, rules, kind) {
  for (const path of paths) {
    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    text.split(/\r?\n/).forEach((line, index) => {
      for (const [name, pattern] of rules) {
        if (pattern.test(line)) report(path, index + 1, kind, name);
      }
    });
  }
}

function scanChoices() {
  const paths = CHOICE_FILES.flatMap(expand);
  let lib;
  try {
    lib = readdirSync("lib");
  } catch {
    lib = [];
  }
  for (const name of lib) {
    if (name.startsWith("niches") && name.endsWith(".ts")) paths.push(join("lib", name));
  }
  for (const path of [...new Set(paths.map(toPosix))]) {
    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    text.split(/\r?\n/).forEach((line, index) => {
      for (const match of line.matchAll(/"([^"\n]{1,40})"|'([^'\n]{1,40})'/g)) {
        const choice = match[1] ?? match[2] ?? "";
        if (TRADE_WORDS.test(choice)) {
          report(path, index + 1, "a health trade offered as a choice", choice.trim());
        }
      }
    });
  }
}

function scanSecrets() {
  for (const path of walk(".").map((entry) => toPosix(entry).replace(/^\.\//, ""))) {
    if (path === SELF) continue;
    if (path === "DECISIONS.md") continue;
    if (path.startsWith("agents/")) continue;
    if (path.includes("/fixtures/") || path.startsWith("fixtures/")) continue;
    if (basename(path).startsWith(".env")) continue;
    if (!SECRET_EXTENSIONS.has(`.${path.split(".").pop()}`)) continue;

    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue;
    }

    text.split(/\r?\n/).forEach((line, index) => {
      for (const [name, pattern] of SECRET_PATTERNS) {
        if (pattern.test(line)) report(path, index + 1, "a secret outside .env", name);
      }
    });

    if (/^\s*["']use client["']/m.test(text.slice(0, 400)) && /service_role|SERVICE_ROLE/.test(text)) {
      const lines = text.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/service_role|SERVICE_ROLE/.test(line)) {
          report(path, index + 1, "a service_role key in a client component", "service_role");
        }
      });
    }
  }
}

const usedAllowlist = new Set();

function allowlisted(finding) {
  return ALLOWLIST.some((entry, index) => {
    if (entry.file !== finding.file) return false;
    if (!finding.text.includes(entry.words)) return false;
    usedAllowlist.add(index);
    return true;
  });
}

for (const root of COPY_ROOTS) {
  if (expand(root).length === 0) notes.push(`${root}: not in the tree, skipped`);
}

const copy = copyFiles();
scanWords(copy, HEALTH_WORDS, "a health word in the copy");
scanWords(PROMISE_ROOTS.flatMap(expand).map(toPosix), PROMISE_WORDS, "a Business Associate Agreement promise");
scanChoices();
scanSecrets();

const unique = [];
const seen = new Set();
for (const finding of findings) {
  const key = `${finding.file}:${finding.line}:${finding.words}`;
  if (seen.has(key)) continue;
  seen.add(key);
  if (allowlisted(finding)) continue;
  unique.push(finding);
}

const problems = [];
for (const entry of ALLOWLIST) {
  if (!entry.reason || entry.reason.trim().length < 20) {
    problems.push(`the allowlist entry for ${entry.file} has no real reason`);
  }
}
for (const [index, entry] of ALLOWLIST.entries()) {
  if (!usedAllowlist.has(index)) {
    problems.push(`the allowlist entry for ${entry.file} with "${entry.words}" matches nothing; delete it`);
  }
}

if (unique.length > 0) {
  process.stdout.write(`check:prohibited failed with ${unique.length} finding(s):\n`);
  for (const finding of unique) {
    process.stdout.write(`  ${finding.file}:${finding.line}: ${finding.kind}: "${finding.words}"\n`);
  }
  process.exit(1);
}

if (problems.length > 0) {
  process.stdout.write(`check:prohibited failed with ${problems.length} allowlist problem(s):\n`);
  for (const problem of problems) process.stdout.write(`  ${problem}\n`);
  process.exit(1);
}

for (const note of notes) process.stdout.write(`  ${note}\n`);
process.stdout.write(
  `check:prohibited passed: ${copy.length} copy file(s) read, 0 health word, 0 health trade, 0 BAA promise, 0 secret. Allowlist: ${usedAllowlist.size} of ${ALLOWLIST.length} entry(s) used.\n`,
);
