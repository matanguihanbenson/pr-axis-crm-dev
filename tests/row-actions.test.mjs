import { test } from "bun:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const { splitRowActions } = await import("@/components/shared/RowActions");

test("row actions keep the first three direct and put the rest in overflow", () => {
  const items = ["open", false, "edit", null, "call", "email", "copy"].map((label) =>
    label ? { label, icon: "open" } : label,
  );
  const result = splitRowActions(items);
  assert.deepEqual(result.primary.map((item) => item.label), ["open", "edit", "call"]);
  assert.deepEqual(result.secondary.map((item) => item.label), ["email", "copy"]);
});

test("row actions do not render an overflow menu for at most three available actions", () => {
  const result = splitRowActions([{ label: "open", icon: "open" }, null, false]);
  assert.equal(result.primary.length, 1);
  assert.deepEqual(result.secondary, []);
});

test("every existing DataTable page supplies its shared action column", () => {
  const scan = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? scan(path) : path.endsWith(".tsx") ? [path] : [];
  });
  // Admin reports is a totals table; its rows are figures, not records to act on.
  const readOnlyTables = new Set(["app/(admin)/admin/reports/page.tsx"]);
  const callers = scan("app").concat(scan("components")).filter((path) =>
    readFileSync(path, "utf8").includes("<DataTable"),
  );
  assert.equal(callers.length, 17);
  for (const path of callers) {
    if (readOnlyTables.has(path.replaceAll("\\", "/"))) continue;
    assert.match(readFileSync(path, "utf8"), /actions=\{/u, `${path} has no action column`);
  }
});
