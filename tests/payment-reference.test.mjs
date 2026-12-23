import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The short payment reference: TRX-YYYYMMDD-XXXXXXXX on the paid day in the
 * business timezone. It is made when the order is created, is unique, and is
 * the only payment id a person sees.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP payment reference test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const FORMAT = /^TRX-\d{8}-[A-Z0-9]{8}$/;
const PROVIDER_ID = "01J9K3M8QZ4W7T2V6B0C5X1N3R";
const stamped = Date.now();
const SERVICE = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const tenants = [];

let tenant;
let userId;

async function makeTenant(label, timezone = "Asia/Manila") {
  const { data, error } = await SERVICE.from("tenants")
    .insert({
      business_name: `Reference QA ${label} ${stamped}`,
      slug: `reference-qa-${label}-${stamped}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone,
      currency_code: "USD",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data.id;
}

async function insertOrder(input = {}) {
  const { data, error } = await SERVICE.from("payment_orders")
    .insert({
      tenant_id: tenant,
      user_id: userId,
      provider: "polar",
      kind: "slot",
      plan: null,
      amount_cents: 2500,
      currency: "USD",
      status: "pending",
      ...input,
    })
    .select("id, reference, created_at, paid_at")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

function manilaDay(iso) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date(iso))
    .replaceAll("-", "");
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261223330000_payment_reference.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe("notify pgrst, 'reload schema'");

  tenant = await makeTenant("a");
  const created = await SERVICE.auth.admin.createUser({
    email: `reference-qa-${stamped}@example.com`,
    password: `Reference-${stamped}`,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
});

afterAll(async () => {
  for (const id of tenants) {
    await SERVICE.from("payment_orders").delete().eq("tenant_id", id);
  }
  for (const id of tenants) await SERVICE.from("tenants").delete().eq("id", id);
  if (userId) await SERVICE.auth.admin.deleteUser(userId).catch(() => undefined);
  await db.close();
});

test("every order gets a short reference in the agreed format", async () => {
  const order = await insertOrder();
  assert.match(order.reference, FORMAT);
});

test("orders made in the same moment never share a reference", async () => {
  const rows = await Promise.all(Array.from({ length: 8 }, () => insertOrder()));
  const refs = rows.map((row) => row.reference);
  for (const ref of refs) assert.match(ref, FORMAT);
  assert.equal(new Set(refs).size, refs.length, "all eight differ");
});

test("a paid order uses the paid day in the business timezone", async () => {
  const paidAt = "2026-12-24T16:30:00.000Z";
  const order = await insertOrder({ status: "paid", paid_at: paidAt, currency: "USD" });
  assert.equal(order.reference.slice(0, 13), "TRX-20261225-", "Manila is already the 25th");

  const paidLater = await insertOrder({ status: "paid", paid_at: "2026-12-24T01:00:00.000Z" });
  assert.equal(paidLater.reference.slice(0, 13), "TRX-20261224-");
});

test("a backfilled row takes its date from paid_at or created_at, and a rerun is safe", async () => {
  const order = await insertOrder({ status: "paid", paid_at: "2026-12-20T10:00:00.000Z" });
  await SERVICE.from("payment_orders").update({ reference: null }).eq("id", order.id);

  const migration = readFileSync(
    "supabase/migrations/20261223330000_payment_reference.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);

  const { data } = await SERVICE.from("payment_orders")
    .select("reference")
    .eq("id", order.id)
    .single();
  assert.match(data.reference, FORMAT);
  assert.equal(data.reference.slice(0, 13), "TRX-20261220-", "the paid day, not today");
});

test("the receipt page shows the reference and never the provider id", async () => {
  const order = {
    id: "11111111-1111-4111-8111-111111111111",
    tenantId: tenant,
    userId,
    provider: "polar",
    kind: "slot",
    plan: null,
    moduleCode: null,
    billing: null,
    amountCents: 2500,
    currency: "USD",
    status: "paid",
    checkoutId: null,
    checkoutUrl: null,
    paymentId: PROVIDER_ID,
    reference: "TRX-20261224-K7Q2M9X4",
    paidAt: "2026-12-24T10:00:00.000Z",
    failedAt: null,
    customerEmail: null,
    createdAt: "2026-12-24T09:00:00.000Z",
  };

  mock.module("@/lib/auth/session", () => ({
    getClientSession: async () => ({
      ok: true,
      data: { role: "client_admin", tenant: { id: tenant, business_name: "QA", timezone: "Asia/Manila" } },
    }),
    getEnabledFeatureKeys: async () => [],
    getEnabledModuleIds: async () => [],
    getSession: async () => ({ ok: false }),
  }));
  mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => ({}) }));
  mock.module("@/lib/db/payments", () => ({
    readPaymentOrder: async () => ({ ok: true, data: order }),
  }));
  mock.module("@/lib/db/module-store", () => ({
    readModuleProduct: async () => ({ ok: true, data: null }),
  }));

  const { default: ReceiptPage } = await import("@/app/(client)/settings/plan/receipt/[id]/page");
  const markup = renderToStaticMarkup(
    await ReceiptPage({ params: Promise.resolve({ id: order.id }) }),
  );
  assert.match(markup, /TRX-20261224-K7Q2M9X4/);
  assert.doesNotMatch(markup, new RegExp(PROVIDER_ID));
});

test("the charge history rows carry the reference", async () => {
  const { buildBillingHistoryRows } = await import("@/lib/payments/billing-history");
  const rows = buildBillingHistoryRows([
    {
      id: "22222222-2222-4222-8222-222222222222",
      tenantId: tenant,
      userId,
      provider: "polar",
      kind: "slot",
      plan: null,
      moduleCode: null,
      billing: null,
      amountCents: 2500,
      currency: "USD",
      status: "paid",
      checkoutId: null,
      checkoutUrl: null,
      paymentId: PROVIDER_ID,
      reference: "TRX-20261224-K7Q2M9X4",
      paidAt: "2026-12-24T10:00:00.000Z",
      failedAt: null,
      customerEmail: null,
      createdAt: "2026-12-24T09:00:00.000Z",
    },
  ]);
  assert.equal(rows[0].reference, "TRX-20261224-K7Q2M9X4");
});

test("a PayMongo checkout sends the reference as reference_number", async () => {
  const saved = process.env.PAYMONGO_SECRET_KEY;
  process.env.PAYMONGO_SECRET_KEY = "sk_test_reference";
  const original = globalThis.fetch;
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(String(init.body));
    return new Response(
      JSON.stringify({
        data: {
          id: "cs_reference",
          attributes: { checkout_url: "https://paymongo.test/cs_reference" },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  try {
    const { paymongoProvider } = await import("@/lib/payments/paymongo");
    const opened = await paymongoProvider.createCheckout({
      orderId: "33333333-3333-4333-8333-333333333333",
      reference: "TRX-20261224-K7Q2M9X4",
      tenantId: tenant,
      kind: "slot",
      plan: null,
      amountCents: 2500,
      currency: "PHP",
      productName: "Extra business slot",
      successUrl: "https://app.test/return",
      cancelUrl: "https://app.test/plan",
    });
    assert.equal(opened.ok, true, JSON.stringify(opened));
    assert.equal(
      sent.data.attributes.reference_number,
      "TRX-20261224-K7Q2M9X4",
      "PayMongo carries our reference, not the order id",
    );
  } finally {
    globalThis.fetch = original;
    if (saved === undefined) delete process.env.PAYMONGO_SECRET_KEY;
    else process.env.PAYMONGO_SECRET_KEY = saved;
  }
});
