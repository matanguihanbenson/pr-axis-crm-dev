import { afterAll, beforeAll, test, mock } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * PayMongo hosted checkout and webhook. Proves the refusals: a wrong or
 * missing signature is refused, a replayed webhook changes nothing, a tampered
 * browser amount is ignored, another business cannot see or change an order,
 * and missing keys fail soft with the plain line.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP payments paymongo test: Supabase environment is not set.");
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

const { startPaymentAction } = await import("@/app/(client)/settings/plan/actions");
const { POST } = await import("@/app/api/webhooks/paymongo/route");
const { PAYMENT_COPY, paymentScreenModel } = await import("@/lib/payments/words");
const { readPaymentCatalog } = await import("@/lib/payments/prices");
const { readPaymentOrder } = await import("@/lib/db/payments");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const TEST_SECRET_KEY = "sk_test_dummy_for_local_tests_only";
const TEST_PUBLIC_KEY = "pk_test_dummy_for_local_tests_only";
const TEST_WEBHOOK_SECRET = "whsec_dummy_for_local_tests_only";
const ENV_NAMES = [
  "PAYMONGO_SECRET_KEY",
  "PAYMONGO_PUBLIC_KEY",
  "PAYMONGO_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SANDBOX",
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
const SETTING_NAMES = Object.keys(SETTING_VALUES);
const seededSettings = new Map();

const tenants = [];
const users = [];
const USD = "[$]";
let tenantA;
let tenantB;
let ownerA;
let ownerB;
let staffA;
let slotOrder;
let orderB;
let planOrder;

let captured = [];
let sessionCounter = 0;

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
  for (const key of SETTING_NAMES) {
    await setSetting(key, SETTING_VALUES[key]);
  }
}

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Payments QA ${label} ${stamp}`,
      slug: `payments-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "America/New_York",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `payments-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `payments-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantRow, label, role) {
  const email = `payments-${label}-${stamp}@example.com`;
  const password = `Payments-${stamp}`;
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

function sessionFor(user, tenantRow, role = "client_admin") {
  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email,
      profile: { id: user.id, email: user.email, role },
      tenant: tenantRow,
      role,
      businesses: [
        { tenantId: tenantRow.id, businessName: tenantRow.business_name, role, isActive: true },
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

function paidEvent(orderId, options) {
  const {
    amount,
    currency = "PHP",
    eventType = "checkout_session.payment.paid",
    checkoutId = "cs_test_x",
    paymentId = "pay_test_x",
  } = options ?? {};
  return JSON.stringify({
    data: {
      id: `evt_test_${stamp}`,
      type: "event",
      attributes: {
        type: eventType,
        data: {
          id: checkoutId,
          type: "checkout_session",
          attributes: {
            reference_number: orderId,
            payments: [
              {
                id: paymentId,
                type: "payment",
                attributes: { status: "paid", amount, currency },
              },
            ],
          },
        },
      },
    },
  });
}

function failedEvent(orderId, eventType) {
  return JSON.stringify({
    data: {
      id: `evt_test_${stamp}`,
      type: "event",
      attributes: {
        type: eventType,
        data: {
          id: `pay_test_failed_${stamp}`,
          type: "payment",
          attributes: { reference_number: orderId, amount: 145000, currency: "PHP" },
        },
      },
    },
  });
}

function signedRequest(rawBody, options = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const secret = options.secret ?? TEST_WEBHOOK_SECRET;
  const signature =
    options.signature === undefined
      ? `t=${timestamp},te=${createHmac("sha256", secret)
          .update(`${timestamp}.${rawBody}`)
          .digest("hex")}`
      : options.signature;
  const headers = { "content-type": "application/json" };
  if (signature !== null) headers["paymongo-signature"] = signature;
  return new Request("http://localhost:3000/api/webhooks/paymongo", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261215009500_business_add.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215012500_payment_orders.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215013000_plan_prices.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215021000_module_store.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261216010000_polar_plan_change_receipts.sql", "utf8"));
  // Later migrations must run after the older ones this suite re-applies.
  await db.unsafe(readFileSync("supabase/migrations/20261223330000_payment_reference.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");

  for (const name of ENV_NAMES) {
    savedEnv.set(name, process.env[name]);
  }
  process.env.PAYMONGO_SECRET_KEY = TEST_SECRET_KEY;
  process.env.PAYMONGO_PUBLIC_KEY = TEST_PUBLIC_KEY;
  process.env.PAYMONGO_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  delete process.env.POLAR_ACCESS_TOKEN;
  delete process.env.POLAR_WEBHOOK_SECRET;
  process.env.POLAR_SANDBOX = "true";

  const seeded = await service.from("system_settings").select("key, value").in("key", SETTING_NAMES);
  assert.equal(seeded.error, null, String(seeded.error));
  for (const row of seeded.data ?? []) seededSettings.set(row.key, row.value);
  await resetSettings();
  // These PayMongo tests run with PayMongo on and Polar off.
  await setSetting("payment_method_paymongo_enabled", "true");
  await setSetting("payment_method_polar_enabled", "false");

  globalThis.fetch = async (input, init) => {
    const target =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!target.startsWith("https://api.paymongo.com/")) {
      return originalFetch(input, init);
    }
    sessionCounter += 1;
    const headers = new Headers(init?.headers ?? {});
    captured.push({
      url: target,
      authorization: headers.get("authorization"),
      requestBody: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(
      JSON.stringify({
        data: {
          id: `cs_test_${stamp}_${sessionCounter}`,
          attributes: { checkout_url: `https://checkout.paymongo.com/test/${sessionCounter}` },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  ownerA = await makeUser(tenantA, "owner-a", "client_admin");
  ownerB = await makeUser(tenantB, "owner-b", "client_admin");
  staffA = await makeUser(tenantA, "staff-a", "client_user");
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
      and detail->>'stage' = 'paymongo-webhook'
      and code in ('CRM_CONFIG_MISSING', 'CRM_UNAUTHORIZED', 'CRM_PAYMENT_FULFILL_FAILED')
  `;
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  for (const key of SETTING_NAMES) {
    await setSetting(key, SETTING_VALUES[key]);
  }
  await setSetting("payment_method_paymongo_enabled", "false");
  await setSetting("payment_method_polar_enabled", "true");
  for (const name of ENV_NAMES) {
    const value = savedEnv.get(name);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await db.close();
});

test("the pay screen prices come from system_settings and missing peso says so plainly", async () => {
  for (const [key, value] of Object.entries(SETTING_VALUES)) {
    assert.equal(seededSettings.get(key), value, `migration seeded ${key}`);
  }
  await resetSettings();
  const catalog = await readPaymentCatalog();
  const model = paymentScreenModel({
    currentPlan: "crm_system",
    catalog,
    configured: true,
  });

  assert.equal(model.currentPlanLabel, "Growth");
  assert.equal(model.slot.onceUsd, "$25 once");
  assert.equal(model.slot.oncePhp, "\u20b11,450 once");
  assert.equal(model.slot.monthlyUsd, "$15 a month while a business uses it");
  assert.equal(model.slot.monthlyPhp, "\u20b1850 a month while a business uses it");
  assert.equal(model.slot.canBuy, true);
  assert.equal(model.slot.missingLine, null);

  assert.deepEqual(
    model.plans.map((plan) => plan.label),
    ["Starter", "Growth", "Agency"],
    "the screen names the three approved plans",
  );
  const starter = model.plans.find((plan) => plan.value === "starter");
  assert.ok(starter);
  assert.equal(starter.isFree, true);
  assert.equal(starter.priceUsd, "Free");
  assert.equal(starter.pricePhp, "Free");
  assert.equal(starter.canUpgrade, false, "no one buys Starter");
  assert.equal(starter.upgradeLabel, null);
  assert.equal(starter.missingLine, null);
  assert.equal(starter.limitLine, "Includes 1 business and 1 staff seat.");
  assert.equal(starter.audience, "For a single business getting started.");

  const growth = model.plans.find((plan) => plan.value === "crm_system");
  assert.ok(growth);
  assert.equal(growth.isCurrent, true);
  assert.equal(growth.priceUsd, "$19 a month per account");
  assert.equal(growth.pricePhp, "\u20b11,099 a month per account");
  assert.equal(growth.limitLine, "Includes 3 businesses and 3 staff seats.");
  assert.equal(growth.audience, "For a growing team that runs more than one business.");

  const full = model.plans.find((plan) => plan.value === "full_automate");
  assert.ok(full);
  assert.equal(full.label, "Agency");
  assert.equal(full.priceUsd, "$49 a month per account");
  assert.equal(full.pricePhp, "\u20b12,799 a month per account");
  assert.equal(full.limitLine, "Includes 10 businesses and 10 staff seats.");
  assert.equal(full.audience, "For a larger team that manages many businesses.");
  assert.equal(full.canUpgrade, true);
  assert.equal(full.upgradeLabel, "Upgrade to Agency for \u20b12,799");
  assert.equal(full.missingLine, null);

  // Changing settings changes the screen without a code change.
  await setSetting("business_slot_price_php", "200000");
  const repriced = paymentScreenModel({
    currentPlan: "crm_system",
    catalog: await readPaymentCatalog(),
    configured: true,
  });
  assert.equal(repriced.slot.oncePhp, "\u20b12,000 once");
  await resetSettings();

  // No peso price is invented; the screen says plainly there is none.
  for (const key of [
    "business_slot_price_php",
    "business_slot_monthly_php",
    "plan_price_full_automate_php",
  ]) {
    await setSetting(key, null);
  }
  const noPeso = paymentScreenModel({
    currentPlan: "crm_system",
    catalog: await readPaymentCatalog(),
    configured: true,
  });
  assert.equal(noPeso.slot.oncePhp, PAYMENT_COPY.noPesoPrice);
  assert.equal(noPeso.slot.monthlyPhp, PAYMENT_COPY.noPesoPrice);
  assert.equal(noPeso.slot.canBuy, false);
  assert.equal(noPeso.slot.missingLine, PAYMENT_COPY.slotPriceNotSet);
  const noPesoStarter = noPeso.plans.find((plan) => plan.value === "starter");
  assert.ok(noPesoStarter);
  assert.equal(noPesoStarter.isFree, true, "Starter stays free without peso keys");
  assert.equal(noPesoStarter.canUpgrade, false);
  const fullNoPeso = noPeso.plans.find((plan) => plan.value === "full_automate");
  assert.ok(fullNoPeso);
  assert.equal(fullNoPeso.pricePhp, PAYMENT_COPY.noPesoPrice);
  assert.equal(fullNoPeso.canUpgrade, false);
  assert.equal(fullNoPeso.missingLine, PAYMENT_COPY.planPriceNotSet("full_automate"));
  await resetSettings();
});

test("missing keys fail soft with the plain line and write no order", async () => {
  await resetSettings();
  const before = (await ordersFor(tenantA.id)).length;
  delete process.env.PAYMONGO_SECRET_KEY;
  try {
    currentSession = sessionFor(ownerA, tenantA);
    currentServerClient = ownerA.client;
    const result = await startPaymentAction({ kind: "slot" });
    assert.equal(result.error, PAYMENT_COPY.notSetUp);
    assert.equal(result.checkoutUrl, undefined);
    assert.equal(
      PAYMENT_COPY.notSetUp,
      "Payments are not set up yet. Add PAYMONGO_SECRET_KEY, PAYMONGO_PUBLIC_KEY and PAYMONGO_WEBHOOK_SECRET to .env, then restart the app.",
    );
    assert.equal((await ordersFor(tenantA.id)).length, before, "no order row was written");
    assert.equal(captured.length, 0, "no provider call was made");

    const offlineModel = paymentScreenModel({
      currentPlan: "crm_system",
      catalog: await readPaymentCatalog(),
      configured: false,
    });
    assert.equal(offlineModel.setupLine, PAYMENT_COPY.notSetUp);
    assert.equal(offlineModel.slot.canBuy, false);
  } finally {
    process.env.PAYMONGO_SECRET_KEY = TEST_SECRET_KEY;
  }
});

test("a tampered browser amount is ignored, the server prices the order, and a double click reuses it", async () => {
  await resetSettings();
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;

  const first = await startPaymentAction({
    kind: "slot",
    amount: 1,
    amountCents: 1,
    price_cents: 1,
    currency: "USD",
  });
  assert.equal(first.error, null, JSON.stringify(first));
  assert.match(first.checkoutUrl ?? "", /^https:\/\/checkout\.paymongo\.com\//);

  const orders = await ordersFor(tenantA.id);
  assert.equal(orders.length, 1, "one order row was created");
  slotOrder = orders[0];
  assert.equal(slotOrder.status, "pending");
  assert.equal(slotOrder.kind, "slot");
  assert.equal(slotOrder.plan, null);
  assert.equal(slotOrder.amount_cents, 145000, "amount comes from system_settings, not the browser");
  assert.equal(slotOrder.currency, "PHP");
  assert.equal(slotOrder.tenant_id, tenantA.id);
  assert.equal(slotOrder.user_id, ownerA.id);
  assert.equal(slotOrder.checkout_url, first.checkoutUrl);
  assert.ok(slotOrder.provider_checkout_id);

  assert.equal(captured.length, 1, "one checkout session was opened");
  const requestBody = captured[0].requestBody;
  assert.equal(requestBody.data.attributes.line_items[0].amount, 145000);
  assert.equal(requestBody.data.attributes.line_items[0].currency, "PHP");
  assert.equal(requestBody.data.attributes.line_items[0].quantity, 1);
  assert.match(slotOrder.reference, /^TRX-\d{8}-[A-Z0-9]{8}$/);
  assert.equal(
    requestBody.data.attributes.reference_number,
    slotOrder.reference,
    "PayMongo carries the short reference, not the order id",
  );
  assert.equal(requestBody.data.attributes.metadata.order_id, slotOrder.id);
  assert.match(requestBody.data.attributes.success_url, /\/settings\/plan\/return\?order=/);
  assert.ok(requestBody.data.attributes.payment_method_types.includes("card"));
  assert.equal(
    captured[0].authorization,
    `Basic ${Buffer.from(`${TEST_SECRET_KEY}:`).toString("base64")}`,
    "secret key is sent only to PayMongo from the server",
  );

  const second = await startPaymentAction({ kind: "slot", amount: 999999 });
  assert.equal(second.error, null, JSON.stringify(second));
  assert.equal(second.checkoutUrl, first.checkoutUrl, "double click returns the same checkout");
  assert.equal((await ordersFor(tenantA.id)).length, 1, "double click keeps one order");
  assert.equal(captured.length, 1, "double click opens no second checkout session");
});

test("another business cannot see or change the order, and staff cannot pay", async () => {
  const leaked = await ownerB.client
    .from("payment_orders")
    .select("*")
    .eq("id", slotOrder.id);
  assert.equal(leaked.error, null, String(leaked.error));
  assert.equal((leaked.data ?? []).length, 0, "tenant B sees zero orders of tenant A");

  const probed = await readPaymentOrder(ownerB.client, tenantB.id, slotOrder.id);
  assert.equal(probed.ok, true);
  assert.equal(probed.data, null);

  const changed = await ownerB.client
    .from("payment_orders")
    .update({ status: "paid", amount_cents: 1 })
    .eq("id", slotOrder.id)
    .select("id");
  assert.equal((changed.data ?? []).length, 0, "tenant B cannot edit tenant A's order");

  const forged = await ownerB.client
    .from("payment_orders")
    .insert({
      tenant_id: tenantA.id,
      user_id: ownerB.id,
      kind: "slot",
      amount_cents: 1,
      currency: "PHP",
    })
    .select("id");
  assert.equal((forged.data ?? []).length, 0, "a client cannot insert an order");

  const stillPending = await service
    .from("payment_orders")
    .select("status, amount_cents")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(stillPending.error, null, String(stillPending.error));
  assert.equal(stillPending.data.status, "pending");
  assert.equal(stillPending.data.amount_cents, 145000);

  const staffRows = await staffA.client
    .from("payment_orders")
    .select("id")
    .eq("tenant_id", tenantA.id);
  assert.equal((staffRows.data ?? []).length, 0, "staff cannot read payment orders");

  currentSession = sessionFor(staffA, tenantA, "client_user");
  currentServerClient = staffA.client;
  const staffPay = await startPaymentAction({ kind: "slot" });
  assert.equal(staffPay.error, PAYMENT_COPY.onlyOwner);
  assert.equal(staffPay.checkoutUrl, undefined);

  currentSession = sessionFor(ownerB, tenantB);
  currentServerClient = ownerB.client;
  const own = await startPaymentAction({ kind: "slot" });
  assert.equal(own.error, null, JSON.stringify(own));
  const bOrders = await ordersFor(tenantB.id);
  assert.equal(bOrders.length, 1);
  orderB = bOrders[0];
  assert.equal(orderB.tenant_id, tenantB.id);
  assert.equal(orderB.user_id, ownerB.id);
  assert.notEqual(orderB.id, slotOrder.id);
  assert.equal((await ordersFor(tenantA.id)).length, 1, "tenant A still has its one order");

  const ownRead = await readPaymentOrder(ownerA.client, tenantA.id, slotOrder.id);
  assert.equal(ownRead.ok, true);
  assert.equal(ownRead.data?.status, "pending");
});

test("a wrong or missing signature is refused and changes nothing", async () => {
  const beforeSlots = (await slotsFor(ownerA.id)).length;
  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;
  const raw = paidEvent(slotOrder.id, {
    amount: 145000,
    checkoutId: slotOrder.provider_checkout_id,
    paymentId: "pay_wrong_signature",
  });

  const wrongSecret = await POST(signedRequest(raw, { secret: "wrong-secret" }));
  assert.equal(wrongSecret.status, 401);
  const wrongBody = await wrongSecret.json();
  assert.equal(wrongBody.code, "CRM_UNAUTHORIZED");
  assert.equal(wrongBody.message, "The webhook could not be verified.");

  const missingHeader = await POST(signedRequest(raw, { signature: null }));
  assert.equal(missingHeader.status, 401);

  const timestamp = String(Math.floor(Date.now() / 1000));
  const tampered = raw.replace("145000", "1");
  const signatureForOriginal = `t=${timestamp},te=${createHmac("sha256", TEST_WEBHOOK_SECRET)
    .update(`${timestamp}.${raw}`)
    .digest("hex")}`;
  const tamperedBody = await POST(signedRequest(tampered, { signature: signatureForOriginal }));
  assert.equal(tamperedBody.status, 401, "a changed body invalidates the signature");

  const afterRefusals = await ordersFor(tenantA.id);
  const still = afterRefusals.find((row) => row.id === slotOrder.id);
  assert.equal(still.status, "pending", "a refused webhook changes no order status");
  assert.equal(still.paid_at, null);
  assert.equal((await slotsFor(ownerA.id)).length, beforeSlots, "no slot was created");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit, "no audit was written");
  const { data: tenantRow } = await service
    .from("tenants")
    .select("plan")
    .eq("id", tenantA.id)
    .single();
  assert.equal(tenantRow.plan, "crm_system");

  delete process.env.PAYMONGO_WEBHOOK_SECRET;
  try {
    const noSecret = await POST(signedRequest(raw));
    assert.equal(noSecret.status, 503, "a missing webhook secret fails closed");
    const noSecretBody = await noSecret.json();
    assert.equal(noSecretBody.code, "CRM_CONFIG_MISSING");
  } finally {
    process.env.PAYMONGO_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  }
});

test("a signed paid webhook pays a slot once; a replay changes nothing", async () => {
  const raw = paidEvent(slotOrder.id, {
    amount: 145000,
    checkoutId: slotOrder.provider_checkout_id,
    paymentId: "pay_slot_1",
  });
  const response = await POST(signedRequest(raw));
  assert.equal(response.status, 200);
  const responseBody = await response.json();
  assert.equal(responseBody.ok, true);
  assert.equal(responseBody.duplicate, false);

  const { data: paidOrder, error: orderError } = await service
    .from("payment_orders")
    .select("*")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(orderError, null, String(orderError));
  assert.equal(paidOrder.status, "paid");
  assert.ok(paidOrder.paid_at);
  assert.equal(paidOrder.failed_at, null);
  assert.equal(paidOrder.provider_payment_id, "pay_slot_1");

  const slots = await slotsFor(ownerA.id);
  assert.equal(slots.length, 1, "one slot was created");
  assert.equal(slots[0].request_key, slotOrder.id);
  assert.equal(slots[0].price_cents, 2500);
  assert.equal(slots[0].monthly_cents, 1500);
  assert.equal(slots[0].used_by_tenant_id, null, "an empty slot is free");

  const audit = await paymentAuditFor(tenantA.id);
  assert.equal(audit.length, 1, "one audit event was written");
  assert.equal(audit[0].target_type, "payment_order");
  assert.equal(audit[0].target_id, slotOrder.id);
  assert.equal(audit[0].actor_id, ownerA.id);
  assert.equal(audit[0].detail.kind, "slot");
  assert.equal(audit[0].detail.amount_cents, 145000);
  assert.equal(audit[0].detail.currency, "PHP");
  assert.equal(audit[0].detail.provider_payment_id, "pay_slot_1");
  assert.equal(audit[0].detail.slot_id, slots[0].id);

  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.ok, true);
  assert.equal(replayBody.duplicate, true);

  const { data: afterReplay } = await service
    .from("payment_orders")
    .select("status, paid_at, provider_payment_id")
    .eq("id", slotOrder.id)
    .single();
  assert.equal(afterReplay.status, "paid");
  assert.equal(afterReplay.paid_at, paidOrder.paid_at, "replay did not touch paid_at");
  assert.equal((await slotsFor(ownerA.id)).length, 1, "replay created no second slot");
  assert.equal((await paymentAuditFor(tenantA.id)).length, 1, "replay wrote no second audit");
});

test("a failed or expired event marks the order failed and changes nothing", async () => {
  const expired = await POST(
    signedRequest(failedEvent(orderB.id, "checkout_session.expired")),
  );
  assert.equal(expired.status, 200);
  const expiredBody = await expired.json();
  assert.equal(expiredBody.ok, true);
  assert.equal(expiredBody.changed, true);
  const { data: orderBRow } = await service
    .from("payment_orders")
    .select("status, failed_at, paid_at")
    .eq("id", orderB.id)
    .single();
  assert.equal(orderBRow.status, "failed");
  assert.ok(orderBRow.failed_at);
  assert.equal(orderBRow.paid_at, null);
  assert.equal((await slotsFor(ownerB.id)).length, 0);
  assert.equal((await paymentAuditFor(tenantB.id)).length, 0);

  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;
  const started = await startPaymentAction({ kind: "slot" });
  assert.equal(started.error, null, JSON.stringify(started));
  const orders = await ordersFor(tenantA.id);
  assert.equal(orders.length, 2, "a paid order is not reused");
  const fresh = orders.find((row) => row.status === "pending");
  assert.ok(fresh);
  assert.notEqual(fresh.id, slotOrder.id);

  const beforeSlots = (await slotsFor(ownerA.id)).length;
  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;
  const failedRaw = failedEvent(fresh.id, "payment.failed");
  const failed = await POST(signedRequest(failedRaw));
  assert.equal(failed.status, 200);
  const failedBody = await failed.json();
  assert.equal(failedBody.ok, true);
  assert.equal(failedBody.changed, true);

  const { data: failedRow } = await service
    .from("payment_orders")
    .select("status, failed_at, paid_at")
    .eq("id", fresh.id)
    .single();
  assert.equal(failedRow.status, "failed");
  assert.ok(failedRow.failed_at);
  assert.equal(failedRow.paid_at, null);
  assert.equal((await slotsFor(ownerA.id)).length, beforeSlots, "failed payment adds no slot");
  assert.equal(
    (await paymentAuditFor(tenantA.id)).length,
    beforeAudit,
    "failed payment writes no paid audit",
  );

  const replay = await POST(signedRequest(failedRaw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.changed, false, "a replayed failed event changes nothing");
});

test("plan upgrade is blocked until the peso plan price is set, then paid once and applied once", async () => {
  await resetSettings();
  await setSetting("plan_price_full_automate_php", null);
  currentSession = sessionFor(ownerA, tenantA);
  currentServerClient = ownerA.client;

  const blocked = await startPaymentAction({ kind: "plan_upgrade", plan: "full_automate" });
  assert.equal(blocked.error, PAYMENT_COPY.planPriceNotSet("full_automate"));
  assert.equal(blocked.checkoutUrl, undefined);
  assert.equal(
    (await ordersFor(tenantA.id)).filter((row) => row.kind === "plan_upgrade").length,
    0,
    "a blocked upgrade writes no order",
  );

  await setSetting("plan_price_full_automate_php", "279900");
  const started = await startPaymentAction({
    kind: "plan_upgrade",
    plan: "full_automate",
    amount: 1,
  });
  assert.equal(started.error, null, JSON.stringify(started));
  const planOrders = (await ordersFor(tenantA.id)).filter((row) => row.kind === "plan_upgrade");
  assert.equal(planOrders.length, 1);
  planOrder = planOrders[0];
  assert.equal(planOrder.plan, "full_automate");
  assert.equal(planOrder.amount_cents, 279900, "plan amount comes from system_settings");
  assert.equal(planOrder.currency, "PHP");
  assert.equal(planOrder.status, "pending");
  assert.equal(
    captured[captured.length - 1].requestBody.data.attributes.line_items[0].amount,
    279900,
  );

  const sidegrade = await startPaymentAction({ kind: "plan_upgrade", plan: "crm_system" });
  assert.equal(sidegrade.error, PAYMENT_COPY.notUpgrade);
  const starterBuy = await startPaymentAction({ kind: "plan_upgrade", plan: "starter" });
  assert.equal(starterBuy.error, PAYMENT_COPY.notUpgrade, "nobody can buy Starter");

  const beforeAudit = (await paymentAuditFor(tenantA.id)).length;
  const shortPaid = await POST(
    signedRequest(
      paidEvent(planOrder.id, {
        amount: 1,
        checkoutId: planOrder.provider_checkout_id,
        paymentId: "pay_plan_short",
      }),
    ),
  );
  assert.equal(shortPaid.status, 400, "a paid amount that does not match the order is refused");
  const { data: stillPending } = await service
    .from("payment_orders")
    .select("status")
    .eq("id", planOrder.id)
    .single();
  assert.equal(stillPending.status, "pending");
  const { data: stillPlan } = await service
    .from("tenants")
    .select("plan")
    .eq("id", tenantA.id)
    .single();
  assert.equal(stillPlan.plan, "crm_system");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit);

  const raw = paidEvent(planOrder.id, {
    amount: 279900,
    checkoutId: planOrder.provider_checkout_id,
    paymentId: "pay_plan_1",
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
  const { data: paidPlanOrder } = await service
    .from("payment_orders")
    .select("status, paid_at")
    .eq("id", planOrder.id)
    .single();
  assert.equal(paidPlanOrder.status, "paid");
  assert.ok(paidPlanOrder.paid_at);
  const audit = await paymentAuditFor(tenantA.id);
  assert.equal(audit.length, beforeAudit + 1, "one plan audit event was written");
  const lastAudit = audit[audit.length - 1];
  assert.equal(lastAudit.target_id, planOrder.id);
  assert.equal(lastAudit.detail.kind, "plan_upgrade");
  assert.equal(lastAudit.detail.plan, "full_automate");
  assert.equal(lastAudit.detail.amount_cents, 279900);

  const replay = await POST(signedRequest(raw));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.duplicate, true, "a replayed paid webhook changes nothing");
  assert.equal((await paymentAuditFor(tenantA.id)).length, beforeAudit + 1);
  assert.equal((await slotsFor(ownerA.id)).length, 1, "a plan upgrade adds no slot");

  const readBack = await readPaymentOrder(ownerA.client, tenantA.id, planOrder.id);
  assert.equal(readBack.ok, true);
  assert.equal(readBack.data?.status, "paid");
});

test("the return page reads status only and the browser never receives the secret key", () => {
  const returnPage = readFileSync("app/(client)/settings/plan/return/page.tsx", "utf8");
  assert.doesNotMatch(returnPage, /\.update\s*\(|\.insert\s*\(|\.upsert\s*\(|\.rpc\s*\(/);
  assert.doesNotMatch(returnPage, /fulfillPaymentOrder|createCheckout/);

  const panel = readFileSync("components/client/PlanPaymentPanel.tsx", "utf8");
  assert.doesNotMatch(panel, /PAYMONGO_SECRET_KEY|PAYMONGO_WEBHOOK_SECRET|sk_test|sk_live/);
  assert.doesNotMatch(panel, /getPaymentProvider|lib\/payments\/paymongo/);

  const webhookRoute = readFileSync("app/api/webhooks/paymongo/route.ts", "utf8");
  assert.doesNotMatch(webhookRoute, /console\.(log|error|warn)\([^)]*(guarded\.text|rawBody|request)/);

  const switcher = readFileSync("components/client/BusinessSwitcher.tsx", "utf8");
  assert.match(switcher, /Plan and payment/);
  assert.match(switcher, /\/settings\?tab=money/);
  const settingsPage = readFileSync("app/(client)/settings/page.tsx", "utf8");
  assert.match(settingsPage, /\/settings\/plan/);
  assert.match(settingsPage, /PLAN_LABEL\[tenant\.plan\]/);

  const envExample = readFileSync(".env.example", "utf8");
  for (const name of ["PAYMONGO_SECRET_KEY", "PAYMONGO_PUBLIC_KEY", "PAYMONGO_WEBHOOK_SECRET"]) {
    assert.match(envExample, new RegExp(`^# .*\\r?\\n${name}=$`, "m"));
  }
  assert.equal(USD, "[$]");
});
