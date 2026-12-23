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
 * amount; no subscription gets the plain line and no write; cancel asks for the
 * period end and the shared move to Starter runs on that date; a dead stored id
 * gets one fallback then the plain line; the webhook fills both ids.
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

const { changeSubscriptionAction, cancelSubscriptionAction } = await import(
  "@/app/(client)/settings/plan/actions"
);
const { POST } = await import("@/app/api/webhooks/polar/route");
const { PAYMENT_COPY } = await import("@/lib/payments/words");
const { settleScheduledPlan } = await import("@/lib/db/plan-change");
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
const ALL_SAVED_KEYS = [...Object.keys(SETTING_VALUES), ...SWITCH_KEYS, PRODUCT_KEY];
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

let server;
let baseUrl;

const subs = new Map();
const customers = new Map();
const patchAmounts = new Map();
const deletePeriodEnds = new Map();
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
    .select("plan, plan_period_end, scheduled_plan, scheduled_plan_at, polar_subscription_id, polar_customer_id")
    .eq("id", tenantId)
    .single();
  assert.equal(error, null, String(error));
  return data;
}

function subscription(id, customerId, days = 20) {
  return {
    id,
    status: "active",
    customer: { id: customerId },
    product_id: "prod_growth_fake",
    current_period_end: new Date(Date.now() + days * 86_400_000).toISOString(),
    cancel_at_period_end: false,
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
        const items = [...subs.values()].filter(
          (row) =>
            row.customer?.id === customerId &&
            (row.status === "active" || row.status === "trialing"),
        );
        return send(200, { items });
      }
      if (method === "GET" && path.startsWith("/v1/subscriptions/")) {
        const id = decodeURIComponent(path.slice("/v1/subscriptions/".length));
        const row = subs.get(id);
        return row ? send(200, row) : send(404, { detail: "Not Found" });
      }
      if (method === "GET" && path === "/v1/customers/") {
        const externalId = parsed.searchParams.get("external_id");
        const customerId = customers.get(externalId);
        return send(200, { items: customerId ? [{ id: customerId }] : [] });
      }
      if (method === "GET" && path === "/v1/orders/") {
        const subscriptionId = parsed.searchParams.get("subscription_id");
        const customer = subs.get(subscriptionId)?.customer?.id ?? null;
        const amount = patchAmounts.get(subscriptionId);
        const items =
          amount === undefined && customer === null
            ? []
            : [
                {
                  id: `ord_proration_${subscriptionId}`,
                  subscription_id: subscriptionId,
                  subtotal_amount: amount ?? 0,
                  total_amount: amount ?? 0,
                  amount: amount ?? 0,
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
        const next = {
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
        const next = {
          ...row,
          status: "canceled",
          cancel_at_period_end: true,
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
  const key = WEBHOOK_KEY;
  const value = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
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

  tenantA = await makeTenant("a", {
    polar_subscription_id: "sub_live_a",
    polar_customer_id: "cus_a",
  });
  ownerA = await makeUser(tenantA, "owner-a");
  tenantB = await makeTenant("b");
  ownerB = await makeUser(tenantB, "owner-b");
  tenantC = await makeTenant("c", {
    polar_subscription_id: "sub_dead_c",
    polar_customer_id: "cus_c",
  });
  ownerC = await makeUser(tenantC, "owner-c");
  tenantD = await makeTenant("d");

  subs.set("sub_live_a", subscription("sub_live_a", "cus_a"));
  patchAmounts.set("sub_live_a", 2200);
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

test("a business with no stored subscription gets the plain line and no Polar write", async () => {
  currentSession = sessionFor(ownerB, tenantB);
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeCancel = countCalls("DELETE", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantB.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.changeUnavailable);
  assert.doesNotMatch(result.error, /poloar|subscription not found|Polar/i);
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch);
  assert.equal(countCalls("DELETE", "/v1/subscriptions/"), beforeCancel);
  assert.equal((await ordersFor(tenantB.id)).length, beforeOrders);
  assert.equal((await tenantRow(tenantB.id)).plan, "crm_system");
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

test("a dead stored subscription id is not trusted: one fallback, then the plain line", async () => {
  currentSession = sessionFor(ownerC, tenantC);
  const beforeDeadRead = countCalls("GET", "/v1/subscriptions/sub_dead_c");
  const beforeList = countCalls("GET", "/v1/subscriptions/?");
  const beforePatch = countCalls("PATCH", "/v1/subscriptions/");
  const beforeOrders = (await ordersFor(tenantC.id)).length;

  const result = await changeSubscriptionAction({ plan: "full_automate", provider: "polar" });
  assert.equal(result.error, PAYMENT_COPY.changeUnavailable);
  assert.equal(countCalls("GET", "/v1/subscriptions/sub_dead_c"), beforeDeadRead + 1);
  assert.equal(
    countCalls("GET", "/v1/subscriptions/?"),
    beforeList + 1,
    "the customer lookup is the one fallback",
  );
  assert.equal(countCalls("PATCH", "/v1/subscriptions/"), beforePatch, "no Polar write");
  assert.equal((await ordersFor(tenantC.id)).length, beforeOrders);
  assert.equal((await tenantRow(tenantC.id)).plan, "crm_system");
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
