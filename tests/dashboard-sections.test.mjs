import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

const { getDashboardSnapshot } = await import("@/lib/db/dashboard");
const { getNeedsYouToday } = await import("@/lib/db/dashboard-today");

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

const ALL_FEATURES = [
  "core_crm:quotes",
  "core_crm:pipeline",
  "appointment:calendar",
  "instant_reply:messages",
];

test("today and upcoming visits use the business day window and exclude deleted rows", async () => {
  const asOf = new Date("2026-03-08T06:00:00Z");
  for (const [zone, start, end] of [
    ["America/New_York", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
    ["Asia/Manila", "2026-03-07T16:00:00.000Z", "2026-03-08T16:00:00.000Z"],
  ]) {
    const log = [];
    const preview = await getNeedsYouToday(
      fakeClient(log),
      "tenant",
      ["core_crm", "appointment", "booking_page"],
      ALL_FEATURES,
      zone,
      asOf,
      "USD",
    );
    assert.equal(preview.visits.ok, true);
    const startsGte = calls(log, "gte", "appointments")
      .filter((entry) => entry.args[0] === "starts_at")
      .map((entry) => entry.args[1]);
    assert.ok(startsGte.includes(start), "today reads from the local day start");
    assert.ok(startsGte.includes(end), "upcoming reads from the local day end");
    assert.deepEqual(
      calls(log, "lt", "appointments")
        .filter((entry) => entry.args[0] === "starts_at")
        .map((entry) => entry.args[1]),
      [end],
      "today stops at the local day end",
    );
    assert.equal(calls(log, "is", "appointments").filter((entry) => entry.args[0] === "deleted_at").length, 2);
    assert.equal(calls(log, "eq", "appointments").filter((entry) => entry.args[0] === "tenant_id").length, 2);
  }
});

test("dashboard today reads nothing for features that are off", async () => {
  const log = [];
  const snapshot = await getNeedsYouToday(
    fakeClient(log),
    "tenant",
    ["core_crm"],
    [],
    "UTC",
    new Date("2026-03-08T06:00:00Z"),
    "USD",
    "user-1",
  );
  assert.equal(snapshot.tasks.ok, true);
  assert.equal(snapshot.overdue.ok, true);
  assert.equal(snapshot.visits.ok, true);
  assert.equal(snapshot.deals.ok, true);
  assert.equal(snapshot.replies.ok, true);
  assert.equal(log.length, 0, "no table is read when every block is off");
});

test("today task count is only open tasks due today assigned to the signed-in user", async () => {
  const log = [];
  const snapshot = await getNeedsYouToday(
    fakeClient(log),
    "tenant",
    ["core_crm"],
    ["core_crm:tasks"],
    "UTC",
    new Date("2026-03-08T06:00:00Z"),
    "USD",
    "user-1",
  );
  assert.equal(snapshot.tasks.ok, true);
  if (snapshot.tasks.ok) assert.equal(snapshot.tasks.data.count, 0);
  assert.equal(calls(log, "from", "tasks").length, 1);
  const filters = calls(log, "eq", "tasks").map((entry) => entry.args);
  assert.ok(filters.some(([column, value]) => column === "tenant_id" && value === "tenant"));
  assert.ok(filters.some(([column, value]) => column === "status" && value === "open"));
  assert.ok(filters.some(([column, value]) => column === "owner" && value === "user-1"));
  assert.ok(filters.some(([column, value]) => column === "due_date" && value === "2026-03-08"));
  const select = calls(log, "select", "tasks")[0];
  assert.ok(select, "tasks are counted with a head count query");
  assert.deepEqual(select.args[1], { count: "exact", head: true });
});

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
