import { beforeAll, expect, mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

let liveResult = { ok: false, reason: "provider_error", status: 500, detail: "down" };
const healthCalls = [];

mock.module("@/lib/payments/polar", () => ({
  readPolarSubscription: async () => liveResult,
  // The plan provider reads the product map on the same path.
  resolvePolarProduct: async () => null,
}));
mock.module("@/lib/errors/log", () => ({
  logHealthEvent: async (...args) => {
    healthCalls.push(args);
    throw new Error("the health log must never be on the plan page path");
  },
}));

let paymentScreenModel;
let PAYMENT_COPY;
let readPlanProviderState;
let readPlanPageInputs;

beforeAll(async () => {
  ({ paymentScreenModel, PAYMENT_COPY } = await import("@/lib/payments/words"));
  ({ readPlanProviderState } = await import("@/lib/payments/plan-provider"));
  ({ readPlanPageInputs } = await import("@/lib/payments/plan-page"));
});

const catalog = {
  slotOnceCents: 2500,
  slotMonthlyCents: 1500,
  slotOncePhpCentavos: 145000,
  slotMonthlyPhpCentavos: 85000,
  plans: {
    starter: { limit: 1, staffLimit: 1, priceCents: 0, pricePhpCentavos: 0 },
    crm_system: { limit: 3, staffLimit: 3, priceCents: 1900, pricePhpCentavos: 109900 },
    full_automate: { limit: 10, staffLimit: 10, priceCents: 4900, pricePhpCentavos: 279900 },
  },
};

const methods = [
  { id: "polar", label: "Polar", enabled: true, configured: true, available: true, missingLine: null },
];

const periodEnd = "2027-01-10T00:00:00.000Z";

function storedInput(provider) {
  return {
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    scheduledPlan: null,
    scheduledPlanAt: null,
    periodEnd,
    timezone: "Asia/Manila",
    planState: null,
    paidProvider: provider,
  };
}

test("the stored plan and its period end paint before the provider answer", () => {
  const model = paymentScreenModel({ ...storedInput("polar"), providerPending: true });
  assert.equal(model.state.visible, true);
  assert.equal(model.state.title, PAYMENT_COPY.stateCheckingTitle);
  assert.match(model.state.body, /Growth is on record until 10 January/);
  assert.equal(model.currentPlanLabel, "Growth");
  assert.equal(model.cancel.visible, true, "the press shows at once");
  assert.equal(model.cancel.disabled, true, "and stays disabled until the answer is in");
});

test("a failed provider read keeps the stored plan and says it may be out of date", async () => {
  liveResult = { ok: false, reason: "provider_error", status: 500, detail: "down" };
  const live = await readPlanProviderState({}, { provider: "polar", periodEnd }, "sub_x");
  assert.equal(live.checked, false);
  assert.equal(live.provider, "polar", "the stored provider stands");
  assert.equal(live.periodEnd, periodEnd);

  const model = paymentScreenModel({
    ...storedInput(live.provider),
    periodEnd: live.periodEnd,
    providerUnknown: !live.checked,
  });
  assert.equal(model.state.visible, true);
  assert.match(model.state.body, /Growth is on record until 10 January/);
  assert.match(model.state.body, /could not be reached/);
  assert.equal(model.cancel.disabled, true);
  assert.equal(healthCalls.length, 0, "the page never waits on the health log");
});

test("a live answer settles the card and enables the cancel press", async () => {
  liveResult = {
    ok: true,
    data: {
      id: "sub_x",
      status: "active",
      productId: "prod_x",
      customerId: "cus_x",
      currentPeriodEnd: "2027-02-10T00:00:00.000Z",
      cancelAtPeriodEnd: false,
    },
  };
  const live = await readPlanProviderState({}, { provider: null, periodEnd: null }, "sub_x");
  assert.equal(live.checked, true);
  assert.equal(live.provider, "polar");

  const model = paymentScreenModel({
    ...storedInput(live.provider),
    periodEnd: live.periodEnd,
    providerUnknown: !live.checked,
  });
  assert.equal(model.state.title, PAYMENT_COPY.stateActiveTitle);
  assert.equal(model.cancel.visible, true);
  assert.equal(model.cancel.disabled, false);
});

test("no stored subscription skips the live call and answers at once", async () => {
  const started = performance.now();
  const live = await readPlanProviderState({}, { provider: "paymongo", periodEnd }, null);
  assert.equal(live.checked, true);
  assert.equal(live.provider, "paymongo");
  expect(performance.now() - started).toBeLessThan(50);
});

test("the page reads run together, not one after another", async () => {
  const slow = (label, ms) => async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return label;
  };
  const started = performance.now();
  const values = await readPlanPageInputs({
    catalog: slow("catalog", 120),
    orders: slow("orders", 120),
    limits: slow("limits", 120),
  });
  const elapsed = performance.now() - started;
  assert.deepEqual(values, { catalog: "catalog", orders: "orders", limits: "limits" });
  expect(elapsed).toBeLessThan(240);
  expect(elapsed).toBeGreaterThan(110);
});
