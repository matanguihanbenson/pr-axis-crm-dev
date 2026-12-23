import { beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const tenant = {
  id: "11111111-1111-4111-8111-111111111111",
  plan: "crm_system",
  plan_period_end: "2027-01-10T00:00:00.000Z",
  scheduled_plan: null,
  scheduled_plan_at: null,
  timezone: "Asia/Manila",
  status: "active",
  polar_subscription_id: null,
};

mock.module("@/components/shared/useToast", () => ({
  useToast: () => new Proxy({}, { get: () => () => "toast-test" }),
}));

mock.module("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
  permanentRedirect: () => {
    throw new Error("redirect");
  },
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/settings/plan",
}));

const realSession = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...realSession,
  getClientSession: async () => ({
    ok: true,
    data: { tenant, role: "client_admin", userId: "user-1", email: "ana@example.com" },
  }),
}));

const realServer = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({ ...realServer, getServerSupabase: async () => ({}) }));
const realAdmin = await import("@/lib/supabase/admin");
mock.module("@/lib/supabase/admin", () => ({ ...realAdmin, getAdminSupabase: () => ({}) }));

const catalogPlans = {
  starter: { limit: 1, staffLimit: 1, priceCents: 0, pricePhpCentavos: 0 },
  crm_system: { limit: 3, staffLimit: 3, priceCents: 1900, pricePhpCentavos: 109900 },
  full_automate: { limit: 10, staffLimit: 10, priceCents: 4900, pricePhpCentavos: 279900 },
};

const realPrices = await import("@/lib/payments/prices");
mock.module("@/lib/payments/prices", () => ({
  ...realPrices,
  readPaymentCatalog: async () => ({
    slotOnceCents: 2500,
    slotMonthlyCents: 1500,
    slotOncePhpCentavos: 145000,
    slotMonthlyPhpCentavos: 85000,
    plans: catalogPlans,
  }),
}));

const realMethods = await import("@/lib/payments/methods");
mock.module("@/lib/payments/methods", () => ({
  ...realMethods,
  readPaymentMethodViews: async () => [
    { id: "polar", label: "Polar", enabled: true, configured: true, available: true, missingLine: null },
  ],
}));

const realPayments = await import("@/lib/db/payments");
mock.module("@/lib/db/payments", () => ({
  ...realPayments,
  listTenantPaymentOrders: async () => ({
    ok: true,
    data: [
      {
        id: "order-1",
        provider: "polar",
        kind: "plan_upgrade",
        status: "paid",
        amountCents: 1900,
        currency: "USD",
        createdAt: "2026-12-10T00:00:00.000Z",
        reference: "TRX-20261210-ABCD1234",
      },
    ],
  }),
  readPaymentGraceState: async () => null,
}));

const realModuleStore = await import("@/lib/db/module-store");
mock.module("@/lib/db/module-store", () => ({
  ...realModuleStore,
  readModuleProducts: async () => ({ ok: true, data: [] }),
}));

const realLimits = await import("@/lib/db/limits");
mock.module("@/lib/db/limits", () => ({
  ...realLimits,
  readPlanLimitState: async () => ({ ok: true, data: null }),
}));

const realBilling = await import("@/lib/db/billing-subscription");
mock.module("@/lib/db/billing-subscription", () => ({
  ...realBilling,
  readTenantPolarIds: async () => ({
    ok: true,
    data: {
      subscriptionId: "sub_ana",
      customerId: "cus_ana",
      periodEnd: tenant.plan_period_end,
      plan: "crm_system",
    },
  }),
}));

let liveMode = "never";
mock.module("@/lib/payments/plan-provider", () => ({
  readPlanProviderState: async () => {
    if (liveMode === "throw") throw new Error("Polar is down");
    if (liveMode === "never") return new Promise(() => {});
    return { provider: "polar", periodEnd: tenant.plan_period_end, checked: true };
  },
}));

let PlanPaymentPage;
let renderToStaticMarkup;
let paymentScreenModel;

beforeAll(async () => {
  ({ default: PlanPaymentPage } = await import("@/app/(client)/settings/plan/page"));
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ paymentScreenModel } = await import("@/lib/payments/words"));
});

async function renderPage() {
  const element = await PlanPaymentPage();
  return renderToStaticMarkup(element);
}

function assertStoredCard(html) {
  assert.match(html, /Plan and payment/, "the page title is in the first response");
  assert.match(html, /Growth/, "the stored plan name is in the first response");
  assert.match(html, /10 January/, "the stored paid-through date is in the first response");
  assert.match(html, /Cancel subscription/, "the cancel press is in the first response");
  const cancelSection = html.slice(html.indexOf("Cancel subscription"));
  assert.match(
    cancelSection.slice(0, 2500),
    /disabled/,
    "the cancel press is disabled while the provider answer is pending",
  );
  assert.doesNotMatch(html, /aria-label="Loading"/, "no loading placeholder stands in for the card");
}

test("a live read that never answers still renders the stored plan", async () => {
  liveMode = "never";
  assertStoredCard(await renderPage());
});

test("a live read that throws still renders the stored plan", async () => {
  liveMode = "throw";
  assertStoredCard(await renderPage());
});

test("a failed live check shows the reachable line and a retry press", () => {
  const model = paymentScreenModel({
    currentPlan: "crm_system",
    catalog: {
      slotOnceCents: 2500,
      slotMonthlyCents: 1500,
      slotOncePhpCentavos: 145000,
      slotMonthlyPhpCentavos: 85000,
      plans: catalogPlans,
    },
    configured: true,
    methods: [
      { id: "polar", label: "Polar", enabled: true, configured: true, available: true, missingLine: null },
    ],
    scheduledPlan: null,
    scheduledPlanAt: null,
    periodEnd: tenant.plan_period_end,
    timezone: "Asia/Manila",
    planState: null,
    paidProvider: "polar",
    providerUnknown: true,
  });
  assert.match(model.state.body, /could not be reached/);
  assert.equal(model.providerCheck.unknown, true);
  assert.equal(model.providerCheck.pending, false);
  assert.equal(model.cancel.disabled, true, "the press stays disabled until a check succeeds");
});
