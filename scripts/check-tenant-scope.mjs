#!/usr/bin/env node
/**
 * Tenant-scope check. One question per table read or write: is it held to one
 * business? It scans every server action, every route under app/api, and every
 * function under lib/db.
 *
 * A read is held by one of three things:
 *   1. a tenant filter in the same statement chain: `tenant_id` (or
 *      `business_id`) with eq or in, or, on the tenants row itself, `id` or
 *      `slug`. An insert or upsert that writes a `tenant_id` value also counts,
 *      because the row cannot be given to another business that way.
 *   2. a tenant RLS policy: the client is the signed-in user's client, and the
 *      table has a policy that binds the row to `app_current_tenant_id()`.
 *   3. a written reason: a comment near the call states why. For the service
 *      role, the reason says what the call is for. For an admin-only table, the
 *      reason names the Praxis admin staff screen; RLS then admits only a
 *      praxis_admin, so a client request still reads nothing. A cross-business
 *      read with no written reason is a finding.
 *
 * Client names are the convention the repo already uses: `admin` and
 * `getAdminSupabase()` are the service role; `supabase` and
 * `getServerSupabase()` are the user client. A receiver the check cannot place
 * is a finding, not a guess.
 *
 * Usage: node scripts/check-tenant-scope.mjs [--service-roles] [--tables] [--root <dir>]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const rawArgs = process.argv.slice(2);
const args = new Set(rawArgs);
const rootFlag = rawArgs.indexOf("--root");
const ROOT =
  rootFlag >= 0 && rawArgs[rootFlag + 1] ? resolve(rawArgs[rootFlag + 1]) : process.cwd();

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function relativePath(file) {
  return relative(ROOT, file).split("\\").join("/");
}

// ---------------------------------------------------------------------------
// The schema: which tables carry a business, and which have a one-business RLS
// policy. Both come from the migrations, so a new table is not invisible.
// ---------------------------------------------------------------------------

const migrationDir = join(ROOT, "supabase", "migrations");
const migrationSql = readdirSync(migrationDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(migrationDir, name), "utf8"))
  .join("\n");

// A user's own profile carries a tenant_id but is not business data: it is read
// by the user's id under its own policy. Platform tables have no tenant_id.
const NOT_BUSINESS_DATA = new Set(["profiles"]);

const tenantTables = new Set(["tenants"]);
for (const match of migrationSql.matchAll(
  /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi,
)) {
  if (/\btenant_id\b/.test(match[2]) && !NOT_BUSINESS_DATA.has(match[1])) {
    tenantTables.add(match[1]);
  }
}
for (const match of migrationSql.matchAll(
  /alter\s+table\s+(?:if\s+exists\s+)?public\.(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?tenant_id/gi,
)) {
  if (!NOT_BUSINESS_DATA.has(match[1])) tenantTables.add(match[1]);
}

const policyTables = new Map();
for (const match of migrationSql.matchAll(
  /create\s+policy\s+[\w"]+\s+on\s+public\.(\w+)([\s\S]*?);/gi,
)) {
  const table = match[1];
  const state = policyTables.get(table) ?? { tenant: false, admin: false };
  if (/app_current_tenant_id\s*\(/.test(match[2])) state.tenant = true;
  if (/is_praxis_admin\s*\(/.test(match[2])) state.admin = true;
  policyTables.set(table, state);
}
const rlsTenantTables = new Set(
  [...policyTables].filter(([, state]) => state.tenant).map(([table]) => table),
);
/** A table whose only policy is `is_praxis_admin()`: staff read, client zero rows. */
const adminOnlyTables = new Set(
  [...policyTables]
    .filter(([, state]) => state.admin && !state.tenant)
    .map(([table]) => table),
);

if (args.has("--tables")) {
  console.log(`tenant tables (${tenantTables.size}): ${[...tenantTables].sort().join(", ")}`);
  console.log(`tables with a one-business policy (${rlsTenantTables.size}): ${[...rlsTenantTables].sort().join(", ")}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// The files: server actions, app/api routes, and lib/db modules.
// ---------------------------------------------------------------------------

const files = new Set();
for (const file of walk(join(ROOT, "lib", "db"))) {
  if (file.endsWith(".ts")) files.add(file);
}
for (const file of walk(join(ROOT, "app", "api"))) {
  if (file.endsWith("route.ts")) files.add(file);
}
for (const dir of ["app", "lib"]) {
  for (const file of walk(join(ROOT, dir))) {
    if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
    const text = readFileSync(file, "utf8");
    if (/^\s*["']use server["'];?/m.test(text)) files.add(file);
  }
}
// The trigger module writes workflow_runs directly, so it is read here too.
for (const file of walk(join(ROOT, "lib", "n8n"))) {
  if (file.endsWith(".ts")) files.add(file);
}

// ---------------------------------------------------------------------------
// One statement chain, from `.from(` to its end. A chain continues on a line
// that starts with `.` or while a bracket is still open.
// ---------------------------------------------------------------------------

function chainAt(text, start) {
  let index = start;
  let depth = 0;
  let quote = null;
  let lineComment = false;
  let blockComment = false;

  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];

    if (lineComment) {
      if (char === "\n") lineComment = false;
      index += 1;
      continue;
    }
    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (quote) {
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === quote) quote = null;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      lineComment = true;
      index += 2;
      continue;
    }
    if (char === "/" && next === "*") {
      blockComment = true;
      index += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      index += 1;
      continue;
    }
    if (char === "(" || char === "[" || char === "{") depth += 1;
    if (char === ")" || char === "]" || char === "}") depth -= 1;
    if (char === ";" && depth <= 0) return text.slice(start, index);
    if (char === "\n" && depth <= 0) {
      let look = index + 1;
      while (look < text.length && /\s/.test(text[look])) look += 1;
      if (text[look] === ".") {
        index += 1;
        continue;
      }
      return text.slice(start, index);
    }
    index += 1;
  }
  return text.slice(start);
}

const CLIENT = {
  admin: "service",
  adminClient: "service",
  service: "service",
  supabase: "rls",
  userSupabase: "rls",
  db: "unknown",
};

function receiverBefore(text, fromIndex) {
  let index = fromIndex - 1;
  while (index >= 0 && /\s/.test(text[index])) index -= 1;
  if (text[index] === ")" ) {
    // A call such as `client().from(...)`: take the identifier before `(`.
    let close = index;
    let depth = 0;
    while (index >= 0) {
      if (text[index] === ")") depth += 1;
      if (text[index] === "(") {
        depth -= 1;
        if (depth === 0) break;
      }
      index -= 1;
    }
    index -= 1;
    while (index >= 0 && /\s/.test(text[index])) index -= 1;
    const end = index + 1;
    while (index >= 0 && /[\w$]/.test(text[index])) index -= 1;
    const name = text.slice(index + 1, end);
    return { name: `${name}()`, call: true, close };
  }
  const end = index + 1;
  while (index >= 0 && /[\w$]/.test(text[index])) index -= 1;
  return { name: text.slice(index + 1, end), call: false };
}

function clientKind(receiver, text) {
  if (!receiver) return "unknown";
  if (receiver.endsWith("()")) {
    const name = receiver.slice(0, -2);
    // A local helper that wraps the service role, such as `client()` in the
    // provisioning and export modules.
    const helper = new RegExp(
      `(?:async\\s+)?function\\s+${name}\\s*\\([^)]*\\)\\s*(?::[^{]+)?\\{[\\s\\S]{0,400}?getAdminSupabase\\(`,
    );
    if (helper.test(text)) return "service";
    const userHelper = new RegExp(
      `(?:async\\s+)?function\\s+${name}\\s*\\([^)]*\\)\\s*(?::[^{]+)?\\{[\\s\\S]{0,400}?getServerSupabase\\(`,
    );
    if (userHelper.test(text)) return "rls";
    return "unknown";
  }
  if (CLIENT[receiver]) return CLIENT[receiver];
  if (/admin/i.test(receiver)) return "service";
  // `db` is resolved by the assignment in this file.
  const assigned = new RegExp(
    `(?:const|let|var)\\s+${receiver}\\s*=\\s*(?:await\\s+)?(getAdminSupabase|getServerSupabase)\\s*\\(`,
  ).exec(text);
  if (assigned) return assigned[1] === "getAdminSupabase" ? "service" : "rls";
  return "unknown";
}

/**
 * Known findings another chat owns. The count is checked, so a new read of the
 * same kind in the same file fails, and a fix that removes one fails until the
 * entry shrinks. A plain path exemption would hide both.
 */
const ALLOWLIST = [
  {
    file: "lib/db/mail-outbox.ts",
    what: "mail_outbox update",
    count: 2,
    reason: "inbound mail build chat is reworking the outbox claim and ledger",
  },
  {
    file: "lib/db/mail-tokens.ts",
    what: "mail_reply_tokens select",
    count: 2,
    reason: "inbound mail build chat is reworking reply-token verification",
  },
  {
    file: "lib/db/mail-tokens.ts",
    what: "mail_reply_tokens update",
    count: 1,
    reason: "inbound mail build chat is reworking reply-token use",
  },
  {
    file: "lib/db/mail.ts",
    what: "mail_messages select",
    count: 2,
    reason: "inbound mail build chat is reworking provider-id duplicate reads",
  },
];

const fromPattern = /\.\s*from\(\s*["'`]([A-Za-z_]\w*)["'`]\s*\)/g;
const usesAllowlist = !args.has("--root");
const rawFindings = [];
const held = { filter: 0, rls: 0, reason: 0 };
const serviceByFile = new Map();
let checked = 0;

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const path = relativePath(file);
  const lines = text.split("\n");
  const lineAt = (index) => text.slice(0, index).split("\n").length;

  for (const match of text.matchAll(fromPattern)) {
    const table = match[1];
    if (!tenantTables.has(table)) continue;
    checked += 1;

    const start = match.index;
    const chain = chainAt(text, start);
    const line = lineAt(start);
    const receiver = receiverBefore(text, start).name;
    const kind = clientKind(receiver, text);

    const verb =
      /\.\s*(insert|upsert|update|delete)\s*\(/.exec(chain)?.[1] ??
      (/\.\s*select\s*\(/.test(chain) ? "select" : "access");
    const what = `${table} ${verb}`;

    // An insert or upsert can carry its business on each row, often in an
    // array built just above the call. Only a write looks back that far.
    const prefix = verb === "insert" || verb === "upsert"
      ? lines.slice(Math.max(0, line - 21), line).join("\n")
      : "";

    const tenantFilter =
      /\.\s*(?:eq|in)\s*\(\s*["'](?:tenant_id|business_id)["']/.test(chain) ||
      (table === "tenants" && /\.\s*(?:eq|in)\s*\(\s*["'](?:id|slug|phone_number)["']/.test(chain)) ||
      (verb === "insert" || verb === "upsert"
        ? /\btenant_id\s*:/.test(chain) ||
          /\btenant_id\s*:/.test(prefix) ||
          (table === "tenants" && /\.\s*(?:insert|upsert)\s*\(/.test(chain))
        : false);

    if (tenantFilter) {
      held.filter += 1;
      continue;
    }

    if (kind === "rls" && rlsTenantTables.has(table)) {
      held.rls += 1;
      continue;
    }

    if (kind === "service") {
      serviceByFile.set(path, (serviceByFile.get(path) ?? 0) + 1);
    }

    // The stated reason can sit on the call or in the comment just above it.
    const from = Math.max(0, line - 25);
    const window = lines
      .slice(from, line + chain.split("\n").length)
      .join("\n");
    const serviceReason = /(?:\/\/|\*)[^\n]*service[-\s]?role/i.test(window);
    const staffReason =
      /(?:\/\/|\*)[^\n]*(?:praxis admin|admin screen|staff screen|admin-only)/i.test(
        window,
      );

    if (kind === "service" && serviceReason) {
      held.reason += 1;
      continue;
    }
    if (kind === "rls" && adminOnlyTables.has(table) && staffReason) {
      held.reason += 1;
      continue;
    }

    let holder;
    if (kind === "service") holder = "service-role read with no written reason";
    else if (kind === "rls") holder = `no tenant_id filter, and ${table} has no one-business RLS policy`;
    else holder = "client not proven and no tenant_id filter";
    rawFindings.push({ path, line, what, holder });
  }
}

const allowed = new Map();
const findings = [];
for (const finding of rawFindings) {
  const entry = usesAllowlist
    ? ALLOWLIST.find(
        (candidate) =>
          candidate.file === finding.path &&
          candidate.what === finding.what &&
          (allowed.get(candidate) ?? 0) < candidate.count,
      )
    : null;
  if (entry) {
    allowed.set(entry, (allowed.get(entry) ?? 0) + 1);
    continue;
  }
  findings.push(`${finding.path}:${finding.line}: ${finding.what}: ${finding.holder}`);
}

const problems = [];
if (usesAllowlist) {
  for (const entry of ALLOWLIST) {
    const used = allowed.get(entry) ?? 0;
    if (used !== entry.count) {
      problems.push(
        `allowlist: ${entry.file} ${entry.what} expected ${entry.count}, matched ${used}. ${entry.reason}.`,
      );
    }
  }
}

const allowlisted = usesAllowlist
  ? [...allowed.values()].reduce((sum, count) => sum + count, 0)
  : 0;
const total = held.filter + held.rls + held.reason + allowlisted + findings.length;
console.log(
  `tenant-scope: ${total} read(s) checked: ${held.filter} tenant filter, ${held.rls} tenant RLS, ${held.reason} written reason, ${allowlisted} allowlisted, ${findings.length} finding(s).`,
);
if (usesAllowlist) {
  console.log(`allowlist: ${allowed.size} of ${ALLOWLIST.length} entry(s) used.`);
}

for (const finding of findings) console.log(finding);
for (const problem of problems) console.log(problem);

if (args.has("--service-roles")) {
  const top = [...serviceByFile.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  console.log("service-role reads by file:");
  for (const [path, count] of top) console.log(`  ${path} ${count}`);
}

process.exit(findings.length > 0 || problems.length > 0 ? 1 : 0);
