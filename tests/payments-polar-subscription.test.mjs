import { afterAll, beforeAll, test, mock } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Polar subscription changes against a local fake Polar API, not the real one.
 * Proves: a stored subscription is changed with PATCH and one order at Polar's
 * amount; no subscription gets the plain line and no write; a business with no
 * stored ids is found through its customer's external id; a dead stored id gets
 * one fallback then the plain line; cancel asks for the period end and the
 * shared move to Starter runs on that date; keep undoes the cancellation; the
 * webhook fills both ids; the state card words match the row.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP payments polar subscription test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

let currentSession = null;
const receiptCalls = [];
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => null,
}));
mock.module("@/lib/payments/receipt", () => ({
  sendPaymentReceipt: async (_admin, input) => {
    receiptCalls.push(input);
    return { ok: true, sent: true, duplicate: false, outboxId: "receipt-test", usedTemplate: false };
  },
}));

const {
  changeSubscriptionAction,
  cancelSubscriptionAction,
  checkPlanProviderAction,
  keepSubscriptionAction,
  previewPlanChangeAction,
  schedulePlanChangeAction,
  stayOnPlanAction,
} = await import("@/app/(client)/settings/plan/actions");
const { POST } = await import("@/app/api/webhooks/polar/route");
const { PAYMENT_COPY, paymentScreenModel } = await import("@/lib/payments/words");
const { settleScheduledPlan } = await import("@/lib/db/plan-change");
const { resolveTenantSubscription } = await import("@/lib/db/billing-subscription");
const { findPolarSubscriptionByExternalId } = await import("@/lib/payments/polar");
const { dayMonthWords } = await import("@/lib/payments/plan-change");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const WEBHOOK_KEY = Buffer.from("polar-sub-test-signing-key-32byte", "utf8");
const TEST_POLAR_WEBHOOK_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;
const TEST_POLAR_TOKEN = "polar_oat_test_sandbox_only";
const ENV_NAMES = [
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SANDBOX",
  "POLAR_API_URL",
  "NEXT_PUBLIC_APP_URL",
];
const savedEnv = new Map();

const SETTING_VALUES = {
  plan_price_starter: "0",
  plan_price_starter_php: "0",
  plan_price_crm_system: "1900",
  plan_price_crm_system_php: "109900",
  plan_price_full_automate: "4900",
  plan_price_full_automate_php: "279900",
  business_slot_price: "2500",
  business_slot_monthly: "1500",
  business_slot_price_php: "145000",
  business_slot_monthly_php: "85000",
};
const SWITCH_KEYS = ["payment_method_paymongo_enabled", "payment_method_polar_enabled"];
const PRODUCT_KEY = "polar_product_plan_full_automate";
const GROWTH_PRODUCT_KEY = "polar_product_plan_crm_system";
const ALL_SAVED_KEYS = [
  ...Object.keys(SETTING_VALUES),
  ...SWITCH_KEYS,
  PRODUCT_KEY,
  GROWTH_PRODUCT_KEY,
];
const savedSettings = new Map();

const tenants = [];
const users = [];
let tenantA;
let ownerA;
let tenantB;
let ownerB;
let tenantC;
let ownerC;
let tenantD;
let tenantE;
let ownerE;
let tenantF;
let ownerF;
let tenantG;
let ownerG;
let tenantH;
let tenantI;
let ownerI;
let tenantJ;
let tenantK;
let tenantL;
let tenantN;
let tenantS;
let tenantT;
let tenantU;
let tenantV;
let tenantW;
let tenantAA;
let tenantX;
let tenantY;
let tenantZ;
let tenantScanL;
let tenantO;
let tenantP;
let tenantQ;
let tenantR;

let server;
let baseUrl;

const subs = new Map();
const customerEmails = new Map();
const sharedEmail = `polar-shared-owner-${stamp}@example.com`;
const patchAmounts = new Map();
const deletePeriodEnds = new Map();
const failPatch = new Set();
const failUncancel = new Set();
const losePatchReply = new Set();
const losePatchWithoutApply = new Set();
const failReadAfterPatch = new Set();
const patchCount = new Map();
let scanPool = [];
const listPagesRead = [];
const failingListPages = new Set();
const forbiddenPatch = new Set();
const calls = [];

async function setSetting(key, value) {
  if (value === null) {
    const { error } = await service.from("system_settings").delete().eq("key", key);
    assert.equal(error, null, String(error));
    return;
  }
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function makeTenant(label, extra = {}) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Polar sub QA ${label} ${stamp}`,
      slug: `polar-sub-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "Asia/Manila",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `polar-sub-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `polar-sub-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
      ...extra,
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantRow, label) {
  const email = `polar-sub-${label}-${stamp}@example.com`;
  const password = `Polar-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  const member = await service.from("tenant_members").insert({
    user_id: user.id,
    tenant_id: tenantRow.id,
    role: "client_admin",
  });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: `Person ${label}`,
      tenant_id: tenantRow.id,
      active_tenant_id: tenantRow.id,
      role: "client_admin",
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));
  return { id: user.id, email };
}

function sessionFor(user, tenantRow) {
  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email,
      profile: { id: user.id, email: user.email, role: "client_admin" },
      tenant: tenantRow,
      role: "client_admin",
      businesses: [
        {
          tenantId: tenantRow.id,
          businessName: tenantRow.business_name,
          role: "client_admin",
          isActive: true,
        },
      ],
    },
  };
}

async function ordersFor(tenantId) {
  const { data, error } = await service
    .from("payment_orders")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: true });
  assert.equal(error, null, String(error));
  return data ?? [];
}

async function tenantRow(tenantId) {
  const { data, error } = await service
    .from("tenants")
    .select(
      "plan, plan_period_end, scheduled_plan, scheduled_plan_at, polar_subscription_id, polar_customer_id",
    )
    .eq("id", tenantId)
    .single();
  assert.equal(error, null, String(error));
  return data;
}

function subscription(id, customerId, externalId, productId = "prod_growth_fake", days = 20) {
  return {
    id,
    status: "active",
    customer: { id: customerId, external_id: externalId },
    product_id: productId,
    current_period_end: new Date(Date.now() + days * 86_400_000).toISOString(),
    cancel_at_period_end: false,
    metadata: { tenant_id: externalId },
  };
}

function startFakePolar() {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      const parsed = new URL(req.url, "http://127.0.0.1");
      const path = parsed.pathname;
      const method = req.method ?? "GET";
      const body = raw ? JSON.parse(raw) : null;
      calls.push({ method, path: `${path}${parsed.search}`, body });

      const send = (status, json) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(json));
      };

      if (method === "GET" && path === "/v1/subscriptions/") {
        const customerId = parsed.searchParams.get("customer_id");
        const page = Number(parsed.searchParams.get("page") ?? 1);
        const limit = Number(parsed.searchParams.get("limit") ?? 10);
        listPagesRead.push(page);
        if (failingListPages.has(page)) return send(500, { detail: "page failed" });
        let items = scanPool.length
          ? scanPool
          : [...subs.values()].filter(
              (row) => row.status === "active" || row.status === "trialing",
            );
        if (customerId && !scanPool.length) {
          items = items.filter((row) => row.customer?.id === customerId);
        }
        const maxPage = Math.max(1, Math.ceil(items.length / limit));
        return send(200, {
          items: items.slice((page - 1) * limit, page * limit),
          pagination: { total_count: items.length, max_page: maxPage },
        });
      }
      if (method === "GET" && path.startsWith("/v1/subscriptions/")) {
        const id = decodeURIComponent(path.slice("/v1/subscriptions/".length));
        if (failReadAfterPatch.has(id) && (patchCount.get(id) ?? 0) > 0) {
          failReadAfterPatch.delete(id);
          return send(500, { detail: "read refused" });
        }
        const row = subs.get(id);
        return row ? send(200, row) : send(404, { detail: "Not Found" });
      }
      if (method === "GET" && path === "/v1/customers/") {
        const email = parsed.searchParams.get("email");
        const id = email ? customerEmails.get(email) : undefined;
        return send(200, { items: id ? [{ id }] : [] });
      }
      if (method === "GET" && path === "/v1/products/") {
        return send(200, { items: [] });
      }
      if (method === "POST" && path === "/v1/checkouts/") {
        const id = `chk_first_${calls.length}`;
        return send(200, { id, url: `https://checkout.polar.test/${id}` });
      }
      if (method === "GET" && path === "/v1/orders/") {
        const subscriptionId = parsed.searchParams.get("subscription_id");
        const amount = patchAmounts.get(subscriptionId);
        const items =
          amount === undefined
            ? []
            : [
                {
                  id: `ord_proration_${subscriptionId}`,
                  subscription_id: subscriptionId,
                  subtotal_amount: amount,
                  total_amount: amount,
                  amount,
                  currency: "usd",
                  created_at: new Date().toISOString(),
                },
              ];
        return send(200, { items });
      }
      if (method === "PATCH" && path.startsWith("/v1/subscriptions/")) {
        const id = decodeURIComponent(path.slice("/v1/subscriptions/".length));
        const row = subs.get(id);
        if (!row) return send(404, { detail: "Not Found" });
        if (failPatch.has(id)) return send(500, { detail: "polar write refused" });
        if (body?.cancel_at_period_end === false && failUncancel.has(id)) {
          return send(500, { detail: "uncancel refused" });
        }
        patchCount.set(id, (patchCount.get(id) ?? 0) + 1);
        if (losePatchWithoutApply.has(id)) {
          req.socket.destroy();
          return undefined;
        }
        if (losePatchReply.has(id)) {
          const applied = {
            ...row,
            product_id: body?.product_id ?? row.product_id,
            charge_amount: patchAmounts.get(id) ?? null,
          };
          subs.set(id, applied);
          req.socket.destroy();
          return undefined;
        }
        if (forbiddenPatch.has(id)) return send(403, { detail: "Insufficient scope" });
        if (body && Object.prototype.hasOwnProperty.call(body, "pending_update") && body.pending_update === null) {
          const next = { ...row, pending_update: null };
          subs.set(id, next);
          return send(200, next);
        }
        if (body?.product_id && body?.proration_behavior === "next_period") {
          const next = {
            ...row,
            pending_update: { product_id: body.product_id, applies_at: row.current_period_end },
            charge_amount: null,
          };
          subs.set(id, next);
          return send(200, next);
        }
        const next =
          body?.cancel_at_period_end === false
            ? { ...row, cancel_at_period_end: false, canceled_at: null, ends_at: null }
            : {
                ...row,
                product_id: body?.product_id ?? row.product_id,
                charge_amount: patchAmounts.get(id) ?? null,
              };
        subs.set(id, next);
        return send(200, next);
      }
      if (method === "DELETE" && path.startsWith("/v1/subscriptions/")) {
        const id = decodeURIComponent(path.slice("/v1/subscriptions/".length));
        const row = subs.get(id);
        if (!row) return send(404, { detail: "Not Found" });
        // Polar keeps the subscription live until the paid period ends.
        const next = {
          ...row,
          cancel_at_period_end: true,
          ends_at: deletePeriodEnds.get(id) ?? row.current_period_end,
          current_period_end: deletePeriodEnds.get(id) ?? row.current_period_end,
        };
        subs.set(id, next);
        return send(200, next);
      }
      return send(500, { detail: `unexpected path ${method} ${path}` });
    });
  });
}

function countCalls(method, prefix) {
  return calls.filter((call) => call.method === method && call.path.startsWith(prefix)).length;
}

function sign(rawBody, options = {}) {
  const id = options.id ?? `wh_${stamp}_${Math.random().toString(36).slice(2)}`;
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  const value = createHmac("sha256", WEBHOOK_KEY)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  return { id, timestamp, signature: `v1,${value}` };
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261215012500_payment_orders.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215016000_polar_payments.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215017000_payment_grace_downgrade.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261216010000_polar_plan_change_receipts.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261223270000_polar_subscription.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261223290000_polar_change_orders.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");

  for (const name of ENV_NAMES) savedEnv.set(name, process.env[name]);

  startFakePolar();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  process.env.POLAR_API_URL = baseUrl;
  process.env.POLAR_ACCESS_TOKEN = TEST_POLAR_TOKEN;
  process.env.POLAR_WEBHOOK_SECRET = TEST_POLAR_WEBHOOK_SECRET;
  process.env.POLAR_SANDBOX = "true";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  const existing = await service
    .from("system_settings")
    .select("key, value")
    .in("key", ALL_SAVED_KEYS);
  assert.equal(existing.error, null, String(existing.error));
  for (const row of existing.data ?? []) savedSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries(SETTING_VALUES)) await setSetting(key, value);
  await setSetting("payment_method_paymongo_enabled", "false");
  await setSetting("payment_method_polar_enabled", "true");
  await setSetting(
    PRODUCT_KEY,
    JSON.stringify({ id: "prod_agency_fake", amountCents: 4900, currency: "USD", interval: "month" }),
  );
  await setSetting(
    GROWTH_PRODUCT_KEY,
    JSON.stringify({ id: "prod_growth_fake", amountCents: 1900, currency: "USD", interval: "month" }),
  );

  tenantA = await makeTenant("a", {
    polar_subscription_id: "sub_live_a",
    polar_customer_id: "cus_a",
  });
  ownerA = await makeUser(tenantA, "owner-a");
  tenantB = await makeTenant("b", { plan: "starter" });
  ownerB = await makeUser(tenantB, "owner-b");
  tenantC = await makeTenant("c", {
    polar_subscription_id: "sub_dead_c",
    polar_customer_id: "cus_c",
  });
  ownerC = await makeUser(tenantC, "owner-c");
  tenantD = await makeTenant("d");

  tenantE = await makeTenant("e");
  ownerE = await makeUser(tenantE, "owner-e");
  tenantF = await makeTenant("f", { polar_subscription_id: "sub_keep_f" });
  ownerF = await makeUser(tenantF, "owner-f");
  tenantG = await makeTenant("g");
  ownerG = await makeUser(tenantG, "owner-g");
  tenantH = await makeTenant("h");
  tenantI = await makeTenant("i");
  ownerI = await makeUser(tenantI, "owner-i");
  tenantJ = await makeTenant("j", {
    polar_subscription_id: "sub_canceled_j",
    polar_customer_id: "cus_j",
  });
  tenantK = await makeTenant("k", {
    plan: "full_automate",
    polar_subscription_id: "sub_live_k",
    polar_customer_id: "cus_k",
  });
  tenantL = await makeTenant("l", {
    plan: "full_automate",
    polar_subscription_id: "sub_live_l",
    polar_customer_id: "cus_l",
  });
  tenantN = await makeTenant("n", {
    polar_subscription_id: "sub_cancel_n",
    polar_customer_id: "cus_n",
  });
  tenantO = await makeTenant("o", {
    polar_subscription_id: "sub_live_o",
    polar_customer_id: "cus_o",
  });
  tenantP = await makeTenant("p", {
    polar_subscription_id: "sub_live_p",
    polar_customer_id: "cus_p",
    scheduled_plan: "starter",
    scheduled_plan_at: new Date(Date.now() + 9 * 86_400_000).toISOString(),
  });
  tenantQ = await makeTenant("q", {
    polar_subscription_id: "sub_live_q",
    polar_customer_id: "cus_q",
    scheduled_plan: "starter",
    scheduled_plan_at: new Date(Date.now() + 11 * 86_400_000).toISOString(),
  });
  tenantR = await makeTenant("r", {
    polar_subscription_id: "sub_live_r",
    polar_customer_id: "cus_r",
    scheduled_plan: "starter",
    scheduled_plan_at: new Date(Date.now() + 13 * 86_400_000).toISOString(),
  });
  tenantScanL = await makeTenant("scanl");
  tenantS = await makeTenant("s", {
    scheduled_plan: "starter",
    scheduled_plan_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
  });
  tenantT = await makeTenant("t");
  tenantU = await makeTenant("u", {
    polar_subscription_id: "sub_live_u",
    polar_customer_id: "cus_u",
  });
  tenantV = await makeTenant("v", {
    polar_subscription_id: "sub_live_v",
    polar_customer_id: "cus_v",
  });
  tenantW = await makeTenant("w", {
    polar_subscription_id: "sub_live_w",
    polar_customer_id: "cus_w",
  });
  tenantAA = await makeTenant("aa", {
    polar_subscription_id: "sub_live_aa",
    polar_customer_id: "cus_aa",
  });
  tenantX = await makeTenant("x", {
    plan: "full_automate",
    polar_subscription_id: "sub_live_x",
    polar_customer_id: "cus_x",
    plan_period_end: "2027-01-20T00:00:00.000Z",
  });
  tenantY = await makeTenant("y", {
    plan: "full_automate",
    polar_subscription_id: "sub_live_y",
    polar_customer_id: "cus_y",
  });
  tenantZ = await makeTenant("z", {
    plan: "full_automate",
    polar_subscription_id: "sub_live_z",
    polar_customer_id: "cus_z",
  });

  subs.set("sub_live_a", subscription("sub_live_a", "cus_a", tenantA.id));
  patchAmounts.set("sub_live_a", 2200);
  subs.set("sub_live_e", subscription("sub_live_e", "cus_e", tenantE.id));
  patchAmounts.set("sub_live_e", 1500);
  subs.set("sub_keep_f", subscription("sub_keep_f", "cus_f", tenantF.id));
  subs.set(
    "sub_live_g",
    subscription("sub_live_g", "cus_g", tenantG.id, "prod_agency_fake"),
  );
  customerEmails.set(sharedEmail, "cus_shared_h");
  subs.set("sub_shared_h", subscription("sub_shared_h", "cus_shared_h", tenantH.id));
  subs.set("sub_canceled_j", {
    ...subscription("sub_canceled_j", "cus_j", tenantJ.id),
    status: "canceled",
  });
  subs.set("sub_live_k", subscription("sub_live_k", "cus_k", tenantK.id, "prod_agency_fake"));
  subs.set("sub_live_l", subscription("sub_live_l", "cus_l", tenantL.id, "prod_agency_fake"));
  subs.set("sub_cancel_n", subscription("sub_cancel_n", "cus_n", tenantN.id));
  subs.set("sub_live_o", subscription("sub_live_o", "cus_o", tenantO.id));
  subs.set("sub_live_p", {
    ...subscription("sub_live_p", "cus_p", tenantP.id),
    cancel_at_period_end: true,
  });
  subs.set("sub_live_q", subscription("sub_live_q", "cus_q", tenantQ.id));
  subs.set("sub_live_r", {
    ...subscription("sub_live_r", "cus_r", tenantR.id),
    cancel_at_period_end: true,
  });
  subs.set("sub_live_u", subscription("sub_live_u", "cus_u", tenantU.id));
  patchAmounts.set("sub_live_u", 2200);
  subs.set("sub_live_v", subscription("sub_live_v", "cus_v", tenantV.id));
  subs.set("sub_live_w", subscription("sub_live_w", "cus_w", tenantW.id));
  subs.set("sub_live_aa", subscription("sub_live_aa", "cus_aa", tenantAA.id, "prod_growth_fake", 20));
  subs.set("sub_live_x", {
    ...subscription("sub_live_x", "cus_x", tenantX.id, "prod_agency_fake", 22),
    current_period_end: "2027-01-16T00:00:00.000Z",
  });
  subs.set("sub_live_y", {
    ...subscription("sub_live_y", "cus_y", tenantY.id, "prod_agency_fake", 22),
    current_period_end: "2027-02-16T00:00:00.000Z",
    pending_update: { product_id: "prod_growth_fake", applies_at: "2027-02-16T00:00:00.000Z" },
  });
  subs.set("sub_live_z", subscription("sub_live_z", "cus_z", tenantZ.id, "prod_agency_fake", 22));
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const tenantId of tenants) {
    await service.from("payment_orders").delete().eq("tenant_id", tenantId);
    await service.from("activity_log").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("business_slots").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  for (const key of ALL_SAVED_KEYS) {
    await setSetting(key, savedSettings.has(key) ? savedSettings.get(key) : null);
  }
  for (const name of ENV_NAMES) {
    const value = savedEnv.get(name);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await db.close();
});

test("a stored subscription is changed with PATCH, not a checkout, and one order records Polar's charge", async () => {
  const beforeOrders = (await ordersFor(tenantA.id)).length;
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeCheckout = countCalls("POST", "/v1/checkouts");

  currentSession = sessionFor(ownerA, tenantA);
  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));

  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 1, "one PATCH was sent");
  assert.equal(countCalls("POST", "/v1/checkouts"), beforeCheckout, "no checkout was opened");
  const patch = calls.filter((call) => call.method === "PATCH").at(-1);
  assert.equal(patch.path, "/v1/subscriptions/sub_live_a");
  assert.deepEqual(patch.body, { product_id: "prod_agency_fake", proration_behavior: "invoice" });

  const orders = (await ordersFor(tenantA.id)).filter((row) => row.kind === "plan_upgrade");
  assert.equal(orders.length, beforeOrders + 1, "one order was recorded");
  const order = orders.at(-1);
  assert.equal(order.amount_cents, 2200, "the order holds Polar's charge, not the full price");
  assert.equal(order.currency, "USD");
  assert.equal(order.status, "paid");
  assert.equal(order.provider, "polar");

  const row = await tenantRow(tenantA.id);
  assert.equal(row.plan, "full_automate", "the new plan starts at once");
  assert.equal(row.polar_subscription_id, "sub_live_a");
  assert.ok(row.plan_period_end, "the renewal date is stored");

  assert.match(result.notice ?? "", /You are on Agency now\./);
  assert.match(result.notice ?? "", /\$22 today/);
  assert.match(result.notice ?? "", /next bill is \$49 on/);
  assert.equal(receiptCalls.length, 0, "no checkout receipt is sent for a change");
});

test("a business with no stored ids is found through its customer's external id, then changed", async () => {
  currentSession = sessionFor(ownerE, tenantE);
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantE.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 1, "one PATCH was sent");

  const row = await tenantRow(tenantE.id);
  assert.equal(row.polar_subscription_id, "sub_live_e", "the found id is stored");
  assert.equal(row.polar_customer_id, "cus_e");
  assert.equal(row.plan, "full_automate");

  const orders = (await ordersFor(tenantE.id)).filter((order) => order.kind === "plan_upgrade");
  assert.equal(orders.length, beforeOrders + 1);
  assert.equal(orders.at(-1).amount_cents, 1500);
});

test("a business Polar already bills on the target plan is synced, with no second change and no charge", async () => {
  currentSession = sessionFor(ownerG, tenantG);
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantG.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch, "no Polar write");
  assert.equal((await ordersFor(tenantG.id)).length, beforeOrders, "no order");

  const row = await tenantRow(tenantG.id);
  assert.equal(row.plan, "full_automate", "the paid plan is reflected");
  assert.equal(row.polar_subscription_id, "sub_live_g");
  assert.match(result.notice ?? "", /Nothing extra was charged today/);
});

test("a Starter up-move starts a first checkout, and the paid webhook ends on the higher plan", async () => {
  currentSession = sessionFor(ownerB, tenantB);
  const beforeCheckout = countCalls("POST", "/v1/checkouts");
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeDelete = countCalls("DELETE", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantB.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.ok(
    result.checkoutUrl?.startsWith("https://checkout.polar.test/"),
    "a first purchase checkout was opened",
  );
  assert.equal(countCalls("POST", "/v1/checkouts"), beforeCheckout + 1, "one checkout was opened");
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch, "no subscription to change");
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeDelete);

  const orders = (await ordersFor(tenantB.id)).filter((row) => row.kind === "plan_upgrade");
  assert.equal(orders.length, beforeOrders + 1, "one pending order was recorded");
  const order = orders.at(-1);
  assert.equal(order.status, "pending", "nothing is granted before payment");
  assert.equal(order.amount_cents, 4900, "the order charges the target plan price");
  assert.equal(order.currency, "USD");
  assert.equal(order.provider, "polar");
  assert.equal((await tenantRow(tenantB.id)).plan, "starter", "the plan waits for the payment");

  const subscriptionId = `sub_first_${stamp}`;
  const raw = JSON.stringify({
    type: "order.paid",
    data: {
      id: `evt_first_${stamp}`,
      metadata: {
        order_id: order.id,
        tenant_id: tenantB.id,
        kind: "plan_upgrade",
        plan: "full_automate",
      },
      subtotal_amount: 4900,
      total_amount: 4900,
      currency: "usd",
      product_id: "prod_agency_fake",
      customer: { id: `cus_first_${stamp}`, external_id: tenantB.id },
      external_customer_id: tenantB.id,
      subscription_id: subscriptionId,
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 200, "the payment was fulfilled");

  const row = await tenantRow(tenantB.id);
  assert.equal(row.plan, "full_automate", "the higher plan starts after payment");
  assert.equal(row.polar_subscription_id, subscriptionId);
  assert.equal((await ordersFor(tenantB.id)).filter((item) => item.status === "paid").length, 1);
});

test("cancel sends DELETE, keeps the plan until the end date, and the shared move to Starter runs then", async () => {
  const cancelIso = new Date(Date.now() + 12 * 86_400_000).toISOString();
  deletePeriodEnds.set("sub_live_a", cancelIso);
  currentSession = sessionFor(ownerA, { ...tenantA, plan: "full_automate" });
  const beforeDelete = countCalls("DELETE", "/v1/subscriptions/");

  const result = await cancelSubscriptionAction({});
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeDelete + 1, "one DELETE was sent");

  const unchanged = await tenantRow(tenantA.id);
  assert.equal(unchanged.plan, "full_automate", "the plan stays until the end date");
  assert.equal(unchanged.scheduled_plan, "starter");
  assert.equal(
    new Date(unchanged.scheduled_plan_at).getTime(),
    new Date(cancelIso).getTime(),
    "the move is set for the Polar period end",
  );
  const dateWords = dayMonthWords(cancelIso, "Asia/Manila");
  assert.match(result.notice ?? "", new RegExp(`stays on until ${dateWords}`));

  const activity = await service
    .from("activity_log")
    .select("action, target_label")
    .eq("tenant_id", tenantA.id)
    .eq("action", "plan.changed");
  assert.equal(activity.error, null, String(activity.error));
  assert.ok(activity.data.length >= 1, "an activity row was written");
  assert.match(activity.data.at(-1).target_label, /Starter/);

  await service
    .from("tenants")
    .update({ scheduled_plan_at: new Date(Date.now() - 60_000).toISOString() })
    .eq("id", tenantA.id);
  const settled = await settleScheduledPlan(tenantA.id);
  assert.equal(settled.ok, true, JSON.stringify(settled));
  assert.equal(settled.data.changed, true, "the due move ran");
  assert.equal((await tenantRow(tenantA.id)).plan, "starter", "the account is Starter on that date");
});

test("keep my subscription sends the uncancel PATCH, clears the move, and keeps the plan", async () => {
  const cancelIso = new Date(Date.now() + 15 * 86_400_000).toISOString();
  deletePeriodEnds.set("sub_keep_f", cancelIso);
  currentSession = sessionFor(ownerF, tenantF);
  const canceled = await cancelSubscriptionAction({});
  assert.equal(canceled.error, null, JSON.stringify(canceled));
  assert.equal((await tenantRow(tenantF.id)).scheduled_plan, "starter");

  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const result = await keepSubscriptionAction({});
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 1);
  const patch = calls.filter((call) => call.method === "PATCH").at(-1);
  assert.equal(patch.path, "/v1/subscriptions/sub_keep_f");
  assert.deepEqual(patch.body, { cancel_at_period_end: false });

  const row = await tenantRow(tenantF.id);
  assert.equal(row.plan, "crm_system", "the plan stays");
  assert.equal(row.scheduled_plan, null, "the move to Starter is removed");
  assert.equal(row.scheduled_plan_at, null);
  assert.match(result.notice ?? "", /Subscription kept/);
});

test("a dead stored subscription id is not trusted: one fallback, then the plain line", async () => {
  currentSession = sessionFor(ownerC, tenantC);
  const beforeDeadRead = countCalls("GET", "/v1/subscriptions/sub_dead_c");
  const beforeList = countCalls("GET", "/v1/subscriptions/?limit=100&page=1");
  const beforeCustomerList = countCalls("GET", "/v1/subscriptions/?customer_id=cus_c");
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantC.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.changeUnavailable);
  assert.equal(countCalls("GET", "/v1/subscriptions/sub_dead_c"), beforeDeadRead + 1);
  assert.equal(
    countCalls("GET", "/v1/subscriptions/?limit=100&page=1"),
    beforeList + 1,
    "the subscription list is scanned once",
  );
  assert.equal(
    countCalls("GET", "/v1/subscriptions/?customer_id=cus_c"),
    beforeCustomerList + 1,
    "the customer fallback runs once",
  );
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch, "no Polar write");
  assert.equal((await ordersFor(tenantC.id)).length, beforeOrders);
  assert.equal((await tenantRow(tenantC.id)).plan, "crm_system");
});

test("a shared login email cannot point cancel at another business's subscription", async () => {
  currentSession = sessionFor(ownerI, tenantI);
  currentSession = { ...currentSession, data: { ...currentSession.data, email: sharedEmail } };
  const beforeDelete = countCalls("DELETE", "/v1/subscriptions/");
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeEmailReads = calls.filter(
    (call) => call.method === "GET" && call.path.includes("email="),
  ).length;

  const result = await cancelSubscriptionAction({});
  assert.equal(result.error, PAYMENT_COPY.changeUnavailable);
  assert.equal(
    result.error,
    "The plan could not be changed right now. Nothing changed. Ask the platform team for help.",
  );
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeDelete, "nothing was cancelled");
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch, "nothing was changed");
  assert.equal(
    calls.filter((call) => call.method === "GET" && call.path.includes("email=")).length,
    beforeEmailReads,
    "Polar is never read by email",
  );

  const a = await tenantRow(tenantI.id);
  assert.equal(a.polar_subscription_id, null, "the other business's subscription id is not stored");
  assert.equal(a.polar_customer_id, null);
  assert.equal(a.plan, "crm_system");
  assert.equal(subs.get("sub_shared_h")?.status, "active", "the other business keeps its plan");
  assert.equal((await tenantRow(tenantH.id)).polar_subscription_id, null);
});

test("a stored subscription Polar reports as cancelled is not sent to Polar again", async () => {
  currentSession = sessionFor(ownerI, tenantJ);
  const beforeDelete = countCalls("DELETE", "/v1/subscriptions/");
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const endIso = subs.get("sub_canceled_j").current_period_end;

  const result = await cancelSubscriptionAction({});
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeDelete, "no cancel was sent");
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch);

  const row = await tenantRow(tenantJ.id);
  assert.equal(row.plan, "crm_system", "the plan stays until the period end");
  assert.equal(row.scheduled_plan, "starter");
  assert.equal(new Date(row.scheduled_plan_at).getTime(), new Date(endIso).getTime());
  assert.match(result.notice ?? "", /stays on until/);
});

test("a scheduled down-move points Polar at the lower plan, and Stay puts it back", async () => {
  currentSession = sessionFor(ownerI, tenantK);
  const before = await tenantRow(tenantK.id);
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");

  const scheduled = await schedulePlanChangeAction({ plan: "crm_system", provider: "polar" });
  assert.equal(scheduled.error, null, JSON.stringify(scheduled));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 1, "one PATCH was sent");
  const down = calls.filter((call) => call.method === "PATCH").at(-1);
  assert.equal(down.path, "/v1/subscriptions/sub_live_k");
  assert.deepEqual(down.body, { product_id: "prod_growth_fake", proration_behavior: "next_period" });

  const moved = await tenantRow(tenantK.id);
  assert.equal(moved.plan, "full_automate", "the plan stays until the date");
  assert.equal(moved.scheduled_plan, "crm_system");
  assert.ok(moved.plan_period_end, "the paid period end is known");

  const stayed = await stayOnPlanAction({});
  assert.equal(stayed.error, null, JSON.stringify(stayed));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 2, "one PATCH put it back");
  const back = calls.filter((call) => call.method === "PATCH").at(-1);
  assert.equal(back.path, "/v1/subscriptions/sub_live_k");
  // Polar drops a scheduled change only through its own field, not a product move.
  assert.deepEqual(back.body, { pending_update: null });

  const kept = await tenantRow(tenantK.id);
  assert.equal(kept.plan, "full_automate", "the current plan stays");
  assert.equal(kept.scheduled_plan, null, "the move is cleared");
  assert.equal(kept.scheduled_plan_at, null);
  assert.equal(
    kept.plan_period_end,
    moved.plan_period_end,
    "Stay does not move the paid period",
  );
  assert.match(stayed.notice ?? "", /^Stays on Agency\. Nothing changes on /);

  const activity = await service
    .from("activity_log")
    .select("action, target_label")
    .eq("tenant_id", tenantK.id)
    .eq("action", "plan.changed");
  assert.equal(activity.error, null, String(activity.error));
  assert.ok(activity.data.length >= 1, "an activity row was written");
  assert.equal(activity.data.at(-1).target_label, "Agency");
});

test("a refused Polar change leaves the down-move unscheduled with one plain line", async () => {
  failPatch.add("sub_live_l");
  currentSession = sessionFor(ownerI, tenantL);
  const before = await tenantRow(tenantL.id);

  const result = await schedulePlanChangeAction({ plan: "crm_system", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.schedulePolarFailed);
  assert.equal(
    result.error,
    "The plan move could not be set up at Polar. Nothing changed. Ask the platform team for help.",
  );

  const row = await tenantRow(tenantL.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(row.scheduled_plan, null, "nothing was scheduled");
  assert.equal(row.scheduled_plan_at, null);
  assert.equal(
    new Date(row.plan_period_end).getTime(),
    new Date(subs.get("sub_live_l").current_period_end).getTime(),
    "the live period end is saved even when the move is refused",
  );
});

test("a cancel Polar already holds finishes without a second DELETE", async () => {
  const cancelIso = new Date(Date.now() + 18 * 86_400_000).toISOString();
  subs.set("sub_shared_h", {
    ...subs.get("sub_shared_h"),
    cancel_at_period_end: true,
    current_period_end: cancelIso,
  });
  currentSession = sessionFor(ownerI, tenantH);
  const beforeDelete = countCalls("DELETE", "/v1/subscriptions/");

  const result = await cancelSubscriptionAction({});
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeDelete, "no second DELETE");

  const row = await tenantRow(tenantH.id);
  assert.equal(row.plan, "crm_system", "the plan stays until the end date");
  assert.equal(row.scheduled_plan, "starter");
  assert.equal(
    new Date(row.scheduled_plan_at).getTime(),
    new Date(cancelIso).getTime(),
    "the move is set for the live period end",
  );
  assert.match(result.notice ?? "", /stays on until/);

  const activity = await service
    .from("activity_log")
    .select("target_label")
    .eq("tenant_id", tenantH.id)
    .eq("action", "plan.changed");
  assert.equal(activity.error, null, String(activity.error));
  assert.ok(activity.data.length >= 1, "the activity row is written");
});

test("a subscription.canceled webhook alone schedules Starter on its period end", async () => {
  const endIso = new Date(Date.now() + 22 * 86_400_000).toISOString();
  const raw = JSON.stringify({
    type: "subscription.canceled",
    data: {
      id: "sub_cancel_n",
      status: "canceled",
      current_period_end: endIso,
      customer: { id: "cus_n", external_id: tenantN.id },
      metadata: { tenant_id: tenantN.id },
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 202);

  const row = await tenantRow(tenantN.id);
  assert.equal(row.plan, "crm_system", "no free month: Starter is scheduled");
  assert.equal(row.scheduled_plan, "starter");
  assert.equal(new Date(row.scheduled_plan_at).getTime(), new Date(endIso).getTime());
  assert.equal(new Date(row.plan_period_end).getTime(), new Date(endIso).getTime());
});

test("a resolve stores the live period end on the business", async () => {
  const { resolveTenantSubscription } = await import("@/lib/db/billing-subscription");
  await service.from("tenants").update({ plan_period_end: null }).eq("id", tenantG.id);

  const resolved = await resolveTenantSubscription(service, tenantG.id);
  assert.equal(resolved.ok, true, JSON.stringify(resolved));

  const row = await tenantRow(tenantG.id);
  assert.equal(
    new Date(row.plan_period_end).getTime(),
    new Date(subs.get("sub_live_g").current_period_end).getTime(),
    "the live period end is stored on resolve",
  );
});

test("a cancel on any day schedules Starter for the stored period end", async () => {
  currentSession = sessionFor(ownerI, tenantO);
  const liveEnd = subs.get("sub_live_o").current_period_end;

  const result = await cancelSubscriptionAction({});
  assert.equal(result.error, null, JSON.stringify(result));

  const row = await tenantRow(tenantO.id);
  assert.equal(row.scheduled_plan, "starter");
  assert.equal(
    new Date(row.scheduled_plan_at).getTime(),
    new Date(liveEnd).getTime(),
    "Starter starts at the paid period end, not today",
  );
  assert.notEqual(
    new Date(row.scheduled_plan_at).toISOString().slice(0, 10),
    new Date().toISOString().slice(0, 10),
  );
});

test("a subscription.updated event moves the stored period end", async () => {
  const endIso = new Date(Date.now() + 25 * 86_400_000).toISOString();
  const raw = JSON.stringify({
    type: "subscription.updated",
    data: {
      id: "sub_update_d",
      status: "active",
      current_period_end: endIso,
      customer: { id: "cus_update_d", external_id: tenantD.id },
      metadata: { tenant_id: tenantD.id },
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 202);

  const row = await tenantRow(tenantD.id);
  assert.equal(new Date(row.plan_period_end).getTime(), new Date(endIso).getTime());
  assert.equal(row.polar_subscription_id, "sub_update_d");
});

test("an upgrade after a cancel clears the Starter move and un-cancels at Polar", async () => {
  currentSession = sessionFor(ownerI, tenantP);
  const uncancels = () =>
    calls.filter((call) => call.method === "PATCH" && call.body?.cancel_at_period_end === false).length;
  const beforeUncancel = uncancels();

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.doesNotMatch(result.notice ?? "", /old ending could not be removed/);
  assert.equal(uncancels(), beforeUncancel + 1, "one uncancel PATCH was sent");

  const row = await tenantRow(tenantP.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(row.scheduled_plan, null, "the move to Starter is cleared");
  assert.equal(row.scheduled_plan_at, null);
  assert.equal(subs.get("sub_live_p").cancel_at_period_end, false, "Polar no longer ends it");
});

test("an upgrade clears a lower scheduled plan even when Polar holds no cancel", async () => {
  currentSession = sessionFor(ownerI, tenantQ);

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));

  const row = await tenantRow(tenantQ.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(row.scheduled_plan, null, "the old scheduled move is cleared");
  assert.equal(row.scheduled_plan_at, null);
});

test("a refused uncancel keeps the plan, says so plainly and leaves the row honest", async () => {
  failUncancel.add("sub_live_r");
  currentSession = sessionFor(ownerI, tenantR);

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.match(result.notice ?? "", /old ending could not be removed at Polar/);

  const row = await tenantRow(tenantR.id);
  assert.equal(row.plan, "full_automate", "the paid plan still starts");
  assert.equal(row.scheduled_plan, "starter", "the row keeps the ending Polar still holds");
  assert.equal(subs.get("sub_live_r").cancel_at_period_end, true);
});

test("a paid order.paid upgrade also clears an old scheduled move", async () => {
  const inserted = await service
    .from("payment_orders")
    .insert({
      tenant_id: tenantS.id,
      user_id: ownerI.id,
      provider: "polar",
      kind: "plan_upgrade",
      plan: "full_automate",
      amount_cents: 4900,
      currency: "USD",
      status: "pending",
    })
    .select("id")
    .single();
  assert.equal(inserted.error, null, String(inserted.error));
  const order = inserted.data;

  const raw = JSON.stringify({
    type: "order.paid",
    data: {
      id: `evt_upgrade_${stamp}`,
      metadata: {
        order_id: order.id,
        tenant_id: tenantS.id,
        kind: "plan_upgrade",
        plan: "full_automate",
      },
      subtotal_amount: 4900,
      total_amount: 4900,
      currency: "usd",
      product_id: "prod_agency_fake",
      customer: { id: `cus_upgrade_${stamp}`, external_id: tenantS.id },
      external_customer_id: tenantS.id,
      subscription_id: `sub_upgrade_${stamp}`,
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 200);

  const row = await tenantRow(tenantS.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(row.scheduled_plan, null, "the old schedule is cleared on the paid path");
});

test("a subscription on page one is found without reading page two", async () => {
  const target = subscription("sub_scan_first", "cus_scan_first", tenantT.id);
  scanPool = [
    target,
    ...Array.from({ length: 149 }, (_, index) =>
      subscription(`sub_filler_${index}`, `cus_filler_${index}`, `other_${index}`),
    ),
  ];
  listPagesRead.length = 0;
  const found = await findPolarSubscriptionByExternalId(tenantT.id);
  assert.equal(found.ok, true);
  assert.equal(found.data.id, "sub_scan_first");
  assert.deepEqual(listPagesRead, [1], "page two was never read");
  scanPool = [];
});

test("a subscription on page three is found by paging", async () => {
  scanPool = Array.from({ length: 250 }, (_, index) =>
    index === 249
      ? subscription("sub_scan_third", "cus_scan_third", tenantT.id)
      : subscription(`sub_deep_${index}`, `cus_deep_${index}`, `other_${index}`),
  );
  listPagesRead.length = 0;
  const found = await findPolarSubscriptionByExternalId(tenantT.id);
  assert.equal(found.ok, true);
  assert.equal(found.data.id, "sub_scan_third");
  assert.deepEqual(listPagesRead, [1, 2, 3]);
  scanPool = [];
});

test("no match after the page limit returns not found and logs the limit line", async () => {
  scanPool = Array.from({ length: 2050 }, (_, index) =>
    subscription(`sub_bulk_${index}`, `cus_bulk_${index}`, `other_${index}`),
  );
  listPagesRead.length = 0;
  const resolved = await resolveTenantSubscription(service, tenantScanL.id);
  assert.equal(resolved.ok, true, JSON.stringify(resolved));
  assert.equal(resolved.data, null, "no subscription is claimed");
  assert.equal(listPagesRead.length, 20, "the scan stopped at its page limit");

  const { data: events } = await service
    .from("health_events")
    .select("code, message, detail")
    .eq("tenant_id", tenantScanL.id)
    .eq("code", "CRM_POLAR_SCAN_LIMIT");
  assert.equal(events.length, 1, "one limit line was logged");
  assert.equal(events[0].detail.pagesRead, 20);
  assert.match(events[0].message, /page limit/);
  scanPool = [];
});

test("a failed second page returns the plain failure", async () => {
  scanPool = Array.from({ length: 150 }, (_, index) =>
    subscription(`sub_err_${index}`, `cus_err_${index}`, `other_${index}`),
  );
  failingListPages.add(2);
  const found = await findPolarSubscriptionByExternalId(tenantT.id);
  assert.equal(found.ok, false);
  assert.equal(found.reason, "provider_error");
  failingListPages.clear();
  scanPool = [];
});

test("a paid event with two open orders records the amount on the order its metadata names", async () => {
  const rows = await service
    .from("payment_orders")
    .insert([
      {
        tenant_id: tenantT.id,
        user_id: ownerI.id,
        provider: "polar",
        kind: "plan_upgrade",
        plan: "crm_system",
        amount_cents: 1900,
        currency: "USD",
        status: "pending",
      },
      {
        tenant_id: tenantT.id,
        user_id: ownerI.id,
        provider: "polar",
        kind: "plan_upgrade",
        plan: "full_automate",
        amount_cents: 4900,
        currency: "USD",
        status: "pending",
      },
    ])
    .select("id, plan");
  assert.equal(rows.error, null, String(rows.error));
  const growth = rows.data.find((row) => row.plan === "crm_system");
  const agency = rows.data.find((row) => row.plan === "full_automate");

  const raw = JSON.stringify({
    type: "order.paid",
    data: {
      id: `evt_two_${stamp}`,
      metadata: { order_id: agency.id, tenant_id: tenantT.id, kind: "plan_upgrade" },
      subtotal_amount: 4900,
      total_amount: 4900,
      currency: "usd",
      product_id: "prod_agency_fake",
      customer: { id: "cus_two", external_id: tenantT.id },
      subscription_id: `sub_two_${stamp}`,
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 200);

  const after = await ordersFor(tenantT.id);
  const paid = after.filter((row) => row.status === "paid");
  assert.equal(paid.length, 1, "one order was paid");
  assert.equal(paid[0].id, agency.id, "the right order received the money");
  assert.equal(after.find((row) => row.id === growth.id).status, "pending", "the other stays open");
  assert.equal(paid[0].amount_cents, 4900);
});

test("a PATCH whose reply is lost but applied reads back as a success", async () => {
  losePatchReply.add("sub_live_u");
  currentSession = sessionFor(ownerI, tenantU);

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.match(result.notice ?? "", /being confirmed/);

  const row = await tenantRow(tenantU.id);
  assert.equal(row.plan, "full_automate", "the plan moved after the read-back");
  assert.equal(subs.get("sub_live_u").product_id, "prod_agency_fake");
});

test("a PATCH whose reply is lost and not applied keeps the plain failure", async () => {
  losePatchWithoutApply.add("sub_live_v");
  currentSession = sessionFor(ownerI, tenantV);

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.changeUnavailable);
  assert.equal((await tenantRow(tenantV.id)).plan, "crm_system");
});

test("a lost reply with a failed read says the state is not known yet", async () => {
  losePatchWithoutApply.add("sub_live_w");
  failReadAfterPatch.add("sub_live_w");
  currentSession = sessionFor(ownerI, tenantW);

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.changeUnknown);
  assert.match(result.error ?? "", /not confirmed yet/);
  assert.equal((await tenantRow(tenantW.id)).plan, "crm_system", "the row is not guessed forward");
});

test("the signed webhook fills both Polar ids on the business", async () => {
  const subscriptionId = `sub_hook_${stamp}`;
  const customerId = `cus_hook_${stamp}`;
  const raw = JSON.stringify({
    type: "subscription.active",
    data: {
      id: subscriptionId,
      status: "active",
      customer: { id: customerId, external_id: tenantD.id },
      metadata: { tenant_id: tenantD.id },
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.equal(response.status, 202);

  const row = await tenantRow(tenantD.id);
  assert.equal(row.polar_subscription_id, subscriptionId);
  assert.equal(row.polar_customer_id, customerId);
});

test("the state card says paid, cancelled with a keep button, or a scheduled change", () => {
  const catalog = {
    slotOnceCents: null,
    slotMonthlyCents: null,
    slotOncePhpCentavos: null,
    slotMonthlyPhpCentavos: null,
    plans: {
      starter: { limit: 1, staffLimit: 1, priceCents: 0, pricePhpCentavos: 0 },
      crm_system: { limit: 3, staffLimit: 3, priceCents: 1900, pricePhpCentavos: 109900 },
      full_automate: { limit: 10, staffLimit: 10, priceCents: 4900, pricePhpCentavos: 279900 },
    },
  };
  const methods = [
    { id: "polar", label: "Polar", enabled: true, configured: true, available: true, missingLine: null },
  ];
  const periodEnd = "2026-12-27T20:11:15.693Z";
  const dateWords = dayMonthWords(periodEnd, "Asia/Manila");

  const paid = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    periodEnd,
    timezone: "Asia/Manila",
    paidProvider: "polar",
  });
  assert.equal(paid.state.visible, true);
  assert.equal(paid.state.kind, "paid");
  assert.equal(paid.state.body, `Growth is paid until ${dateWords}. It renews on that date.`);
  assert.equal(paid.state.canKeep, false);

  const cancelled = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    periodEnd,
    scheduledPlan: "starter",
    scheduledPlanAt: periodEnd,
    timezone: "Asia/Manila",
    paidProvider: "polar",
  });
  assert.equal(cancelled.state.kind, "cancelled");
  assert.equal(cancelled.state.canKeep, true);
  assert.match(cancelled.state.body, new RegExp(`stays on until ${dateWords}`));

  const scheduled = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    periodEnd,
    scheduledPlan: "full_automate",
    scheduledPlanAt: periodEnd,
    timezone: "Asia/Manila",
    paidProvider: "polar",
  });
  assert.equal(scheduled.state.kind, "scheduled");
  assert.match(scheduled.state.body, new RegExp(`Agency starts on ${dateWords}`));
  assert.equal(scheduled.state.canKeep, false);
  assert.equal(scheduled.state.canStay, true, "a scheduled down-move can be undone");
  assert.equal(cancelled.state.canStay, false);
  assert.equal(paid.state.canStay, false);
  assert.equal(paid.cancel.visible, true, "Polar keeps its cancel press");

  const paymongo = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    periodEnd,
    timezone: "Asia/Manila",
    paidProvider: "paymongo",
  });
  assert.equal(paymongo.state.kind, "paid");
  assert.match(paymongo.state.body, /paid through PayMongo until/);
  assert.match(paymongo.state.body, /Reply to the email that sent your receipt/);
  assert.equal(paymongo.cancel.visible, false, "no Polar cancel press for a PayMongo plan");

  const none = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
    methods,
    timezone: "Asia/Manila",
    paidProvider: null,
  });
  assert.equal(none.state.kind, "paid");
  assert.equal(none.state.title, "No live subscription");
  assert.match(none.state.body, /no live subscription here/);
  assert.equal(none.cancel.visible, false);
});

test("an upgrade names Polar's own next bill date, not a date this app counted", async () => {
  currentSession = sessionFor(ownerI, tenantAA);
  const liveEnd = subs.get("sub_live_aa").current_period_end;
  const polarDate = dayMonthWords(liveEnd, "Asia/Manila");

  const preview = await previewPlanChangeAction({ plan: "full_automate", provider: "polar" });
  assert.equal(preview.error, null, JSON.stringify(preview));
  assert.equal(preview.preview.periodEndWords, polarDate);
  assert.match(preview.preview.confirmation, new RegExp(`on ${polarDate}, the day the provider already bills you`));

  const changed = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(changed.error, null, JSON.stringify(changed));
  assert.match(changed.notice ?? "", new RegExp(`on ${polarDate}`));

  const row = await tenantRow(tenantAA.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(new Date(row.plan_period_end).getTime(), new Date(liveEnd).getTime());
});

test("a downgrade stores the day Polar will bill, not the stale row date", async () => {
  currentSession = sessionFor(ownerI, tenantX);
  const polarEnd = subs.get("sub_live_x").current_period_end;

  const scheduled = await schedulePlanChangeAction({ plan: "crm_system", provider: "polar" });
  assert.equal(scheduled.error, null, JSON.stringify(scheduled));
  assert.match(scheduled.confirmation ?? "", new RegExp(dayMonthWords(polarEnd, "Asia/Manila")));

  const row = await tenantRow(tenantX.id);
  assert.equal(row.plan, "full_automate", "the plan stays until the date");
  assert.equal(row.scheduled_plan, "crm_system");
  assert.equal(
    new Date(row.scheduled_plan_at).getTime(),
    new Date(polarEnd).getTime(),
    "the date is Polar's, not the stale row date",
  );
  assert.equal(new Date(row.plan_period_end).getTime(), new Date(polarEnd).getTime());
  assert.deepEqual(subs.get("sub_live_x").pending_update, {
    product_id: "prod_growth_fake",
    applies_at: polarEnd,
  });
});

test("Stay cancels the change at Polar with Polar's own undo and keeps the plan", async () => {
  currentSession = sessionFor(ownerI, tenantX);
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");

  const stayed = await stayOnPlanAction({});
  assert.equal(stayed.error, null, JSON.stringify(stayed));
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch + 1);
  assert.deepEqual(calls.filter((call) => call.method === "PATCH").at(-1).body, {
    pending_update: null,
  });
  assert.equal(subs.get("sub_live_x").pending_update, null, "Polar drops the change");

  const row = await tenantRow(tenantX.id);
  assert.equal(row.plan, "full_automate");
  assert.equal(row.scheduled_plan, null);
  assert.equal(row.scheduled_plan_at, null);
});

test("a change that only Polar holds shows on the plan card and Stay cancels it", async () => {
  currentSession = sessionFor(ownerI, tenantY);
  const stored = await tenantRow(tenantY.id);
  assert.equal(stored.scheduled_plan, null, "this app never recorded the change");

  const live = await checkPlanProviderAction();
  assert.ok(live);
  assert.equal(live.pendingPlan, "crm_system");
  assert.equal(live.pendingAt, "2027-02-16T00:00:00.000Z");

  const model = paymentScreenModel({
    currentPlan: "full_automate",
    catalog: {
      slotOnceCents: 2500,
      slotMonthlyCents: 1500,
      slotOncePhpCentavos: 145000,
      slotMonthlyPhpCentavos: 85000,
      plans: {
        starter: { limit: 1, staffLimit: 1, priceCents: 0, pricePhpCentavos: 0 },
        crm_system: { limit: 3, staffLimit: 3, priceCents: 1900, pricePhpCentavos: 109900 },
        full_automate: { limit: 10, staffLimit: 10, priceCents: 4900, pricePhpCentavos: 279900 },
      },
    },
    configured: true,
    paidProvider: "polar",
    providerPendingPlan: live.pendingPlan,
    providerPendingAt: live.pendingAt,
    timezone: "Asia/Manila",
  });
  assert.equal(model.state.kind, "scheduled");
  assert.equal(model.state.canStay, true);
  assert.equal(model.scheduledChange?.planLabel, "Growth");

  const stayed = await stayOnPlanAction({});
  assert.equal(stayed.error, null, JSON.stringify(stayed));
  assert.equal(subs.get("sub_live_y").pending_update, null);
  assert.equal((await tenantRow(tenantY.id)).plan, "full_automate");
});

test("a webhook that arrives after an undo brings nothing back", async () => {
  const raw = JSON.stringify({
    type: "subscription.updated",
    timestamp: new Date().toISOString(),
    data: {
      id: "sub_live_y",
      status: "active",
      product_id: "prod_agency_fake",
      current_period_end: "2027-02-16T00:00:00.000Z",
      pending_update: null,
      customer: { id: "cus_y", external_id: tenantY.id },
      metadata: { tenant_id: tenantY.id },
    },
  });
  const signed = sign(raw);
  const response = await POST(
    new Request("http://localhost:3000/api/webhooks/polar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": signed.id,
        "webhook-timestamp": signed.timestamp,
        "webhook-signature": signed.signature,
      },
      body: raw,
    }),
  );
  assert.ok(response.status < 300, String(response.status));

  const row = await tenantRow(tenantY.id);
  assert.equal(row.plan, "full_automate", "the undo stands");
  assert.equal(row.scheduled_plan, null);
});

test("a Polar refusal names the permission pr-axis must grant", async () => {
  currentSession = sessionFor(ownerI, tenantZ);
  forbiddenPatch.add("sub_live_z");

  const result = await schedulePlanChangeAction({ plan: "crm_system", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.polarPermission);
  assert.match(result.error ?? "", /subscriptions:read and subscriptions:write/);

  const row = await tenantRow(tenantZ.id);
  assert.equal(row.scheduled_plan, null, "nothing was scheduled");

  const health = await service
    .from("health_events")
    .select("detail")
    .eq("tenant_id", tenantZ.id)
    .eq("code", "CRM_PAYMENT_START_FAILED")
    .order("created_at", { ascending: false })
    .limit(1);
  assert.equal(health.error, null, String(health.error));
  assert.equal(health.data[0]?.detail?.reason, "polar_forbidden");
  forbiddenPatch.delete("sub_live_z");
});
