import { test } from "bun:test";
import assert from "node:assert/strict";
import { RESERVED_SLUGS, toSlug } from "@/lib/utils/slug";

test("a business named manage falls back to manage-2", () => {
  assert.deepEqual(RESERVED_SLUGS, ["manage"]);
  assert.equal(toSlug("Manage"), "manage-2");
  assert.equal(toSlug("  MANAGE  "), "manage-2");
  assert.equal(toSlug("Mánage"), "manage-2");
});

test("a name that only contains the reserved word keeps its own slug", () => {
  assert.equal(toSlug("Manage LLC"), "manage-llc");
  assert.equal(toSlug("Manage 2"), "manage-2");
  assert.equal(toSlug("Manageable"), "manageable");
});
