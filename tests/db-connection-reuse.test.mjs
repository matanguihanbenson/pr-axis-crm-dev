import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const root = new URL("../", import.meta.url);

function source(path) {
  return readFileSync(new URL(path, root), "utf8");
}

test("one Supabase client per request, built once and shared", () => {
  const server = source("lib/supabase/server.ts");
  assert.ok(
    server.includes("export const getServerSupabase = cache(createServerSupabase)"),
    "the client is cached for the request",
  );
  assert.equal(
    (server.match(/createServerClient\(/g) ?? []).length,
    1,
    "only one client is ever built in the server module",
  );
});

test("the app never opens its own database connection", () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      const path = `${dir}${entry.name}`;
      if (entry.isDirectory()) walk(`${path}/`);
      else if (/\.(ts|tsx|mjs)$/.test(entry.name) && !entry.name.includes(".test.")) files.push(path);
    }
  };
  walk("lib/");
  walk("app/");

  for (const path of files) {
    const text = source(path);
    assert.ok(!text.includes("connectDatabase("), `${path} does not open a pooled connection`);
    assert.ok(!text.includes("DATABASE_URL"), `${path} does not read the direct database URL`);
    assert.ok(!text.includes("new SQL("), `${path} does not open a Postgres socket`);
  }
});

test("every read per business filters on the tenant column", () => {
  const result = spawnSync("node", ["scripts/check-tenant-scope.mjs"], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /0 finding\(s\)/);
});

test("every new index starts with the tenant column", () => {
  const migration = source("supabase/migrations/20261222010000_read_indexes.sql");
  const indexes = [...migration.matchAll(/create index if not exists (\w+)\s+on public\.\w+ \(([^)]+)\)/g)];
  assert.ok(indexes.length >= 5, "the migration adds the read indexes");
  for (const [, name, columns] of indexes) {
    assert.ok(columns.trim().startsWith("tenant_id"), `${name} starts with tenant_id`);
  }
});
