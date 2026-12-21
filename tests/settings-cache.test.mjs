import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

/**
 * A fake settings store: rows live in `stored`, and every read is counted so a
 * cache hit is visible. The builder is awaitable the way the Supabase builder
 * is, because the read path awaits it after `.returns()`.
 */
const state = { rows: new Map(), reads: 0, writes: 0 };

function builder(table) {
  const chain = {
    mode: "select",
    table,
    select() {
      return chain;
    },
    in() {
      return chain;
    },
    eq() {
      return chain;
    },
    returns() {
      return chain;
    },
    upsert() {
      chain.mode = "upsert";
      return chain;
    },
    delete() {
      chain.mode = "delete";
      return chain;
    },
    async maybeSingle() {
      return { data: { role: "praxis_admin" }, error: null };
    },
    async single() {
      if (chain.mode === "upsert") state.writes += 1;
      return { data: { key: "k", value: state.rows.get("k") }, error: null };
    },
    then(resolve) {
      if (chain.mode === "select") state.reads += 1;
      if (chain.mode === "upsert") state.writes += 1;
      if (chain.mode === "delete") state.writes += 1;
      resolve({
        data: [...state.rows].map(([key, value]) => ({ key, value })),
        error: null,
      });
    },
  };
  return chain;
}

mock.module("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: (table) => builder(table) }),
}));

mock.module("@/lib/utils/crypto", () => ({
  decryptCredential: (value) => value,
  encryptCredential: (value) => value,
}));

const { cachedSettings, clearSettingsCache, SETTINGS_CACHE_TTL_MS } = await import(
  "../lib/cache/settings.ts"
);
const { getSystemSetting, setSystemSetting } = await import("../lib/db/systemSettings.ts");

beforeEach(() => {
  clearSettingsCache();
  state.rows = new Map([["k", "v1"]]);
  state.reads = 0;
  state.writes = 0;
});

test("the same read twice in the lifetime of the cache reads the store once", async () => {
  assert.equal(await getSystemSetting("k"), "v1");
  assert.equal(await getSystemSetting("k"), "v1");
  assert.equal(state.rows.get("k"), "v1");
  assert.equal(state.reads, 1, "the second render does not wait on the database");
  assert.ok(SETTINGS_CACHE_TTL_MS <= 30_000, "the cache is short lived");
});

test("two readers that start together share one read", async () => {
  let loads = 0;
  const load = async () => {
    loads += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return "value";
  };
  const [first, second] = await Promise.all([
    cachedSettings("shared", load),
    cachedSettings("shared", load),
  ]);
  assert.equal(first, "value");
  assert.equal(second, "value");
  assert.equal(loads, 1);
});

test("a save clears the cache so the next render shows the new value", async () => {
  assert.equal(await getSystemSetting("k"), "v1");
  assert.equal(state.reads, 1);

  state.rows.set("k", "v2");
  assert.equal(await getSystemSetting("k"), "v1", "the cached value still serves");

  await setSystemSetting("k", "v2", "admin-id");
  assert.equal(state.writes, 1);

  assert.equal(await getSystemSetting("k"), "v2", "the save cleared the cache");
  assert.equal(state.reads, 2);
});

test("a cleared empty save also clears the cache", async () => {
  assert.equal(await getSystemSetting("k"), "v1");
  state.rows.delete("k");
  await setSystemSetting("k", "   ", "admin-id");
  assert.equal(await getSystemSetting("k"), null);
  assert.equal(state.reads, 2);
});
