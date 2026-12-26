import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Failed-payment grace. A past_due event starts seven days once, a duplicate
 * never moves the date, refund and cancel stay outside grace, day seven drops
 * to Starter without deleting data, admin sees the grace list, and a later
 * successful payment restores the plan and removes the banner.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP payments grace test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const { POST } = await import("@/app/api/webhooks/polar/route");
const { listPaymentGraceAccounts, readPaymentGraceState } = await import("@/lib/db/payments");
const { paymentGraceBanner } = await import("@/lib/payments/grace");
const { readPlanLimitState } = await import("@/lib/db/limits");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const WEBHOOK_KEY = Buffer.from("polar-grace-signing-key-32byte!!", "utf8");
const TEST_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;
let savedSecret;
let tenantA;
let tenantB;
let ownerA;

function sign(rawBody) {
  const id = `wh_grace_${stamp}_${Math.random().toString(36).slice(2)}`;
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

function pastDueEvent(tenantId, failedAt) {
  return JSON.stringify({
    type: "subscription.past_due",
    timestamp: failedAt,
    data: {
      id: `sub_grace_${stamp}`,
      status: "past_due",
      metadata: { tenant_id: tenantId, kind: "plan_upgrade" },
    },
  });
}

function subscriptionActiveEvent(tenantId) {
  return JSON.stringify({
    type: "subscription.active",
    timestamp: new Date().toISOString(),
    data: {
      id: `sub_grace_${stamp}`,
      status: "active",
      metadata: { tenant_id: tenantId, kind: "plan_upgrade" },
    },
  });
}

function renewalPaidEvent(tenantId) {
  return JSON.stringify({
    type: "order.paid",
    timestamp: new Date().toISOString(),
    data: {
      id: `ord_grace_renewal_${stamp}`,
      status: "paid",
      net_amount: 4900,
      currency: "usd",
      metadata: { tenant_id: tenantId, order_id: crypto.randomUUID(), kind: "plan_upgrade" },
    },
  });
}

async function makeTenant(label, plan = "crm_system") {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Grace QA ${label} ${stamp}`,
      slug: `grace-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `grace-owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `grace-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function makeOwner(tenantRow) {
  const email = `grace-owner-${stamp}@example.com`;
  const password = `Grace-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  const member = await service
    .from("tenant_members")
    .insert({ user_id: user.id, tenant_id: tenantRow.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: "Grace Owner",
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
  return { id: user.id, client };
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261215017000_payment_grace_downgrade.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215021000_module_store.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261215023000_subscription_history_fees.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261216010000_polar_plan_change_receipts.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  savedSecret = process.env.POLAR_WEBHOOK_SECRET;
  process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET;

  tenantA = await makeTenant("a", "crm_system");
  tenantB = await makeTenant("b", "crm_system");
  ownerA = await makeOwner(tenantA);
});

afterAll(async () => {
  if (savedSecret === undefined) delete process.env.POLAR_WEBHOOK_SECRET;
  else process.env.POLAR_WEBHOOK_SECRET = savedSecret;

  for (const tenantId of [tenantA?.id, tenantB?.id].filter(Boolean)) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("custom_field_defs").delete().eq("tenant_id", tenantId);
    await service.from("customer_invoice_files").delete().eq("tenant_id", tenantId);
    await service.from("customer_invoices").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of [tenantA?.id, tenantB?.id].filter(Boolean)) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  if (ownerA?.id) await service.auth.admin.deleteUser(ownerA.id).catch(() => undefined);
  await db.close();
});

test("grace banner uses the real date and shows the days left", () => {
  const banner = paymentGraceBanner({
    state: "grace",
    plan: "crm_system",
    failedAt: "2026-12-17T10:00:00.000Z",
    graceEndsAt: "2026-12-24T10:00:00.000Z",
    restorePlan: "crm_system",
    daysLeft: 7,
    readOnlyAt: null,
  });
  assert.deepEqual(banner, {
    line: "Your payment did not go through. Update your card before 24 December, or the plan drops to Starter.",
    daysLeftLine: "7 days left.",
    daysLeft: 7,
    endsOn: "24 December",
  });
});

test("a failed subscription starts grace once, duplicate does not extend it, and admin lists it", async () => {
  // The grace end and the days left are measured by the database clock, so the
  // event time comes from that clock too. The test machine runs a second or
  // two ahead, and a grace end built here would read as one day more than seven.
  const [{ now: failedAt }] = await db.unsafe("select now() as now");
  const first = await POST(signedRequest(pastDueEvent(tenantA.id, failedAt.toISOString())));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.changed, true);
  assert.equal(firstBody.state, "grace");
  assert.equal(firstBody.plan, "crm_system");

  const state = await readPaymentGraceState(service, tenantA.id);
  assert.equal(state.ok, true, state.ok ? "" : state.error.message);
  if (!state.ok) return;
  assert.equal(state.data.state, "grace");
  assert.equal(state.data.plan, "crm_system");
  assert.equal(state.data.restorePlan, "crm_system");
  assert.ok(state.data.daysLeft >= 6 && state.data.daysLeft <= 7);

  const { data: beforeRow } = await service
    .from("tenants")
    .select("payment_failed_at, payment_grace_ends_at")
    .eq("id", tenantA.id)
    .single();
  await new Promise((resolve) => setTimeout(resolve, 20));

  const later = new Date(failedAt.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const duplicate = await POST(signedRequest(pastDueEvent(tenantA.id, later)));
  assert.equal(duplicate.status, 200);
  const duplicateBody = await duplicate.json();
  assert.equal(duplicateBody.changed, false);
  assert.equal(duplicateBody.duplicate, true);

  const { data: afterRow } = await service
    .from("tenants")
    .select("payment_failed_at, payment_grace_ends_at")
    .eq("id", tenantA.id)
    .single();
  assert.equal(afterRow.payment_failed_at, beforeRow.payment_failed_at, "first failure date stays");
  assert.equal(afterRow.payment_grace_ends_at, beforeRow.payment_grace_ends_at, "grace end stays");

  const listed = await listPaymentGraceAccounts(service);
  assert.equal(listed.ok, true, listed.ok ? "" : listed.error.message);
  if (listed.ok) {
    const row = listed.data.find((account) => account.tenantId === tenantA.id);
    assert.ok(row, "admin list includes the account in grace");
    assert.equal(row.state, "grace");
    assert.equal(row.restorePlan, "crm_system");
    assert.ok(row.failedAt);
    assert.ok(row.graceEndsAt);
  }
});

test("refund and cancellation are not failed payments and start no grace", async () => {
  for (const type of ["order.refunded", "refund.created", "subscription.canceled", "subscription.revoked"]) {
    const raw = JSON.stringify({
      type,
      timestamp: new Date().toISOString(),
      data: { id: `evt_${type}_${stamp}`, metadata: { tenant_id: tenantB.id } },
    });
    const response = await POST(signedRequest(raw));
    assert.equal(response.status, 202, type);
  }
  const { data: row } = await service
    .from("tenants")
    .select("payment_state, payment_failed_at, payment_restore_plan, plan")
    .eq("id", tenantB.id)
    .single();
  assert.equal(row.payment_state, "current");
  assert.equal(row.payment_failed_at, null);
  assert.equal(row.payment_restore_plan, null);
  assert.equal(row.plan, "crm_system");
});

test("a later successful payment restores the plan at once and removes the banner", async () => {
  const restored = await POST(signedRequest(subscriptionActiveEvent(tenantA.id)));
  assert.equal(restored.status, 200);
  const body = await restored.json();
  assert.equal(body.ok, true);
  assert.equal(body.restored, true);
  assert.equal(body.plan, "crm_system");

  const state = await readPaymentGraceState(service, tenantA.id);
  assert.equal(state.ok, true, state.ok ? "" : state.error.message);
  if (!state.ok) return;
  assert.equal(state.data.state, "current");
  assert.equal(state.data.plan, "crm_system");
  assert.equal(state.data.failedAt, null);
  assert.equal(state.data.graceEndsAt, null);
  assert.equal(state.data.restorePlan, null);
  assert.equal(paymentGraceBanner(state.data), null, "banner is gone after recovery");
});

test("day seven drops to Starter, keeps all data readable, and a later renewal restores the plan", async () => {
  // Customer data created before the failure must survive the drop.
  const contact = await service
    .from("contacts")
    .insert({ tenant_id: tenantA.id, name: "Grace Contact" })
    .select("id")
    .single();
  assert.equal(contact.error, null, String(contact.error));
  const invoice = await db`
    insert into public.customer_invoices (tenant_id, number, issue_date, due_date)
    values (${tenantA.id}, ${`GRACE-${stamp}`}, '2026-12-15', '2026-12-30')
    returning id
  `;
  const file = await service
    .from("customer_invoice_files")
    .insert({
      tenant_id: tenantA.id,
      invoice_id: invoice[0].id,
      storage_path: `grace/${stamp}/keep.pdf`,
      name: "keep.pdf",
      size_bytes: 1024,
      mime_type: "application/pdf",
      added_by: ownerA.id,
    })
    .select("id")
    .single();
  assert.equal(file.error, null, String(file.error));
  const field = await service
    .from("custom_field_defs")
    .insert({
      tenant_id: tenantA.id,
      record_type: "person",
      label: "Keep field",
      type: "text",
      choices: [],
      is_required: false,
      position: 1,
      created_by: ownerA.id,
    })
    .select("id")
    .single();
  assert.equal(field.error, null, String(field.error));

  const failedAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  const droppedResponse = await POST(signedRequest(pastDueEvent(tenantA.id, failedAt)));
  assert.equal(droppedResponse.status, 200);
  const droppedBody = await droppedResponse.json();
  assert.equal(droppedBody.state, "dropped");
  assert.equal(droppedBody.plan, "starter");

  const { data: tenantRow } = await service
    .from("tenants")
    .select("plan, payment_state, payment_failed_at, payment_restore_plan")
    .eq("id", tenantA.id)
    .single();
  assert.equal(tenantRow.plan, "starter");
  assert.equal(tenantRow.payment_state, "dropped");
  assert.equal(tenantRow.payment_restore_plan, "crm_system");
  assert.equal(Date.parse(tenantRow.payment_failed_at), Date.parse(failedAt));

  // Every kind of data stays readable through the owner's signed-in client.
  const contactsRead = await ownerA.client
    .from("contacts")
    .select("name")
    .eq("tenant_id", tenantA.id);
  assert.equal(contactsRead.error, null, String(contactsRead.error));
  assert.ok(contactsRead.data.some((row) => row.name === "Grace Contact"));
  const invoicesRead = await ownerA.client
    .from("customer_invoices")
    .select("number")
    .eq("tenant_id", tenantA.id);
  assert.equal(invoicesRead.error, null, String(invoicesRead.error));
  assert.equal(invoicesRead.data.length, 1);
  const filesRead = await ownerA.client
    .from("customer_invoice_files")
    .select("name")
    .eq("tenant_id", tenantA.id);
  assert.equal(filesRead.error, null, String(filesRead.error));
  assert.equal(filesRead.data.length, 1);
  const fieldsRead = await ownerA.client
    .from("custom_field_defs")
    .select("label")
    .eq("tenant_id", tenantA.id);
  assert.equal(fieldsRead.error, null, String(fieldsRead.error));
  assert.equal(fieldsRead.data.length, 1);

  // Starter rules now apply, with the old data still counted.
  const limits = await readPlanLimitState(service, tenantA.id);
  assert.equal(limits.ok, true, limits.ok ? "" : limits.error.message);
  if (limits.ok) {
    assert.equal(limits.data.plan, "starter");
    assert.equal(limits.data.limits.contacts, 200);
    assert.equal(limits.data.usage.contacts, 1);
    assert.equal(limits.data.usage.invoices_month, 1);
  }

  // A later successful renewal brings the plan back at once and clears the banner.
  const renewal = await POST(signedRequest(renewalPaidEvent(tenantA.id)));
  assert.equal(renewal.status, 200);
  const renewalBody = await renewal.json();
  assert.equal(renewalBody.restored, true);
  assert.equal(renewalBody.plan, "crm_system");

  const state = await readPaymentGraceState(service, tenantA.id);
  assert.equal(state.ok, true, state.ok ? "" : state.error.message);
  if (!state.ok) return;
  assert.equal(state.data.state, "current");
  assert.equal(state.data.plan, "crm_system");
  assert.equal(paymentGraceBanner(state.data), null);
});
