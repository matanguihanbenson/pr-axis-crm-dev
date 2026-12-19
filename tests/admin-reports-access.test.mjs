import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { AppError } from "@/lib/errors";

let session = { ok: false, error: new AppError("CRM_UNAUTHORIZED") };
let loaderCalls = 0;

mock.module("server-only", () => ({}));
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getAdminSession: async () => session,
}));
mock.module("@/lib/db/admin-reports", () => ({
  getAdminReportData: async () => {
    loaderCalls += 1;
    return {
      ok: true,
      data: {
        range: {
          key: "this_month",
          title: "This month",
          label: "this month",
          selectedLabel: "December 2026",
          previousLabel: "November 2026",
          startIso: "2026-11-30T16:00:00.000Z",
          endIso: "2026-12-31T16:00:00.000Z",
          previousStartIso: "2026-10-31T16:00:00.000Z",
          previousEndIso: "2026-11-30T16:00:00.000Z",
          months: [],
        },
        totals: {
          plans: { starter: 0, crm_system: 0, full_automate: 0 },
          activeSlots: 0,
          period: {
            paid: {},
            slotsBought: 0,
            slotsPaid: {},
            upgrades: [],
            failedCount: 0,
            failed: {},
          },
          previous: {
            paid: {},
            slotsBought: 0,
            slotsPaid: {},
            upgrades: [],
            failedCount: 0,
            failed: {},
          },
          months: [],
        },
        prices: {
          starter: { priceCents: 0, pricePhpCentavos: 0 },
          crm_system: { priceCents: 1900, pricePhpCentavos: 109900 },
          full_automate: { priceCents: 4900, pricePhpCentavos: 279900 },
        },
        fees: { period: {}, previous: {} },
        churn: [],
      },
    };
  },
}));

const { default: AdminReportsPage } = await import("@/app/(admin)/admin/reports/page");

test("a signed-in client cannot reach the reports page or its data", async () => {
  loaderCalls = 0;
  session = {
    ok: false,
    error: new AppError("CRM_UNAUTHORIZED", {
      detail: { role: "client_admin", reason: "Role cannot open the admin app" },
    }),
  };
  const element = await AdminReportsPage({ searchParams: Promise.resolve({}) });
  assert.equal(loaderCalls, 0, "the page reads no report data before the admin check");
  assert.equal(element.props.error.code, "CRM_UNAUTHORIZED");
});

test("a tenant member who is not a platform admin cannot reach the reports page", async () => {
  loaderCalls = 0;
  session = {
    ok: false,
    error: new AppError("CRM_UNAUTHORIZED", {
      detail: { role: "client_user", reason: "Role cannot open the admin app" },
    }),
  };
  const element = await AdminReportsPage({ searchParams: Promise.resolve({ range: "last_6_months" }) });
  assert.equal(loaderCalls, 0);
  assert.equal(element.props.error.code, "CRM_UNAUTHORIZED");
});

test("a platform admin reaches the reports page and its data loader", async () => {
  loaderCalls = 0;
  session = {
    ok: true,
    data: {
      userId: "admin-1",
      email: "admin@example.com",
      profile: { role: "praxis_admin" },
    },
  };
  const element = await AdminReportsPage({ searchParams: Promise.resolve({ range: "last_month" }) });
  assert.ok(element, "the page renders for an admin");
  assert.equal(loaderCalls, 1);
});
