import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * AI-input gate. Untrusted content must not reach a place where the app acts on
 * it (a recipient, a role, a status, a command, a SQL string, a fetched URL, an
 * executed template) and must not reach HTML, a log or a prompt unescaped.
 *
 * A text scan cannot follow data flow. It catches a direct use of a name that
 * looks like content. A pass is not a proof; the gaps are printed below.
 *
 * Run: npm run check:ai-input
 */

const ROOT = process.cwd();
const SKIP_DIRS = new Set([
  ".git",
  ".next",
  "node_modules",
  "public",
  "coverage",
  "dist",
  "build",
  ".vercel",
  "audit",
]);
const CODE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const SELF = "scripts/check-ai-input.mjs";

// A name that reads as content a person or a stranger wrote. The pattern is
// deliberately narrow: `email` and `name` alone are not here, because a stored,
// validated address is the app's own data. `payload.` and `mail.` are.
const SOURCE =
  /\b(?:mail|email|inbound|message|msg)\.(?:body(?:_text|_html)?|subject|sender(?:_name)?|from|forward(?:ed)?|html|text)\b|\b(?:body_text|body_html|senderName|transcript|ocrText|fileContent|toolResult|tool_result|observation|pageContent|fetchedText|draftText)\b|\bpayload\.(?:body|subject|sender|from|text|content|message|html|to|role|status|url|name)\b/i;

const NOT_PROVEN = [
  "cross-file data flow and a rename: `const x = mail.body_text` then `to: x`",
  "a value built at run time from several strings, or encoded before use",
  "a log or prompt built over several lines, or through a helper",
  "whether a screen follows an instruction when it renders it as text",
  "a tool result or model output that is not in the tree, and any agent call",
  "files in .next, node_modules, public and binary assets",
  "a library API this scan does not name",
];

const findings = [];
const scanned = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name));
      continue;
    }
    if (!CODE.test(entry.name)) continue;
    const path = join(dir, entry.name);
    const relativePath = relative(ROOT, path).replaceAll("\\", "/");
    if (relativePath === SELF) continue;
    const text = readFileSync(path, "utf8");
    scanned.push(relativePath);
    scan(relativePath, text);
  }
}

function report(path, line, kind, detail) {
  findings.push({ path, line, kind, detail });
}

function scan(path, text) {
  const lines = text.split(/\r?\n/);
  const seen = new Set();

  const add = (index, kind, detail) => {
    const key = `${index}:${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    report(path, index + 1, kind, detail);
  };

  // A SQL string can span lines, so this one runs over the whole file and maps
  // the match back to its line.
  const sqlPattern = /(?:sql|unsafe|query)\s*`[^`]*\$\{([^}]+)\}[^`]*`/g;
  for (const match of text.matchAll(sqlPattern)) {
    if (!SOURCE.test(match[1])) continue;
    const line = text.slice(0, match.index).split(/\r?\n/).length;
    add(line - 1, "SQL string", match[1].trim());
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const window = `${line}\n${lines[index + 1] ?? ""}\n${lines[index + 2] ?? ""}`;

    if (!SOURCE.test(line) && !SOURCE.test(window)) continue;

    const recipient = line.match(/(?:^|[,{]\s*)(?:to|cc|bcc|replyTo|reply_to|from)\s*:\s*([^,}]+)/);
    if (recipient && SOURCE.test(recipient[1]) && !/\bdetail\s*:/.test(line)) {
      add(index, "recipient", line.trim());
    }

    const role = line.match(/(?:^|[,{]\s*)(?:role|status|state)\s*:\s*([^,}]+)/);
    const roleEq = line.match(/\.(?:eq|neq|in)\(\s*["'](?:role|status|state)["']\s*,\s*([^)]+)/);
    if ((role && SOURCE.test(role[1])) || (roleEq && SOURCE.test(roleEq[1]))) {
      add(index, "role or status", line.trim());
    }

    if (/\b(?:exec|execSync|spawn|spawnSync|eval)\s*\(|new\s+Function\s*\(/.test(line) && SOURCE.test(line)) {
      add(index, "command", line.trim());
    }

    if (/\bfetch\s*\(/.test(line) && SOURCE.test(line)) {
      add(index, "fetched URL", line.trim());
    }

    const attribute = line.match(/\b(?:href|src)\s*=\s*\{([^}]*)\}/);
    if (
      (/dangerouslySetInnerHTML|\.innerHTML\s*=/.test(line) && SOURCE.test(line)) ||
      (attribute && SOURCE.test(attribute[1]))
    ) {
      add(index, "rendered HTML or link", line.trim());
    }

    if (/console\.(?:log|error|warn|info)\s*\(/.test(line) && SOURCE.test(line)) {
      add(index, "log", line.trim());
    }

    if (/\bprompt\s*=/.test(line) && /`[^`]*\$\{/.test(line) && SOURCE.test(line)) {
      add(index, "prompt", line.trim());
    }

    if (/\b(?:compile|renderTemplate|Handlebars|Mustache)\s*\(/.test(line) && SOURCE.test(line)) {
      add(index, "executed template", line.trim());
    }
  }
}

walk(ROOT);

console.log(`ai-input: ${scanned.length} source file(s) scanned, ${findings.length} finding(s).`);
for (const finding of findings) {
  console.log(`${finding.path}:${finding.line}: ${finding.kind}: ${finding.detail}`);
}
console.log("not proven by this text scan:");
for (const gap of NOT_PROVEN) console.log(`- ${gap}`);
console.log(findings.length === 0 ? "RESULT PASS" : `RESULT FAIL (${findings.length})`);
process.exit(findings.length === 0 ? 0 : 1);
