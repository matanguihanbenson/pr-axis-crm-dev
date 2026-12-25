import { afterAll, beforeAll, test, mock } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Polar hosted checkout, method switches and webhook. Proves the refusals: a
 * disabled method is refused server-side with the exact line, a bad signature
 * or missing secret is refused, a replay changes nothing, a sandbox token only
 * reaches the sandbox host, and a paid order applies the plan once.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP payments polar test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

let currentSession = null;
let currentServerClient = null;
const receiptCalls = [];
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => currentServerClient,
}));
mock.module("@/lib/payments/receipt", () => ({
  sendPaymentReceipt: async (_admin, input) => {
    receiptCalls.push(input);
    return { ok: true, sent: true, duplicate: false, outboxId: "receipt-test", usedTemplate: false };
  },
}));

const { startPaymentAction } = await import("@/app/(client)/settings/plan/actions");
const { POST } = await import("@/app/api/webhooks/polar/route");
const { readPaymentMethodSwitches, readPaymentMethodViews } = await import(
  "@/lib/payments/methods"
);
const { polarBaseUrl, polarProvider } = await import("@/lib/payments/polar");
const { PAYMENT_COPY, paymentScreenModel } = await import("@/lib/payments/words");
const { readPaymentCatalog } = await import("@/lib/payments/prices");
const { readPaymentOrder } = await import("@/lib/db/payments");
const { previewPlanChangeAction, schedulePlanChangeAction } = await import(
  "@/app/(client)/settings/plan/actions"
);
const { getSystemSetting, setSystemSetting } = await import("@/lib/db/systemSettings");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const TEST_POLAR_TOKEN = "polar_oat_test_sandbox_only";
const WEBHOOK_KEY = Buffer.from("polar-test-signing-key-32bytes!!", "utf8");
const TEST_POLAR_WEBHOOK_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;
const ENV_NAMES = [
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SANDBOX",
  "NEXT_PUBLIC_APP_URL",
];
const savedEnv = new Map();
const originalFetch = globalThis.fetch;

const SETTING_VALUES = {
  plan_price_starter: "0",
  plan_price_starter_php: "0",
  plan_price_crm_system: "1900",
  plan_price_crm_system_php: "109900",
  plan_price_full_automate: "4900",
  plan_price_full_automate_php: "279900",
  business_limit_starter: "1",
  business_limit_crm_system: "3",
  business_limit_full_automate: "10",
  staff_seat_limit_starter: "1",
  staff_seat_limit_crm_system: "3",
  staff_seat_limit_full_automate: "10",
  business_slot_price: "2500",
  business_slot_monthly: "1500",
  business_slot_price_php: "145000",
  business_slot_monthly_php: "85000",
};
const SWITCH_KEYS = [
  "payment_method_paymongo_enabled",
  "payment_method_polar_enabled",
];
const PRODUCT_KEYS = [
  "polar_product_plan_crm_system",
  "polar_product_plan_full_automate",
  "polar_product_slot_once",
  "polar_product_slot_monthly",
];
const ALL_SAVED_KEYS = [...Object.keys(SETTING_VALUES), ...SWITCH_KEYS, ...PRODUCT_KEYS];
const savedSettings = new Map();

const tenants = [];
const users = [];
let tenantA;
let ownerA;
let slotOrder;
let planOrder;

let captured = [];
let liveCalls = 0;
let productCounter = 0;
let checkoutCounter = 0;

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

async function resetSettings() {
  for (const [key, value] of Object.entries(SETTING_VALUES)) {
    await setSetting(key, value);
  }
  for (const key of PRODUCT_KEYS) await setSetting(key, null);
  await setSetting("payment_method_paymongo_enabled", "false");
  await setSetting("payment_method_polar_enabled", "true");
}

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Polar QA ${label} ${stamp}`,
      slug: `polar-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "America/New_York",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `polar-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `polar-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantRow, label, role) {
  const email = `polar-${label}-${stamp}@example.com`;
  const password = `Polar-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  const member = await service.from("tenant_members").insert({
    user_id: user.id,
    tenant_id: tenantRow.id,
    role,
  });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: `Person ${label}`,
      tenant_id: tenantRow.id,
      active_tenant_id: tenantRow.id,
      role,
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await auth.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: user.id, email, client: auth };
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

async function slotsFor(userId) {
  const { data, error } = await service
    .from("business_slots")
    .select("*")
    .eq("user_id", userId);
  assert.equal(error, null, String(error));
  return data ?? [];
}

async function paymentAuditFor(tenantId) {
  const { data, error } = await service
    .from("audit_log")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("action", "tenant.payment_paid")
    .order("created_at", { ascending: true });
  assert.equal(error, null, String(error));
  return data ?? [];
}

function orderPaidEvent(orderId, options = {}) {
  return JSON.stringify({
    type: "order.paid",
    data: {
      id: options.paymentId ?? `ord_polar_${stamp}`,
      status: "paid",
      paid: true,
      subtotal_amount: options.subtotalAmount ?? options.amount ?? 2500,
      total_amount: options.totalAmount ?? options.amount ?? 2500,
      net_amount: options.netAmount ?? options.amount ?? 2500,
      currency: options.currency ?? "usd",
      checkout_id: options.checkoutId ?? "chk_polar_x",
      product_id: options.productId ?? null,
      customer: options.customerEmail ? { email: options.customerEmail } : undefined,
      metadata: {
        ...(orderId ? { order_id: orderId } : {}),
        tenant_id: options.tenantId ?? tenantA.id,
        kind: options.kind ?? "slot",
        ...(options.plan ? { plan: options.plan } : {}),
      },
      subscription_id: options.subscriptionId ?? null,
    },
  });
}

function subscriptionEvent(type = "subscription.active") {
  return JSON.stringify({
    type,
    data: {
      id: `sub_polar_${stamp}`,
      status: "active",
      metadata: { order_id: slotOrder.id, tenant_id: tenantA.id, kind: "slot" },
    },
  });
}

function sign(rawBody, options = {}) {
  const id = options.id ?? `wh_${stamp}_${Math.random().toString(36).slice(2)}`;
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  const secret = options.secret ?? TEST_POLAR_WEBHOOK_SECRET;
  const key = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice("whsec_".length), "base64")
    : Buffer.from(secret, "utf8");
  const value = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
  return { id, timestamp, signature: `v1,${value}` };
}

function signedRequest(rawBody, options = {}) {
  const signed = sign(rawBody, options);
  const headers = { "content-type": "application/json" };
  if (options.signature !== null) {
    headers["webhook-id"] = signed.id;
    headers["webhook-timestamp"] = signed.timestamp;
    headers["webhook-signature"] =
      options.signature === undefined ? signed.signature : options.signature;
  }
  return new Request("http://localhost:3000/api/webhooks/polar", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261215009500_business_add.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215012500_payment_orders.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215013000_plan_prices.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215016000_polar_payments.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215017000_payment_grace_downgrade.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215021000_module_store.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215023000_subscription_history_fees.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261216010000_polar_plan_change_receipts.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");

  for (const name of ENV_NAMES) savedEnv.set(name, process.env[name]);
  process.env.POLAR_ACCESS_TOKEN = TEST_POLAR_TOKEN;
  process.env.POLAR_WEBHOOK_SECRET = TEST_POLAR_WEBHOOK_SECRET;
  process.env.POLAR_SANDBOX = "true";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  const existing = await service.from("system_settings").select("key, value").in("key", ALL_SAVED_KEYS);
  assert.equal(existing.error, null, String(existing.error));
  for (const row of existing.data ?? []) savedSettings.set(row.key, row.value);
  await resetSettings();

  globalThis.fetch = async (input, init) => {
    const target =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (target.startsWith("https://api.polar.sh/")) {
      liveCalls += 1;
      return new Response(JSON.stringify({ detail: "live host must not be called" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }
    if (!target.startsWith("https://sandbox-api.polar.sh/v1/")) {
      return originalFetch(input, init);
    }
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers ?? {});
    const requestBody = init?.body ? JSON.parse(String(init.body)) : null;
    captured.push({
      url: target,
      method,
      authorization: headers.get("authorization"),
      requestBody,
    });
    if (target.includes("/products/") && method === "GET") {
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (target.endsWith("/products/") && method === "POST") {
      productCounter += 1;
      return new Response(JSON.stringify({ id: `prod_polar_${stamp}_${productCounter}` }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }
    if (target.endsWith("/checkouts/")) {
      checkoutCounter += 1;
      return new Response(
        JSON.stringify({
          id: `chk_polar_${stamp}_${checkoutCounter}`,
          url: `https://sandbox.polar.sh/checkout/${checkoutCounter}`,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ detail: "unexpected path" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  };

  tenantA = await makeTenant("a");
  ownerA = await makeUser(tenantA, "owner-a", "client_admin");
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  for (const tenantId of tenants) {
    await service.from("payment_orders").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  for (const userId of users) {
    await service.from("business_slots").delete().eq("user_id", userId);
  }
  await db`
    delete from public.health_events
    where tenant_id is null
      and detail->>'stage' = 'polar-webhook'
      and code in ('CRM_CONFIG_MISSING', 'CRM_UNAUTHORIZED', 'CRM_PAYMENT_FULFILL_FAILED')
  `;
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

test("default switches are Polar on and PayMongo off; a disabled method is refused server-side", async () => {
  await resetSettings();
  const switches = await readPaymentMethodSwitches();
  assert.deepEqual(switches, { paymongo: false, polar: true });

  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;

  const before = (await ordersFor(tenantA.id)).length;
  const refused = await startPaymentAction({ kind: "slot", provider: "paymongo" });
  assert.equal(refused.error, "That payment method is not available. Choose another one.");
  assert.equal(refused.error, PAYMENT_COPY.methodUnavailable);
  assert.equal(refused.checkoutUrl, undefined);
  assert.equal((await ordersFor(tenantA.id)).length, before, "no order was written");
  assert.equal(captured.length, 0, "no provider call was made");

  const methods = await readPaymentMethodViews();
  const model = paymentScreenModel({
    currentPlan: "crm_system",
    catalog: await readPaymentCatalog(),
    configured: methods.some((method) => method.available),
    methods,
  });
  assert.equal(model.setupLine, null, "Polar is ready");
  assert.equal(model.showUsd, true);
  assert.equal(model.showPhp, false, "PayMongo prices are removed from the pay screen");
  assert.deepEqual(model.methods.map((method) => method.id), ["polar"]);
  assert.equal(model.slot.purchaseOptions.length, 1);
  assert.equal(model.slot.purchaseOptions[0].provider, "polar");
  assert.equal(model.slot.purchaseOptions[0].label, "Buy a slot for $25");
  const agency = model.plans.find((plan) => plan.value === "full_automate");
  assert.equal(agency.upgradeLabel, "Upgrade to Agency for $49");
  assert.doesNotMatch(JSON.stringify(model), /PayMongo/i);
});

test("the sandbox token can only reach the sandbox host, and missing flags fail soft", async () => {
  assert.equal(
    (() => {
      process.env.POLAR_SANDBOX = "true";
      return polarBaseUrl();
    })(),
    "https://sandbox-api.polar.sh/v1",
  );
  process.env.POLAR_SANDBOX = "false";
  assert.equal(polarBaseUrl(), "https://api.polar.sh/v1");
  delete process.env.POLAR_SANDBOX;
  assert.equal(polarBaseUrl(), null, "a missing flag means not configured, never live");
  assert.equal(polarProvider.isConfigured(), false);

  await resetSettings();
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const before = (await ordersFor(tenantA.id)).length;
  const refused = await startPaymentAction({ kind: "slot", provider: "polar" });
  assert.equal(
    refused.error,
    "Polar is not set up yet. Add POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET and POLAR_SANDBOX to .env, then restart the app.",
  );
  assert.equal((await ordersFor(tenantA.id)).length, before);
  assert.equal(captured.length, 0);
  assert.equal(liveCalls, 0);

  process.env.POLAR_SANDBOX = "true";
  assert.equal(polarProvider.isConfigured(), true);
});

test("Polar checkout creates products once, stores ids, and opens a sandbox session", async () => {
  await resetSettings();
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;

  const first = await startPaymentAction({ kind: "slot", provider: "polar" });
  assert.equal(first.error, null, JSON.stringify(first));
  assert.match(first.checkoutUrl ?? "", /^https:\/\/sandbox\.polar\.sh\/checkout\//);

  const orders = await ordersFor(tenantA.id);
  assert.equal(orders.length, 1);
  slotOrder = orders[0];
  assert.equal(slotOrder.provider, "polar");
  assert.equal(slotOrder.kind, "slot");
  assert.equal(slotOrder.currency, "USD");
  assert.equal(slotOrder.amount_cents, 2500, "the amount comes from system_settings");
  assert.equal(slotOrder.status, "pending");

  const productCalls = captured.filter(
    (call) => call.url.endsWith("/products/") && call.method === "POST",
  );
  const checkoutCalls = captured.filter((call) => call.url.endsWith("/checkouts/"));
  assert.equal(productCalls.length, 4, "the four Polar products were created once");
  assert.equal(checkoutCalls.length, 1);
  for (const call of captured) {
    assert.ok(
      call.url.startsWith("https://sandbox-api.polar.sh/v1/"),
      "every Polar call goes to the sandbox host",
    );
    assert.equal(call.authorization, `Bearer ${TEST_POLAR_TOKEN}`);
  }
  assert.equal(liveCalls, 0, "the sandbox token never reached the live host");

  const checkoutBody = checkoutCalls[0].requestBody;
  assert.equal(checkoutBody.products.length, 1);
  assert.equal(checkoutBody.metadata.order_id, slotOrder.id);
  assert.equal(checkoutBody.external_customer_id, tenantA.id);
  assert.match(checkoutBody.success_url, /\/settings\/plan\/return\?order=/);

  for (const key of PRODUCT_KEYS) {
    const stored = await getSystemSetting(key);
    assert.ok(stored, `${key} was stored`);
    assert.match(JSON.parse(stored).id, /^prod_polar_/);
  }

  const second = await startPaymentAction({ kind: "slot", provider: "polar" });
  assert.equal(second.error, null, JSON.stringify(second));
  assert.equal(second.checkoutUrl, first.checkoutUrl, "double click reuses the checkout");
  assert.equal(
    captured.filter((call) => call.url.endsWith("/products/") && call.method === "POST").length,
    4,
    "products are not created again",
  );
  assert.equal(captured.filter((call) => call.url.endsWith("/checkouts/")).length, 1);
});

test("a bad signature or missing secret is refused; a paid slot webhook pays once and a replay changes nothing", async () => {
  const raw = orderPaidEvent(slotOrder.id, {
    amount: 2500,
    checkoutId: slotOrder.provider_checkout_id,
    paymentId: "ord_polar_slot_1",
  });
  const beforeSlots = (await slotsFor(ownerA.id)).length;
  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;
  const beforeOrders = await ordersFor(tenantA.id);

  const wrong = await POST(
    signedRequest(raw, {
      secret: "whsec_d3Jvbmctc2VjcmV0LWZvci10ZXN0",
    }),
  );
  assert.equal(wrong.status, 403, "a wrong signature is refused");

  const unsigned = await POST(signedRequest(raw, { signature: null }));
  assert.equal(unsigned.status, 403, "an unsigned request is refused");

  const stillPending = await service
    .from("payment_orders")
    .select("status, paid_at")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(stillPending.data.status, "pending", "refused webhooks change no order status");
  assert.equal(stillPending.data.paid_at, null);
  assert.equal((await slotsFor(ownerA.id)).length, beforeSlots);
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit);

  const valid = await POST(signedRequest(raw));
  assert.equal(valid.status, 200, "the valid request pays the order");

  // The refused attempts did not change the order before the valid one.
  const paid = await service
    .from("payment_orders")
    .select("status, paid_at, provider_payment_id")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(paid.error, null, String(paid.error));
  assert.equal(paid.data.status, "paid");
  assert.ok(paid.data.paid_at);
  assert.equal(paid.data.provider_payment_id, "ord_polar_slot_1");

  const slots = await slotsFor(ownerA.id);
  assert.equal(slots.length, beforeSlots + 1, "one slot was created");
  assert.equal(slots[slots.length - 1].request_key, slotOrder.id);
  assert.equal(slots[slots.length - 1].price_cents, 2500);
  const audit = await paymentAuditFor(tenantA.id);
  assert.equal(audit.length, beforeAudit + 1, "one audit event was written");
  const lastAudit = audit[audit.length - 1];
  assert.equal(lastAudit.target_id, slotOrder.id);
  assert.equal(lastAudit.detail.provider, "polar");
  assert.equal(lastAudit.detail.amount_cents, 2500);
  assert.equal(lastAudit.detail.currency, "USD");

  // The same signed event again changes nothing.
  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.ok, true);
  assert.equal(replayBody.duplicate, true);
  const afterReplay = await service
    .from("payment_orders")
    .select("status, paid_at, provider_payment_id")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(afterReplay.data.status, "paid");
  assert.equal(afterReplay.data.paid_at, paid.data.paid_at, "replay did not touch paid_at");
  assert.equal((await slotsFor(ownerA.id)).length, beforeSlots + 1, "replay created no slot");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit + 1, "replay wrote no audit");

  // Subscription events are acknowledged without changing the order.
  const subscription = await POST(signedRequest(subscriptionEvent("subscription.active")));
  assert.equal(subscription.status, 202);
  const subscriptionBody = await subscription.json();
  assert.equal(subscriptionBody.ignored, true);
  assert.equal((await ordersFor(tenantA.id)).length, beforeOrders.length);

  delete process.env.POLAR_WEBHOOK_SECRET;
  try {
    const noSecret = await POST(signedRequest(raw));
    assert.equal(noSecret.status, 503, "a missing webhook secret fails closed");
    const noSecretBody = await noSecret.json();
    assert.equal(noSecretBody.code, "CRM_CONFIG_MISSING");
  } finally {
    process.env.POLAR_WEBHOOK_SECRET = TEST_POLAR_WEBHOOK_SECRET;
  }
});

test("a paid Polar plan order changes the plan once and writes one audit event", async () => {
  await resetSettings();
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;

  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;
  const started = await startPaymentAction({
    kind: "plan_upgrade",
    plan: "full_automate",
    provider: "polar",
  });
  assert.equal(started.error, null, JSON.stringify(started));

  const planOrders = (await ordersFor(tenantA.id)).filter(
    (row) => row.kind === "plan_upgrade" && row.provider === "polar",
  );
  assert.equal(planOrders.length, 1);
  planOrder = planOrders[0];
  assert.equal(planOrder.amount_cents, 4900, "the plan amount comes from system_settings");
  assert.equal(planOrder.currency, "USD");

  const raw = orderPaidEvent(planOrder.id, {
    amount: 4900,
    checkoutId: planOrder.provider_checkout_id,
    paymentId: "ord_polar_plan_1",
    kind: "plan_upgrade",
    subscriptionId: "sub_polar_plan_1",
  });
  const paid = await POST(signedRequest(raw));
  assert.equal(paid.status, 200);
  const paidBody = await paid.json();
  assert.equal(paidBody.ok, true);
  assert.equal(paidBody.duplicate, false);

  const { data: upgraded } = await service
    .from("tenants")
    .select("plan")
    .eq("id", tenantA.id)
    .single();
  assert.equal(upgraded.plan, "full_automate", "the new plan starts at once");
  const afterAudit = await paymentAuditFor(tenantA.id);
  assert.equal(afterAudit.length, beforeAudit + 1);
  const lastAudit = afterAudit[afterAudit.length - 1];
  assert.equal(lastAudit.target_id, planOrder.id);
  assert.equal(lastAudit.detail.kind, "plan_upgrade");
  assert.equal(lastAudit.detail.plan, "full_automate");
  assert.equal(lastAudit.detail.provider, "polar");
  assert.equal(lastAudit.detail.currency, "USD");

  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.duplicate, true, "a replayed plan payment changes nothing");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit + 1);

  const readBack = await readPaymentOrder(ownerA.client, tenantA.id, planOrder.id);
  assert.equal(readBack.ok, true);
  assert.equal(readBack.data?.provider, "polar");
  assert.equal(readBack.data?.status, "paid");
});

test("Polar subtotal wins over net tax, checkout id finds the order, and one upgrade is applied once", async () => {
  await resetSettings();
  const tenantB = await makeTenant("b");
  const ownerB = await makeUser(tenantB, "owner-b", "client_admin");
  currentSession = sessionFor(ownerB, tenantB);
  currentServerClient = ownerB.client;

  const started = await startPaymentAction({
    kind: "plan_upgrade",
    plan: "full_automate",
    provider: "polar",
  });
  assert.equal(started.error, null, JSON.stringify(started));
  const planOrder = (await ordersFor(tenantB.id)).find(
    (row) => row.kind === "plan_upgrade" && row.plan === "full_automate",
  );
  assert.ok(planOrder);
  assert.equal(planOrder.amount_cents, 4900);

  const buyerEmail = `buyer-${stamp}@example.com`;
  const raw = orderPaidEvent(planOrder.id, {
    subtotalAmount: 4900,
    totalAmount: 4900,
    netAmount: 4375,
    amount: 4375,
    checkoutId: planOrder.provider_checkout_id,
    paymentId: `ord_polar_real_${stamp}`,
    kind: "plan_upgrade",
    plan: "full_automate",
    tenantId: tenantB.id,
    customerEmail: buyerEmail,
  });
  const paid = await POST(signedRequest(raw));
  assert.equal(paid.status, 200, "the subtotal matches the order even when net is lower");
  const paidBody = await paid.json();
  assert.equal(paidBody.ok, true);
  assert.equal(paidBody.duplicate, false);

  const { data: upgraded } = await service
    .from("tenants")
    .select("plan, plan_period_end, scheduled_plan")
    .eq("id", tenantB.id)
    .single();
  assert.equal(upgraded.plan, "full_automate", "the tenant plan changes to the bought plan");
  assert.ok(upgraded.plan_period_end, "the paid period end is saved");
  assert.equal(upgraded.scheduled_plan, null);
  const { data: paidOrder } = await service
    .from("payment_orders")
    .select("status, customer_email, provider_payment_id")
    .eq("id", planOrder.id)
    .single();
  assert.equal(paidOrder.status, "paid");
  assert.equal(paidOrder.customer_email, buyerEmail, "the checkout email is saved for the receipt");
  assert.equal(paidOrder.provider_payment_id, `ord_polar_real_${stamp}`);
  assert.equal((await paymentAuditFor(tenantB.id)).length, 1, "one paid audit row is written");
  assert.equal(receiptCalls.length, 1, "the receipt is sent once after confirmation");
  assert.equal(receiptCalls[0].email, buyerEmail);
  assert.equal(receiptCalls[0].plan, "full_automate");
  assert.equal(receiptCalls[0].amountCents, 4900);

  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).duplicate, true, "a replay applies no second plan change");
  assert.equal((await paymentAuditFor(tenantB.id)).length, 1);
  assert.equal(receiptCalls.length, 1, "a replay sends no second receipt");

  const slotStarted = await startPaymentAction({ kind: "slot", provider: "polar" });
  assert.equal(slotStarted.error, null, JSON.stringify(slotStarted));
  const secondSlotOrder = (await ordersFor(tenantB.id)).find(
    (row) => row.kind === "slot" && row.status === "pending",
  );
  assert.ok(secondSlotOrder);
  const byCheckout = orderPaidEvent("", {
    amount: 2500,
    checkoutId: secondSlotOrder.provider_checkout_id,
    paymentId: `ord_polar_checkout_${stamp}`,
    kind: "slot",
    tenantId: tenantB.id,
  });
  const checkoutPaid = await POST(signedRequest(byCheckout));
  assert.equal(checkoutPaid.status, 200);
  const checkoutBody = await checkoutPaid.json();
  assert.equal(checkoutBody.matchedBy, "checkout_id");
  assert.equal(checkoutBody.kind, "slot");
  const { data: paidByCheckout } = await service
    .from("payment_orders")
    .select("status")
    .eq("id", secondSlotOrder.id)
    .single();
  assert.equal(paidByCheckout.status, "paid", "the Polar checkout id finds the saved order");
});

test("a paid Polar order missing its local row is recovered by product id mapping", async () => {
  await resetSettings();
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const seeded = await startPaymentAction({ kind: "slot", provider: "polar" });
  assert.equal(seeded.error, null, JSON.stringify(seeded));
  const productRaw = await getSystemSetting("polar_product_plan_full_automate");
  assert.ok(productRaw);
  const productId = JSON.parse(productRaw).id;

  const tenantC = await makeTenant("c");
  const ownerC = await makeUser(tenantC, "owner-c", "client_admin");
  const raw = orderPaidEvent("", {
    amount: 4900,
    checkoutId: `chk_missing_row_${stamp}`,
    paymentId: `ord_missing_row_${stamp}`,
    productId,
    kind: "plan_upgrade",
    plan: null,
    tenantId: tenantC.id,
    customerEmail: `recovered-${stamp}@example.com`,
  });
  const response = await POST(signedRequest(raw));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.matchedBy, "product_mapping");
  assert.equal(body.plan, "full_automate");
  const { data: upgraded } = await service
    .from("tenants")
    .select("plan")
    .eq("id", tenantC.id)
    .single();
  assert.equal(upgraded.plan, "full_automate", "the product id maps to Agency");
  const recoveredOrders = await ordersFor(tenantC.id);
  assert.equal(recoveredOrders.length, 1, "a recovered order row is saved");
  assert.equal(recoveredOrders[0].status, "paid");
  assert.equal(recoveredOrders[0].tenant_id, tenantC.id);
  assert.equal(recoveredOrders[0].user_id, ownerC.id);
  const replay = await POST(signedRequest(raw));
  assert.equal((await replay.json()).duplicate, true);
  assert.equal((await ordersFor(tenantC.id)).length, 1);
});

test("plan-change previews use real dates and prices, schedule down-plan moves, and allow Starter to Growth", async () => {
  await resetSettings();
  const starterTenant = await makeTenant("starter");
  const starterOwner = await makeUser(starterTenant, "owner-starter", "client_admin");
  await service.from("tenants").update({ plan: "starter", plan_period_end: null }).eq("id", starterTenant.id);
  currentSession = sessionFor(starterOwner, { ...starterTenant, plan: "starter" });
  currentServerClient = starterOwner.client;
  const starterUpgrade = await startPaymentAction({
    kind: "plan_upgrade",
    plan: "crm_system",
    provider: "polar",
  });
  assert.equal(starterUpgrade.error, null, JSON.stringify(starterUpgrade));
  const starterOrder = (await ordersFor(starterTenant.id)).find(
    (row) => row.kind === "plan_upgrade" && row.plan === "crm_system",
  );
  assert.ok(starterOrder, "Starter can now buy Growth");
  assert.equal(starterOrder.amount_cents, 1900);

  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const tenantRow = await service
    .from("tenants")
    .update({ plan: "full_automate", plan_period_end: "2027-01-16T12:00:00.000Z", scheduled_plan: null, scheduled_plan_at: null })
    .eq("id", tenantA.id)
    .select("id")
    .single();
  assert.equal(tenantRow.error, null, String(tenantRow.error));

  const down = await previewPlanChangeAction({ plan: "starter", provider: "polar" });
  assert.equal(down.error, null, JSON.stringify(down));
  assert.equal(down.preview?.direction, "down");
  assert.match(
    down.preview?.confirmation ?? "",
    /^Move to Starter at the end of your paid month\? You keep Agency until 16 January\. On 16 January the account becomes Starter and the next charge is \$0\. Nothing changes today\.$/,
  );

  const ordersBefore = (await ordersFor(tenantA.id)).length;
  const scheduled = await schedulePlanChangeAction({ plan: "starter", provider: "polar" });
  assert.equal(scheduled.error, null, JSON.stringify(scheduled));
  assert.equal((await ordersFor(tenantA.id)).length, ordersBefore, "scheduling starts no checkout or charge");
  const { data: afterSchedule } = await service
    .from("tenants")
    .select("plan, scheduled_plan, scheduled_plan_at")
    .eq("id", tenantA.id)
    .single();
  assert.equal(afterSchedule.plan, "full_automate", "the current plan stays until the period end");
  assert.equal(afterSchedule.scheduled_plan, "starter");
  assert.ok(afterSchedule.scheduled_plan_at);

  // Moving up from Starter to Growth charges today and uses today's real start date.
  currentSession = sessionFor(starterOwner, { ...starterTenant, plan: "starter" });
  currentServerClient = starterOwner.client;
  const up = await previewPlanChangeAction({ plan: "crm_system", provider: "polar" });
  assert.equal(up.error, null, JSON.stringify(up));
  assert.equal(up.preview?.direction, "up");
  assert.match(
    up.preview?.confirmation ?? "",
    /^Move to Growth now\? Growth starts today\. The payment provider charges the difference for the rest of your paid month today, and confirms that amount\. The days you already paid on Starter are not returned\. The payment provider sets your next bill date; this page shows it after the change\.$/,
  );

  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const direct = await startPaymentAction({ kind: "plan_upgrade", plan: "crm_system", provider: "polar" });
  assert.equal(direct.error, PAYMENT_COPY.notUpgrade, "a lower plan cannot be bought as an immediate upgrade");
  assert.equal((await ordersFor(tenantA.id)).length, ordersBefore);
});

test("a client cannot change a payment switch through the settings writer", async () => {
  let refused = false;
  try {
    await setSystemSetting("payment_method_polar_enabled", "false", ownerA.id);
  } catch (cause) {
    refused = true;
    assert.equal(cause.code, "CRM_UNAUTHORIZED");
  }
  assert.equal(refused, true, "a client cannot change a platform setting");
  const still = await readPaymentMethodSwitches();
  assert.equal(still.polar, true, "a client cannot turn Polar off");
});
