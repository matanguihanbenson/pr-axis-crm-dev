import { afterAll, beforeAll, test, mock } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Module store. Products are seeded server settings, purchaseModule opens a
 * Polar checkout without granting anything, the paid webhook grants one row per
 * account and module, a replay grants nothing twice, AI/SMS refuse one-time,
 * a monthly option uses a recurring Polar product, a downgrade keeps the
 * entitlement, and the admin list shows who bought what, when and for how much.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP module store test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

let currentSession = null;
let currentServerClient = null;
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => currentServerClient,
}));

const { purchaseModule } = await import("@/app/(client)/settings/store/actions");
const { POST } = await import("@/app/api/webhooks/polar/route");
const { changeTenantPlan } = await import("@/lib/db/tenant-plan");
const {
  hasModule,
  listModulePurchases,
  readModuleEntitlements,
  readModuleProducts,
} = await import("@/lib/db/module-store");
const { MODULE_STORE_COPY } = await import("@/lib/payments/module-store");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const TEST_POLAR_TOKEN = "polar_oat_test_sandbox_only";
const WEBHOOK_KEY = Buffer.from("polar-module-signing-key-32bytes!", "utf8");
const TEST_POLAR_WEBHOOK_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;
const ENV_NAMES = [
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SANDBOX",
  "NEXT_PUBLIC_APP_URL",
];
const savedEnv = new Map();
const originalFetch = globalThis.fetch;
const savedSettings = new Map();
let savedPipelinePriceOnce = null;

const tenants = [];
const users = [];
let tenantA;
let tenantB;
let ownerA;
let pipelineOrder;
let adminSession;
let captured = [];
let productCounter = 0;
let checkoutCounter = 0;
let liveCalls = 0;

/**
 * A write made straight to the table skips the save path that clears the
 * settings cache, so the test clears it too and the app reads the new row.
 */
async function clearSettings() {
  const { clearSettingsCache } = await import("@/lib/cache/settings");
  clearSettingsCache();
}

async function setSetting(key, value) {
  if (value === null) {
    const { error } = await service.from("system_settings").delete().eq("key", key);
    assert.equal(error, null, String(error));
    await clearSettings();
    return;
  }
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
  await clearSettings();
}

async function makeTenant(label, plan) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Module QA ${label} ${stamp}`,
      slug: `module-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      contact_name: `Secret Contact ${label}`,
      contact_email: `module-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `module-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeOwner(tenantRow) {
  const email = `module-owner-${stamp}@example.com`;
  const password = `Module-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  const member = await service
    .from("tenant_members")
    .insert({ user_id: user.id, tenant_id: tenantRow.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: "Module Owner",
      tenant_id: tenantRow.id,
      active_tenant_id: tenantRow.id,
      role: "client_admin",
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: user.id, email, client };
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

async function entitlementsFor(tenantId) {
  const { data, error } = await service
    .from("module_entitlements")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("paid_at", { ascending: true });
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

function orderPaidEvent(order, options = {}) {
  return JSON.stringify({
    type: "order.paid",
    data: {
      id: options.paymentId ?? `ord_module_${stamp}_${order.id}`,
      status: "paid",
      paid: true,
      net_amount: options.amount ?? order.amount_cents,
      total_amount: options.totalAmount ?? options.amount ?? order.amount_cents,
      currency: options.currency ?? order.currency.toLowerCase(),
      checkout_id: options.checkoutId ?? order.provider_checkout_id,
      metadata: {
        order_id: order.id,
        tenant_id: tenantA.id,
        kind: "module_purchase",
        module_code: order.module_code,
        billing: order.billing,
      },
    },
  });
}

function sign(rawBody) {
  const id = `wh_module_${stamp}_${Math.random().toString(36).slice(2)}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const value = createHmac("sha256", WEBHOOK_KEY)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  return { id, timestamp, signature: `v1,${value}` };
}

function signedRequest(rawBody) {
  const signed = sign(rawBody);
  return new Request("http://localhost:3000/api/webhooks/polar", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": signed.id,
      "webhook-timestamp": signed.timestamp,
      "webhook-signature": signed.signature,
    },
    body: rawBody,
  });
}

beforeAll(async () => {
  const files = [
    "20261215009500_business_add.sql",
    "20261215012500_payment_orders.sql",
    "20261215013000_plan_prices.sql",
    "20261215015500_plan_limits.sql",
    "20261215016000_polar_payments.sql",
    "20261215017000_payment_grace_downgrade.sql",
    "20261215021000_module_store.sql",
    "20261215023000_subscription_history_fees.sql",
    "20261216010000_polar_plan_change_receipts.sql",
  ];
  for (const file of files) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }

  for (const name of ENV_NAMES) savedEnv.set(name, process.env[name]);
  process.env.POLAR_ACCESS_TOKEN = TEST_POLAR_TOKEN;
  process.env.POLAR_WEBHOOK_SECRET = TEST_POLAR_WEBHOOK_SECRET;
  process.env.POLAR_SANDBOX = "true";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  const keys = [
    "payment_method_paymongo_enabled",
    "payment_method_polar_enabled",
  ];
  const existing = await service.from("system_settings").select("key, value").in("key", keys);
  assert.equal(existing.error, null, String(existing.error));
  for (const row of existing.data ?? []) savedSettings.set(row.key, row.value);
  const productRows = await service
    .from("system_settings")
    .select("key, value")
    .like("key", "polar_product_module_%");
  assert.equal(productRows.error, null, String(productRows.error));
  for (const row of productRows.data ?? []) savedSettings.set(row.key, row.value);
  for (const row of productRows.data ?? []) await setSetting(row.key, null);

  await setSetting("payment_method_paymongo_enabled", "false");
  await setSetting("payment_method_polar_enabled", "true");

  const pipeline = await service
    .from("module_products")
    .select("price_once_cents")
    .eq("code", "extra_pipeline")
    .maybeSingle();
  assert.equal(pipeline.error, null, String(pipeline.error));
  savedPipelinePriceOnce = pipeline.data?.price_once_cents ?? null;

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
    const requestBody = init?.body ? JSON.parse(String(init.body)) : null;
    captured.push({ url: target, method, requestBody });
    if (target.includes("/products/") && method === "GET") {
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (target.endsWith("/products/") && method === "POST") {
      productCounter += 1;
      return new Response(JSON.stringify({ id: `prod_module_${stamp}_${productCounter}` }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }
    if (target.endsWith("/checkouts/")) {
      checkoutCounter += 1;
      return new Response(
        JSON.stringify({
          id: `chk_module_${stamp}_${checkoutCounter}`,
          url: `https://sandbox.polar.sh/checkout/module-${checkoutCounter}`,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ detail: "unexpected path" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  };

  tenantA = await makeTenant("a", "crm_system");
  tenantB = await makeTenant("b", "crm_system");
  ownerA = await makeOwner(tenantA);
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  for (const tenantId of tenants) {
    await service.from("module_entitlements").delete().eq("tenant_id", tenantId);
    await service.from("payment_orders").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  await service.from("health_events").delete().is("tenant_id", null).eq("code", "CRM_PAYMENT_FULFILL_FAILED");
  if (savedPipelinePriceOnce !== null) {
    const { error } = await service
      .from("module_products")
      .update({ price_once_cents: savedPipelinePriceOnce })
      .eq("code", "extra_pipeline");
    assert.equal(error, null, String(error));
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  const productKeys = [...savedSettings.keys()].filter((key) => key.startsWith("polar_product_module_"));
  for (const key of productKeys) {
    await setSetting(key, savedSettings.get(key) ?? null);
  }
  for (const key of ["payment_method_paymongo_enabled", "payment_method_polar_enabled"]) {
    if (savedSettings.has(key)) await setSetting(key, savedSettings.get(key));
  }
  for (const name of ENV_NAMES) {
    const value = savedEnv.get(name);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await db.close();
});

test("module products are seeded with prices, descriptions and the never one-time flag", async () => {
  const listed = await readModuleProducts();
  assert.equal(listed.ok, true, listed.ok ? "" : listed.error.message);
  if (!listed.ok) return;
  const byCode = new Map(listed.data.map((product) => [product.code, product]));
  for (const code of [
    "payment_link",
    "extra_workflow_pack",
    "extra_channel",
    "extra_pipeline",
    "ai",
    "sms",
  ]) {
    const product = byCode.get(code);
    assert.ok(product, `${code} is seeded`);
    assert.ok(product.name.length > 0);
    assert.ok(product.description.length > 0);
    assert.equal(product.active, true);
  }
  for (const code of ["ai", "sms"]) {
    const product = byCode.get(code);
    assert.equal(product.neverOneTime, true, `${code} can never be sold one-time`);
    assert.equal(product.priceOnceCents, null, `${code} has no one-time price`);
    assert.ok(product.priceMonthlyCents > 0, `${code} has a monthly price`);
  }
  const pipeline = byCode.get("extra_pipeline");
  assert.equal(pipeline.neverOneTime, false);
  assert.ok(pipeline.priceOnceCents > 0);
  assert.ok(pipeline.priceMonthlyCents > 0);
  assert.equal(
    MODULE_STORE_COPY.keptForGood,
    "This module is yours for good on this account.",
  );
  assert.equal(
    MODULE_STORE_COPY.runningCostOneTime,
    "AI and SMS cannot be bought once, because they cost money every time they run.",
  );
});

test("purchaseModule refuses missing, running-cost one-time, disabled Polar and Starter accounts", async () => {
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const before = (await ordersFor(tenantA.id)).length;
  const beforeCalls = captured.length;

  const missing = await purchaseModule("no_such_module");
  assert.equal(missing.error, MODULE_STORE_COPY.productMissing);
  assert.equal(missing.checkoutUrl, undefined);

  const oneTime = await purchaseModule("ai", "once");
  assert.equal(oneTime.error, MODULE_STORE_COPY.runningCostOneTime);
  assert.equal(oneTime.checkoutUrl, undefined);

  await setSetting("payment_method_polar_enabled", "false");
  try {
    const off = await purchaseModule("extra_pipeline");
    assert.equal(off.error, "That payment method is not available. Choose another one.");
  } finally {
    await setSetting("payment_method_polar_enabled", "true");
  }

  const { error: toStarter } = await service
    .from("tenants")
    .update({ plan: "starter" })
    .eq("id", tenantA.id);
  assert.equal(toStarter, null, String(toStarter));
  try {
    const capped = await purchaseModule("extra_pipeline");
    assert.equal(
      capped.error,
      "Store buying is not included in Starter; upgrade to Growth to use it.",
    );
  } finally {
    const { error } = await service
      .from("tenants")
      .update({ plan: "crm_system" })
      .eq("id", tenantA.id);
    assert.equal(error, null, String(error));
  }

  assert.equal((await ordersFor(tenantA.id)).length, before, "refusals wrote no order");
  assert.equal(captured.length, beforeCalls, "refusals made no provider call");
});

test("purchaseModule uses the server price, opens a Polar checkout and grants nothing", async () => {
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const { error: priceError } = await service
    .from("module_products")
    .update({ price_once_cents: 4321 })
    .eq("code", "extra_pipeline");
  assert.equal(priceError, null, String(priceError));
  await clearSettings();

  try {
    const started = await purchaseModule("extra_pipeline");
    assert.equal(started.error, null, JSON.stringify(started));
    assert.match(started.checkoutUrl ?? "", /^https:\/\/sandbox\.polar\.sh\/checkout\//);
    assert.equal(started.billing, "once");

    const orders = (await ordersFor(tenantA.id)).filter(
      (row) => row.kind === "module_purchase" && row.module_code === "extra_pipeline",
    );
    assert.equal(orders.length, 1);
    pipelineOrder = orders[0];
    assert.equal(pipelineOrder.provider, "polar");
    assert.equal(pipelineOrder.amount_cents, 4321, "price comes from module_products, not the browser");
    assert.equal(pipelineOrder.currency, "USD");
    assert.equal(pipelineOrder.billing, "once");
    assert.equal(pipelineOrder.status, "pending");

    const checkoutCall = captured.filter((call) => call.url.endsWith("/checkouts/")).at(-1);
    assert.equal(checkoutCall.requestBody.metadata.order_id, pipelineOrder.id);
    assert.equal(checkoutCall.requestBody.metadata.module_code, "extra_pipeline");
    assert.equal(checkoutCall.requestBody.metadata.billing, "once");
    assert.match(checkoutCall.requestBody.success_url, /\/settings\/plan\/return\?order=/);

    assert.equal((await entitlementsFor(tenantA.id)).length, 0, "checkout grants nothing");
    assert.equal(await hasModule(tenantA.id, "extra_pipeline"), false);

    const second = await purchaseModule("extra_pipeline");
    assert.equal(second.error, null, JSON.stringify(second));
    assert.equal(second.checkoutUrl, started.checkoutUrl, "double press reuses the pending checkout");
    assert.equal(
      (await ordersFor(tenantA.id)).filter((row) => row.kind === "module_purchase").length,
      1,
    );
  } finally {
    if (savedPipelinePriceOnce !== null) {
      await service
        .from("module_products")
        .update({ price_once_cents: savedPipelinePriceOnce })
        .eq("code", "extra_pipeline");
    }
  }
});

test("the paid webhook grants one entitlement row, and a replay grants nothing twice", async () => {
  const raw = orderPaidEvent(pipelineOrder, { amount: 4321, paymentId: "ord_module_paid_1" });
  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;

  const paid = await POST(signedRequest(raw));
  assert.equal(paid.status, 200);
  const paidBody = await paid.json();
  assert.equal(paidBody.ok, true);
  assert.equal(paidBody.duplicate, false);
  assert.equal(paidBody.kind, "module_purchase");
  assert.equal(paidBody.moduleCode, "extra_pipeline");
  assert.equal(paidBody.granted, true);

  const rows = await entitlementsFor(tenantA.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].module_code, "extra_pipeline");
  assert.equal(rows[0].amount_cents, 4321);
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[0].billing, "once");
  assert.equal(rows[0].payment_order_id, pipelineOrder.id);
  assert.ok(rows[0].paid_at);
  assert.equal(await hasModule(tenantA.id, "extra_pipeline"), true);
  assert.equal(await hasModule(tenantB.id, "extra_pipeline"), false, "account-wide, not another account");

  const read = await readModuleEntitlements(tenantA.id);
  assert.equal(read.ok, true, read.ok ? "" : read.error.message);
  if (read.ok) {
    assert.equal(read.data.length, 1);
    assert.equal(read.data[0].moduleCode, "extra_pipeline");
  }

  const audit = await paymentAuditFor(tenantA.id);
  assert.equal(audit.length, beforeAudit + 1);
  const lastAudit = audit[audit.length - 1];
  assert.equal(lastAudit.detail.module_code, "extra_pipeline");
  assert.equal(lastAudit.detail.amount_cents, 4321);
  assert.equal(lastAudit.detail.granted, true);

  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.duplicate, true);
  assert.equal(replayBody.granted, false);
  const afterReplay = await entitlementsFor(tenantA.id);
  assert.equal(afterReplay.length, 1, "replay grants nothing twice");
  assert.equal(afterReplay[0].paid_at, rows[0].paid_at, "replay keeps the paid time");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit + 1, "replay writes no audit");

  const afterOwned = await purchaseModule("extra_pipeline");
  assert.equal(afterOwned.error, MODULE_STORE_COPY.alreadyOwned);
});

test("a monthly option uses a recurring Polar product and grants a monthly entitlement", async () => {
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const started = await purchaseModule("ai");
  assert.equal(started.error, null, JSON.stringify(started));
  assert.equal(started.billing, "month");

  const aiOrder = (await ordersFor(tenantA.id)).find(
    (row) => row.kind === "module_purchase" && row.module_code === "ai",
  );
  assert.ok(aiOrder);
  assert.equal(aiOrder.billing, "month");
  assert.equal(aiOrder.amount_cents, 2900, "the monthly price comes from module_products");

  const productCall = captured
    .filter((call) => call.url.endsWith("/products/") && call.method === "POST")
    .find((call) => call.requestBody.name === "Module: AI assistant");
  assert.ok(productCall, "a Polar product was created for the AI module");
  assert.equal(productCall.requestBody.recurring_interval, "month");
  assert.equal(productCall.requestBody.prices[0].price_amount, 2900);

  const paid = await POST(signedRequest(orderPaidEvent(aiOrder, { amount: 2900 })));
  assert.equal(paid.status, 200);
  const body = await paid.json();
  assert.equal(body.granted, true);
  const rows = (await entitlementsFor(tenantA.id)).filter((row) => row.module_code === "ai");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].billing, "month");
  assert.equal(rows[0].amount_cents, 2900);
  assert.equal(await hasModule(tenantA.id, "ai"), true);
});

test("downgrade keeps the entitlement and a client cannot delete it", async () => {
  const before = await entitlementsFor(tenantA.id);
  assert.ok(before.length >= 2);

  const changed = await changeTenantPlan(tenantA.id, "starter");
  assert.equal(changed.ok, true, changed.ok ? "" : changed.error.message);
  const after = await entitlementsFor(tenantA.id);
  assert.equal(after.length, before.length, "downgrade deletes no entitlement");
  assert.equal(await hasModule(tenantA.id, "extra_pipeline"), true);
  assert.equal(await hasModule(tenantA.id, "ai"), true);

  const removed = await ownerA.client
    .from("module_entitlements")
    .delete()
    .eq("tenant_id", tenantA.id)
    .select("id");
  assert.ok(
    Boolean(removed.error) || (removed.data?.length ?? 0) === 0,
    "an authenticated client cannot delete an entitlement",
  );
  assert.equal((await entitlementsFor(tenantA.id)).length, before.length);
});

test("admin module purchases list returns who, what, when and money without contact details", async () => {
  const listed = await listModulePurchases();
  assert.equal(listed.ok, true, listed.ok ? "" : listed.error.message);
  if (!listed.ok) return;
  const mine = listed.data.find(
    (row) => row.tenantId === tenantA.id && row.moduleCode === "extra_pipeline",
  );
  assert.ok(mine, "the purchase is listed");
  assert.equal(mine.businessName, tenantA.business_name);
  assert.equal(mine.moduleName, "Additional pipelines");
  assert.equal(mine.billing, "once");
  assert.equal(mine.currency, "USD");
  assert.ok(mine.amountCents > 0);
  assert.ok(mine.paidAt);

  adminSession = JSON.stringify(mine);
  assert.doesNotMatch(adminSession, /Secret Contact/i);
  assert.doesNotMatch(adminSession, /example\.com/i);
  assert.doesNotMatch(adminSession, /\+1555/);
  assert.deepEqual(
    Object.keys(mine).sort(),
    [
      "amountCents",
      "billing",
      "businessName",
      "currency",
      "moduleCode",
      "moduleName",
      "paidAt",
      "tenantId",
    ].sort(),
  );
});
