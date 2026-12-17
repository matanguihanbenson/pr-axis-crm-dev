import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Fee rates and subscription lifecycle history. Fee rates come only from
 * system_settings and a missing rate is not guessed. Renewals, cancellations,
 * revocations, failed retries and grace recovery are saved from the Polar
 * webhook path; a replay writes nothing twice. Store purchases feed the same
 * admin read function, which returns counts and money only.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP subscription history test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const { POST } = await import("@/app/api/webhooks/polar/route");
const {
  PAYMENT_FEE_KEYS,
  moneyKeptCents,
  paymentFeeCents,
  readPaymentFeeRates,
  summarizePaymentFees,
} = await import("@/lib/payments/fees");
const { readAdminSubscriptionHistory } = await import("@/lib/db/subscription-history");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const WEBHOOK_KEY = Buffer.from("polar-history-signing-key-32!!", "utf8");
const TEST_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;
const savedSecret = process.env.POLAR_WEBHOOK_SECRET;
process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET;

const tenants = [];
const users = [];
let tenantA;
let tenantB;
let ownerA;
let ownerB;
let adminUser;
let adminClient;
let ownerAClient;
let feeSettingBackup = new Map();

function sign(rawBody, id) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const value = createHmac("sha256", WEBHOOK_KEY)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  return { id, timestamp, signature: `v1,${value}` };
}

function signedRequest(rawBody, webhookId) {
  const id = webhookId ?? `wh_hist_${stamp}_${randomUUID()}`;
  const signed = sign(rawBody, id);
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

async function makeTenant(label, plan) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `History QA ${label} ${stamp}`,
      slug: `history-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      contact_name: `Secret Contact ${label}`,
      contact_email: `history-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `history-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(label, role, tenantRow = null) {
  const email = `history-${label}-${stamp}@example.com`;
  const password = `History-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  if (tenantRow) {
    const member = await service
      .from("tenant_members")
      .insert({ user_id: user.id, tenant_id: tenantRow.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
  }
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: `History ${label}`,
      tenant_id: tenantRow?.id ?? null,
      active_tenant_id: tenantRow?.id ?? null,
      role,
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  assert.equal(signedIn.error, null, String(signedIn.error));
  return { id: user.id, client };
}

async function makeOrder(tenantRow, user, options = {}) {
  const { data, error } = await service
    .from("payment_orders")
    .insert({
      tenant_id: tenantRow.id,
      user_id: user.id,
      provider: "polar",
      kind: "plan_upgrade",
      plan: options.plan ?? "full_automate",
      amount_cents: options.amountCents ?? 4900,
      currency: options.currency ?? "USD",
      status: "pending",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

function orderPaidEvent(order, tenantRow, options = {}) {
  return JSON.stringify({
    type: "order.paid",
    timestamp: options.timestamp ?? new Date().toISOString(),
    data: {
      id: options.paymentId ?? `ord_history_${stamp}_${randomUUID()}`,
      status: "paid",
      paid: true,
      net_amount: options.amount ?? order.amount_cents,
      total_amount: options.amount ?? order.amount_cents,
      currency: options.currency ?? order.currency.toLowerCase(),
      checkout_id: options.checkoutId ?? null,
      subscription_id: options.subscriptionId ?? "sub_history_renewal",
      metadata: {
        order_id: order.id,
        tenant_id: tenantRow.id,
        kind: "plan_upgrade",
        plan: order.plan,
      },
    },
  });
}

function subscriptionEvent(type, tenantRow, options = {}) {
  return JSON.stringify({
    type,
    timestamp: options.timestamp ?? new Date().toISOString(),
    data: {
      id: options.subscriptionId ?? "sub_history_a",
      status: options.status ?? "past_due",
      metadata: { tenant_id: tenantRow.id, kind: "plan_upgrade" },
    },
  });
}

async function historyFor(tenantId, kind) {
  const { data, error } = await service
    .from("subscription_history")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("kind", kind)
    .order("occurred_at", { ascending: true });
  assert.equal(error, null, String(error));
  return data ?? [];
}

beforeAll(async () => {
  for (const file of [
    "20261215009500_business_add.sql",
    "20261215012500_payment_orders.sql",
    "20261215013000_plan_prices.sql",
    "20261215016000_polar_payments.sql",
    "20261215017000_payment_grace_downgrade.sql",
    "20261215021000_module_store.sql",
    "20261215023000_subscription_history_fees.sql",
    "20261216010000_polar_plan_change_receipts.sql",
    "20261218020000_fee_rates_churn_base.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");

  const feeKeys = Object.values(PAYMENT_FEE_KEYS).flatMap((entry) => [entry.percent, entry.fixed]);
  const existingFeeRows = await service.from("system_settings").select("key, value").in("key", feeKeys);
  assert.equal(existingFeeRows.error, null, String(existingFeeRows.error));
  for (const row of existingFeeRows.data ?? []) feeSettingBackup.set(row.key, row.value);

  tenantA = await makeTenant("a", "crm_system");
  tenantB = await makeTenant("b", "crm_system");
  ownerA = await makeUser("owner-a", "client_admin", tenantA);
  ownerB = await makeUser("owner-b", "client_admin", tenantB);
  ownerAClient = ownerA.client;
  adminUser = await makeUser("admin", "praxis_admin");
  adminClient = adminUser.client;
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("subscription_history").delete().eq("tenant_id", tenantId);
    await service.from("module_entitlements").delete().eq("tenant_id", tenantId);
    await service.from("payment_orders").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  for (const [key, value] of feeSettingBackup) {
    await setSetting(key, value);
  }
  if (savedSecret === undefined) delete process.env.POLAR_WEBHOOK_SECRET;
  else process.env.POLAR_WEBHOOK_SECRET = savedSecret;
  await db.close();
});

test("fee rates come from system_settings, seed USD and PHP rates, and never use the dollar fee for pesos", async () => {
  const rows = await service
    .from("system_settings")
    .select("key, value")
    .in("key", [
      PAYMENT_FEE_KEYS.USD.percent,
      PAYMENT_FEE_KEYS.USD.fixed,
      PAYMENT_FEE_KEYS.PHP.percent,
      PAYMENT_FEE_KEYS.PHP.fixed,
    ]);
  assert.equal(rows.error, null, String(rows.error));
  const byKey = new Map((rows.data ?? []).map((row) => [row.key, row.value]));
  assert.equal(byKey.get("payment_fee_percent_usd"), "5");
  assert.equal(byKey.get("payment_fee_fixed_usd"), "50");
  assert.equal(byKey.get("payment_fee_percent_php"), "5");
  assert.equal(byKey.get("payment_fee_fixed_php"), "1500");

  const rates = await readPaymentFeeRates();
  assert.equal(rates.USD.available, true);
  assert.equal(rates.USD.percent, 5);
  assert.equal(rates.USD.fixedCents, 50);
  assert.equal(paymentFeeCents(10000, rates.USD), 550);
  assert.equal(moneyKeptCents(10000, rates.USD), 9450);

  assert.equal(rates.PHP.available, true);
  assert.equal(rates.PHP.percent, 5);
  assert.equal(rates.PHP.fixedCents, 1500);
  assert.equal(paymentFeeCents(10000, rates.PHP), 2000);
  assert.equal(moneyKeptCents(10000, rates.PHP), 8000);
  assert.equal(paymentFeeCents(279900, rates.PHP), 13995 + 1500);

  const summary = summarizePaymentFees(
    [
      { currency: "PHP", amountCents: 279900 },
      { currency: "PHP", amountCents: 145000 },
      { currency: "USD", amountCents: 10000 },
    ],
    rates,
  );
  assert.equal(summary.PHP.paidCents, 424900);
  assert.equal(summary.PHP.feeCents, (13995 + 1500) + (7250 + 1500), "each peso order pays the peso fixed fee");
  assert.equal(summary.PHP.feeCents, summary.PHP.paidCents - summary.PHP.keptCents);
  assert.equal(summary.USD.feeCents, 550, "the dollar order uses the dollar rate");

  await setSetting("payment_fee_percent_php", null);
  try {
    const missingPhp = await readPaymentFeeRates();
    assert.equal(missingPhp.PHP.available, false);
    assert.equal(paymentFeeCents(10000, missingPhp.PHP), null, "a peso amount never falls back to the dollar fee");
    const missingSummary = summarizePaymentFees([{ currency: "PHP", amountCents: 10000 }], missingPhp);
    assert.equal(missingSummary.PHP.feeCents, null);
    assert.equal(missingSummary.PHP.keptCents, null);
    assert.equal(missingPhp.USD.available, true);
  } finally {
    await setSetting(
      "payment_fee_percent_php",
      feeSettingBackup.get("payment_fee_percent_php") ?? "5",
    );
  }

  await setSetting("payment_fee_percent_usd", null);
  try {
    const missing = await readPaymentFeeRates();
    assert.equal(missing.USD.available, false);
    assert.equal(missing.USD.percent, null);
    assert.equal(missing.USD.fixedCents, 50);
    assert.equal(paymentFeeCents(10000, missing.USD), null);
    assert.equal(moneyKeptCents(10000, missing.USD), null);
  } finally {
    await setSetting("payment_fee_percent_usd", feeSettingBackup.get("payment_fee_percent_usd") ?? "5");
  }
});

test("the paid webhook saves one renewal row with account, plan, amount and time and a replay writes nothing", async () => {
  const order = await makeOrder(tenantA, ownerA);
  const raw = orderPaidEvent(order, tenantA, {
    amount: 4900,
    currency: "usd",
    paymentId: `ord_history_paid_${stamp}`,
    subscriptionId: "sub_history_renew_1",
    timestamp: "2031-03-05T10:00:00.000Z",
  });
  const paid = await POST(signedRequest(raw, `wh_hist_renew_${stamp}`));
  assert.equal(paid.status, 200);
  const body = await paid.json();
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, false);

  const rows = await historyFor(tenantA.id, "renewal");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenant_id, tenantA.id);
  assert.equal(rows[0].plan, "full_automate");
  assert.equal(rows[0].amount_cents, 4900);
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[0].occurred_at, "2031-03-05T10:00:00+00:00");

  const replay = await POST(signedRequest(raw, `wh_hist_renew_${stamp}_replay`));
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.duplicate, true);
  assert.equal((await historyFor(tenantA.id, "renewal")).length, 1, "replay writes no renewal twice");
});

test("cancellation and revocation are saved once each and a replay writes nothing", async () => {
  const canceledRaw = subscriptionEvent("subscription.canceled", tenantA, {
    subscriptionId: "sub_history_cancel_1",
    timestamp: "2031-03-06T10:00:00.000Z",
  });
  const canceledId = `wh_hist_cancel_${stamp}`;
  const canceled = await POST(signedRequest(canceledRaw, canceledId));
  assert.equal(canceled.status, 202);
  const canceledReplay = await POST(signedRequest(canceledRaw, canceledId));
  assert.equal(canceledReplay.status, 202);
  const cancellations = await historyFor(tenantA.id, "cancellation");
  assert.equal(cancellations.length, 1);
  assert.equal(cancellations[0].plan, "full_automate");
  assert.equal(cancellations[0].amount_cents, null);
  assert.equal(cancellations[0].currency, null);
  assert.equal(cancellations[0].occurred_at, "2031-03-06T10:00:00+00:00");

  const revokedRaw = subscriptionEvent("subscription.revoked", tenantA, {
    subscriptionId: "sub_history_cancel_1",
    timestamp: "2031-03-07T10:00:00.000Z",
  });
  const revokedId = `wh_hist_revoke_${stamp}`;
  const revoked = await POST(signedRequest(revokedRaw, revokedId));
  assert.equal(revoked.status, 202);
  await POST(signedRequest(revokedRaw, revokedId));
  const revocations = await historyFor(tenantA.id, "revocation");
  assert.equal(revocations.length, 1);
  assert.equal(revocations[0].occurred_at, "2031-03-07T10:00:00+00:00");
});

test("failed retry and grace recovery are saved once and a replay writes nothing", async () => {
  const failedRaw = subscriptionEvent("subscription.past_due", tenantB, {
    subscriptionId: "sub_history_b",
    timestamp: "2031-03-08T10:00:00.000Z",
  });
  const failedId = `wh_hist_pastdue_${stamp}`;
  const failed = await POST(signedRequest(failedRaw, failedId));
  assert.equal(failed.status, 200);
  const failedBody = await failed.json();
  assert.equal(failedBody.state, "grace");
  assert.equal(failedBody.changed, true);
  assert.equal((await historyFor(tenantB.id, "failed_retry")).length, 1);
  await POST(signedRequest(failedRaw, failedId));
  const failedRows = await historyFor(tenantB.id, "failed_retry");
  assert.equal(failedRows.length, 1, "a replay writes no failed retry twice");
  assert.equal(failedRows[0].plan, "crm_system");
  assert.equal(failedRows[0].occurred_at, "2031-03-08T10:00:00+00:00");

  const activeRaw = subscriptionEvent("subscription.active", tenantB, {
    subscriptionId: "sub_history_b",
    status: "active",
    timestamp: "2031-03-09T10:00:00.000Z",
  });
  const activeId = `wh_hist_active_${stamp}`;
  const active = await POST(signedRequest(activeRaw, activeId));
  assert.equal(active.status, 200);
  const activeBody = await active.json();
  assert.equal(activeBody.restored, true);
  const recovered = await historyFor(tenantB.id, "grace_recovery");
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].plan, "crm_system");
  assert.equal(recovered[0].amount_cents, null);
  assert.equal(recovered[0].occurred_at, "2031-03-09T10:00:00+00:00");

  const activeReplay = await POST(signedRequest(activeRaw, activeId));
  assert.equal(activeReplay.status, 202);
  assert.equal((await historyFor(tenantB.id, "grace_recovery")).length, 1);
});

test("a paid recurring order inside grace saves renewal and grace recovery with money", async () => {
  const failedRaw = subscriptionEvent("subscription.past_due", tenantB, {
    subscriptionId: "sub_history_b",
    timestamp: "2031-03-10T10:00:00.000Z",
  });
  const failed = await POST(signedRequest(failedRaw, `wh_hist_pastdue2_${stamp}`));
  assert.equal(failed.status, 200);
  assert.equal((await failed.json()).state, "grace");

  const order = await makeOrder(tenantB, ownerB);
  const raw = orderPaidEvent(order, tenantB, {
    amount: 4900,
    currency: "usd",
    paymentId: `ord_history_paid_b_${stamp}`,
    subscriptionId: "sub_history_b",
    timestamp: "2031-03-11T10:00:00.000Z",
  });
  const webhookId = `wh_hist_paid_grace_${stamp}`;
  const paid = await POST(signedRequest(raw, webhookId));
  assert.equal(paid.status, 200);

  const renewals = (await historyFor(tenantB.id, "renewal")).filter(
    (row) => row.occurred_at === "2031-03-11T10:00:00+00:00",
  );
  assert.equal(renewals.length, 1);
  assert.equal(renewals[0].amount_cents, 4900);
  assert.equal(renewals[0].currency, "USD");
  assert.equal(renewals[0].plan, "full_automate");
  const recoveries = (await historyFor(tenantB.id, "grace_recovery")).filter(
    (row) => row.amount_cents === 4900,
  );
  assert.equal(recoveries.length, 1);
  assert.equal(recoveries[0].plan, "full_automate");
  assert.equal(recoveries[0].currency, "USD");
  assert.ok(recoveries[0].occurred_at);

  const replay = await POST(signedRequest(raw, webhookId));
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).duplicate, true);
  assert.equal(
    (await historyFor(tenantB.id, "renewal")).filter(
      (row) => row.occurred_at === "2031-03-11T10:00:00+00:00",
    ).length,
    1,
  );
  assert.equal(
    (await historyFor(tenantB.id, "grace_recovery")).filter(
      (row) => row.amount_cents === 4900,
    ).length,
    1,
  );
});

test("admin history returns counts and money only, includes store purchases, and refuses clients", async () => {
  const { error: entitlementError } = await service.from("module_entitlements").insert({
    tenant_id: tenantB.id,
    module_code: "extra_pipeline",
    billing: "once",
    amount_cents: 4321,
    currency: "USD",
    paid_at: "2031-03-12T10:00:00.000Z",
  });
  assert.equal(entitlementError, null, String(entitlementError));

  const store = await adminClient.rpc("admin_subscription_history", {
    p_kind: "store_purchase",
    p_from: "2031-03-01T00:00:00.000Z",
    p_to: "2031-04-01T00:00:00.000Z",
  });
  assert.equal(store.error, null, String(store.error));
  assert.equal(store.data.kind, "store_purchase");
  assert.equal(store.data.count, 1);
  assert.equal(store.data.amounts.USD, 4321);
  assert.equal(store.data.plans.full_automate, 1);
  assert.doesNotMatch(JSON.stringify(store.data), /Secret Contact|example\.com|\+1555/);
  assert.deepEqual(Object.keys(store.data).sort(), ["amounts", "count", "kind", "plans"]);

  const renewals = await adminClient.rpc("admin_subscription_history", {
    p_kind: "renewal",
    p_from: "2031-03-01T00:00:00.000Z",
    p_to: "2031-04-01T00:00:00.000Z",
  });
  assert.equal(renewals.error, null, String(renewals.error));
  assert.equal(renewals.data.kind, "renewal");
  assert.equal(renewals.data.count, 2);
  assert.equal(renewals.data.amounts.USD, 9800);
  assert.equal(renewals.data.plans.full_automate, 2);

  const all = await adminClient.rpc("admin_subscription_history", {
    p_kind: "all",
    p_from: "2020-01-01T00:00:00.000Z",
    p_to: "2040-01-01T00:00:00.000Z",
  });
  assert.equal(all.error, null, String(all.error));
  assert.equal(all.data.kind, "all");
  assert.equal(all.data.kinds.cancellation.count, 1);
  assert.equal(all.data.kinds.revocation.count, 1);
  assert.equal(all.data.kinds.failed_retry.count, 2);
  assert.equal(all.data.kinds.grace_recovery.count, 2);
  assert.equal(all.data.kinds.store_purchase.amounts.USD, 4321);

  const viaHelper = await readAdminSubscriptionHistory(adminClient, {
    kind: "store_purchase",
    from: "2031-03-01T00:00:00.000Z",
    to: "2031-04-01T00:00:00.000Z",
  });
  assert.equal(viaHelper.ok, true, viaHelper.ok ? "" : viaHelper.error.message);
  if (viaHelper.ok && viaHelper.data.kind === "store_purchase") {
    assert.equal(viaHelper.data.count, 1);
    assert.equal(viaHelper.data.amounts.USD, 4321);
  }

  const denied = await ownerAClient.rpc("admin_subscription_history", {
    p_kind: "renewal",
    p_from: "2031-03-01T00:00:00.000Z",
    p_to: "2031-04-01T00:00:00.000Z",
  });
  assert.ok(denied.error, "a client is refused");
  assert.match(String(denied.error.message), /CRM_UNAUTHORIZED/);
  assert.equal(denied.data, null);

  const badKind = await adminClient.rpc("admin_subscription_history", {
    p_kind: "nonsense",
    p_from: "2031-03-01T00:00:00.000Z",
    p_to: "2031-04-01T00:00:00.000Z",
  });
  assert.ok(badKind.error, "an unknown kind is refused");
  assert.match(String(badKind.error.message), /CRM_VALIDATION_FAILED/);
});
