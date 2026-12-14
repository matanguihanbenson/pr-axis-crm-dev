import { mock, test } from "bun:test";
import assert from "node:assert/strict";

/**
 * The quote route is behind its feature. A business with quotes turned off must
 * read the not-found page, never the list. The guard reads the enabled feature
 * keys of the business, so the test gives the guard one set of keys at a time.
 */

mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({
  notFound: () => {
    const error = new Error("NEXT_NOT_FOUND");
    error.digest = "NEXT_NOT_FOUND";
    throw error;
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));

let keys = [];
mock.module("@/lib/auth/session", () => ({
  getEnabledFeatureKeys: async () => keys,
  getEnabledModuleIds: async () => ["core_crm"],
}));

const { requireFeatureEnabled } = await import("@/lib/auth/modules");
const { getModuleFeature, featureKey } = await import("@/lib/modules");

function isNotFound(error) {
  return error?.digest === "NEXT_NOT_FOUND";
}

test("the quotes entry exists in the registry, so the gate can read it", () => {
  assert.ok(getModuleFeature("core_crm", "quotes"), "core_crm has a quotes feature");
  assert.equal(featureKey("core_crm", "quotes"), "core_crm:quotes");
  assert.ok(getModuleFeature("core_crm", "services"));
});

test("a business with quotes turned off gets the not-found guard", async () => {
  keys = ["core_crm:dashboard", "core_crm:contacts", "core_crm:services"];
  await assert.rejects(() => requireFeatureEnabled("tenant-a", "core_crm", "quotes"), isNotFound);
});

test("a business with quotes turned on passes the guard", async () => {
  keys = ["core_crm:dashboard", "core_crm:contacts", "core_crm:services", "core_crm:quotes"];
  await requireFeatureEnabled("tenant-a", "core_crm", "quotes");
});
