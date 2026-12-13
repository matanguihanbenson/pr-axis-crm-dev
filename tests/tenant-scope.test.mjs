import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

/**
 * The gate has one job: name a read that is not held to one business. The
 * fixture holds one read with a tenant filter and leaves one read bare, so a
 * change that stops reporting a bare read fails here.
 */
test("the tenant-scope check names a new unheld read", () => {
  const run = spawnSync(
    process.execPath,
    ["scripts/check-tenant-scope.mjs", "--root", "tests/fixtures/tenant-scope"],
    { encoding: "utf8" },
  );

  assert.equal(run.status, 1, "one finding must fail the check");
  assert.match(
    run.stdout,
    /lib\/db\/fixture\.ts:8: contacts select: service-role read with no written reason/,
    "the unheld read must be named with its line",
  );
  assert.doesNotMatch(
    run.stdout,
    /fixture\.ts:4:/,
    "the read held by a tenant filter must not be named",
  );
});
