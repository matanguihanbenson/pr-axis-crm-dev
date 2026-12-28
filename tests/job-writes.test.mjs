import { test } from "bun:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

/**
 * The guard for the generated-column bug: a scheduled job or trigger wrote
 * `expenses.repeat_monthly` after it became a generated column, and the job
 * failed silently for six days. This test reads the migration files, builds the
 * current schema and the current function bodies, and fails when a live
 * database job writes a generated column, a dropped column, or a column its
 * table never had. No database round trip.
 */

const DIR = "supabase/migrations";
const FILES = readdirSync(DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();

// The tables the scheduled jobs and their triggers write.
const JOB_TABLES = new Set([
  "expenses",
  "expense_repeat_runs",
  "customer_invoices",
  "customer_invoice_repeats",
  "customer_invoice_repeat_runs",
  "customer_invoice_reminders",
  "contacts",
  "opportunities",
  "tenants",
  "profiles",
  "tasks",
]);

const columns = new Map(); // table -> Set(column)
const generated = new Map(); // table -> Set(column)
const functions = new Map(); // name -> { file, body }

function addTo(map, table, column) {
  if (!map.has(table)) map.set(table, new Set());
  map.get(table).add(column);
}

for (const file of FILES) {
  const text = readFileSync(`${DIR}/${file}`, "utf8");

  for (const match of text.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi)) {
    const table = match[1];
    for (const line of match[2].split("\n")) {
      const column = line
        .trim()
        .match(/^"?([a-z_]+)"?\s+(?:uuid|text|bigint|integer|int|boolean|date|timestamptz|timestamp|jsonb|numeric|serial|smallint|real|double)/i);
      if (column && column[1] !== "constraint") addTo(columns, table, column[1]);
    }
  }

  for (const match of text.matchAll(/alter table public\.(\w+)([\s\S]*?);/gi)) {
    const table = match[1];
    const chunk = match[2];
    for (const add of chunk.matchAll(/add column\s+(?:if not exists\s+)?(\w+)([\s\S]*?)(?=,\s*(?:add|drop|alter)\b|\n\s*(?:add|drop|alter)\b|$)/gi)) {
      const column = add[1];
      addTo(columns, table, column);
      if (/generated always as/i.test(add[2])) addTo(generated, table, column);
    }
    for (const drop of chunk.matchAll(/drop column\s+(?:if exists\s+)?(\w+)/gi)) {
      columns.get(table)?.delete(drop[1]);
      generated.get(table)?.delete(drop[1]);
    }
  }

  for (const match of text.matchAll(/create or replace function public\.(\w+)\s*\([\s\S]*?\$\$([\s\S]*?)\$\$/gi)) {
    functions.set(match[1], { file, body: match[2] });
  }
  for (const drop of text.matchAll(/drop function if exists public\.(\w+)\s*\(/gi)) {
    functions.delete(drop[1]);
  }
}

function writeColumns(body) {
  const writes = [];
  for (const insert of body.matchAll(/insert into public\.(\w+)\s*\(([^)]*)\)/gi)) {
    for (const raw of insert[2].split(",")) {
      const column = raw.trim().split(/\s+/)[0];
      if (/^[a-z_]+$/i.test(column)) writes.push({ table: insert[1], column, how: "insert" });
    }
  }
  for (const update of body.matchAll(/update public\.(\w+)\s+set\s+([\s\S]*?)(?=\bwhere\b|\breturning\b|;)/gi)) {
    for (const part of update[2].split(",")) {
      const column = part.trim().split(/\s*=/)[0].trim();
      if (/^[a-z_]+$/i.test(column)) writes.push({ table: update[1], column, how: "update" });
    }
  }
  return writes;
}

test("a live database job never writes a generated, dropped or unknown column", () => {
  const findings = [];
  for (const [name, { file, body }] of functions) {
    for (const write of writeColumns(body)) {
      if (!JOB_TABLES.has(write.table)) continue;
      if (generated.get(write.table)?.has(write.column)) {
        findings.push(`${name} (${file}) ${write.how}s generated ${write.table}.${write.column}`);
      } else if (columns.has(write.table) && !columns.get(write.table).has(write.column)) {
        findings.push(`${name} (${file}) ${write.how}s missing ${write.table}.${write.column}`);
      }
    }
  }
  assert.deepEqual(findings, []);
});

test("the guard itself catches a write to a generated column", () => {
  const write = writeColumns(`
    insert into public.expenses (tenant_id, spent_on, repeat_monthly)
    values (1, current_date, false);
    update public.expenses set repeat_monthly = false where id = 1;
  `);
  assert.deepEqual(
    write.map((entry) => entry.column).sort(),
    ["repeat_monthly", "repeat_monthly", "spent_on", "tenant_id"],
  );
  assert.ok(generated.get("expenses")?.has("repeat_monthly"), "the schema says it is generated");
  assert.equal(columns.get("expenses")?.has("repeat_monthly"), true, "and it still exists");
});

test("a function the migrations drop is not checked", () => {
  assert.equal(functions.has("sync_contact_stage"), false);
});
