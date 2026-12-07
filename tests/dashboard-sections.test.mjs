import { test } from "bun:test";
import assert from "node:assert/strict";
import { getDashboardSnapshot } from "@/lib/db/dashboard";

/**
 * A chainable stand-in for the Supabase client. Each from() gets its own
 * builder, so a section's result is decided by its own table rather than by
 * whichever section ran last. Every call is logged and resolves to zero.
 */
function fakeClient(log, { failTable = null } = {}) {
  function builderFor(table) {
    const builder = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            return (resolve) =>
              resolve(
                table === failTable
                  ? { data: null, error: { message: "boom" }, count: null }
                  : { data: [], error: null, count: 0 },
              );
          }
          return (...args) => {
            log.push({ method: String(prop), args, table });
            return builder;
          };
        },
      },
    );
    return builder;
  }

  return {
    from(name) {
      log.push({ method: "from", args: [name], table: name });
      return builderFor(name);
    },
  };
}

const calls = (log, method, table) =>
  log.filter((entry) => entry.method === method && (!table || entry.table === table));

test("reporting off runs no source count and keeps the base counts", async () => {
  const log = [];
  const snapshot = getDashboardSnapshot(fakeClient(log), "tenant", ["core_crm"]);
  const [stats, sources, attention] = await Promise.all([
    snapshot.stats,
    snapshot.leadsBySource,
    snapshot.needsAttention,
  ]);

  assert.equal(stats.ok, true);
  assert.equal(sources.ok, true);
  assert.deepEqual(sources.data, []);
  assert.deepEqual(attention.data, []);

  assert.equal(calls(log, "eq", "contacts").filter((entry) => entry.args[0] === "source").length, 0);
  assert.equal(calls(log, "from", "appointments").length, 0, "no appointment query when off");
  assert.equal(calls(log, "limit").length, 0, "nothing is read for needs attention when both modules are off");
});

test("bookings today counts only real bookings", async () => {
  const log = [];
  const snapshot = getDashboardSnapshot(fakeClient(log), "tenant", ["core_crm", "appointment"]);
  await snapshot.stats;

  assert.equal(calls(log, "from", "appointments").length, 1);
  const filters = calls(log, "eq", "appointments").map((entry) => entry.args);
  assert.ok(
    filters.some(([column, value]) => column === "is_test" && value === false),
    "the count excludes test bookings",
  );
});

test("a failed section leaves the other sections readable", async () => {
  const log = [];
  const snapshot = getDashboardSnapshot(fakeClient(log, { failTable: "appointments" }), "tenant", [
    "core_crm",
    "appointment",
    "reporting",
  ]);
  const [stats, sources, attention] = await Promise.all([
    snapshot.stats,
    snapshot.leadsBySource,
    snapshot.needsAttention,
  ]);

  assert.equal(stats.ok, false, "the stats section carries its own failure");
  assert.equal(sources.ok, true, "leads by source still loads");
  assert.equal(attention.ok, true, "needs attention still loads");
});
