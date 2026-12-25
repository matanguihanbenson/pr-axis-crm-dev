import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A quote send names the real cause on the screen. Before this, the mail limits
 * were never seeded, so every send stopped before the provider and the screen
 * said only "The quote did not send." Each test here builds a real quote on a
 * real business and sends it through the app path with a stub provider, so no
 * mail leaves the app.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP quote send reason test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const seedMigration = "supabase/migrations/20261225170000_mail_send_limits_seed.sql";
const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();
const tenants = [];
const original = new Map();

const { sendQuoteToCustomer } = await import("@/app/(client)/quotes/send");
const { sendInvoiceToCustomer } = await import("@/app/(client)/invoices/send");
const { MAIL_FAILURE_WORDS, mailFailureLine } = await import("@/lib/mail-failure-words");
const { QUOTE_SEND } = await import("@/lib/quotes-words");
const { userMessage } = await import("@/lib/errors");

const SETTING_KEYS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
];

function stubProvider(result = { ok: true, providerMessageId: `stub-${stamp}` }) {
  return { name: "stub", send: async () => result };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function makeBusiness(plan) {
  const slug = `quote-reason-${plan}-${stamp}-${tenants.length}`;
  const { data: tenant, error } = await service
    .from("tenants")
    .insert({
      business_name: `Quote Reason ${plan} ${stamp}`,
      slug,
      contact_email: `${slug}@example.com`,
      status: "active",
      plan,
    })
    .select("id, business_name, plan, currency_code, timezone")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(tenant.id);

  const { data: contact, error: contactError } = await service
    .from("contacts")
    .insert({ tenant_id: tenant.id, name: "Ana Reason", email: `${slug}-ana@example.com` })
    .select("id")
    .single();
  assert.equal(contactError, null, String(contactError));
  tenant.contactId = contact.id;

  const { data: quote, error: quoteError } = await service
    .from("quotes")
    .insert({ tenant_id: tenant.id, contact_id: contact.id, title: "Fix the sink" })
    .select("id")
    .single();
  assert.equal(quoteError, null, String(quoteError));
  await service.from("quote_lines").insert({
    quote_id: quote.id,
    description: "Work",
    quantity: 1,
    unit_price_cents: 15000,
    position: 0,
  });
  tenant.quoteId = quote.id;
  return tenant;
}

async function sendQuote(tenant, provider) {
  return sendQuoteToCustomer(service, {
    tenant,
    quoteId: tenant.quoteId,
    from: "noreply@pr-axisdev.com",
    today: today(),
    provider,
  });
}

beforeAll(async () => {
  const { data } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  await db.unsafe(readFileSync(seedMigration, "utf8"));
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("messages").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
  }
  await db.close();
});

test("the mail send limits are seeded, so a Starter quote sends", async () => {
  const tenant = await makeBusiness("starter");
  const stub = stubProvider();
  const result = await sendQuote(tenant, stub);

  assert.equal(result.status, "sent", result.message);

  const { data } = await service
    .from("messages")
    .select("status")
    .eq("tenant_id", tenant.id)
    .eq("status", "sent");
  assert.ok(data && data.length === 1, "one sent message row");
});

test("a Growth quote sends too, with no plan refusal", async () => {
  const tenant = await makeBusiness("crm_system");
  const result = await sendQuote(tenant, stubProvider());
  assert.equal(result.status, "sent", result.message);
  assert.equal("plan" in tenant ? tenant.plan : "crm_system", "crm_system");
});

test("a missing mail limit names the fix and keeps the quote as it was", async () => {
  await service.from("system_settings").delete().eq("key", "mail_minute_limit");
  try {
    const tenant = await makeBusiness("starter");
    const result = await sendQuote(tenant, stubProvider());
    assert.equal(result.status, "failed");
    assert.equal(result.message, MAIL_FAILURE_WORDS.limitConfig);
    assert.match(result.message, /pr-axis/);

    const { data: quote } = await service
      .from("quotes")
      .select("status, token")
      .eq("id", tenant.quoteId)
      .single();
    assert.equal(quote.status, "draft", "the quote stays a draft when nothing was sent");
    assert.equal(quote.token, null, "no link was kept for a send that did not happen");
  } finally {
    await db.unsafe(readFileSync(seedMigration, "utf8"));
  }
});

test("a reached sending limit names the next step", async () => {
  await setSetting("mail_minute_limit", "0");
  try {
    const tenant = await makeBusiness("starter");
    const result = await sendQuote(tenant, stubProvider());
    assert.equal(result.status, "failed");
    assert.equal(result.message, MAIL_FAILURE_WORDS.limit);
    assert.match(result.message, /Settings, Plan/);
  } finally {
    await setSetting("mail_minute_limit", original.get("mail_minute_limit") ?? "10");
  }
});

test("a refused provider names the fix", async () => {
  const tenant = await makeBusiness("starter");
  const result = await sendQuote(
    tenant,
    stubProvider({ ok: false, reason: "rejected", status: 422 }),
  );
  assert.equal(result.status, "failed");
  assert.equal(result.message, MAIL_FAILURE_WORDS.refused);
  assert.match(result.message, /pr-axis/);
});

test("an unknown cause keeps one honest fallback that says the quote did not send", () => {
  assert.equal(mailFailureLine("something new from the provider"), MAIL_FAILURE_WORDS.unknown);
  assert.equal(mailFailureLine(userMessage("CRM_MAIL_LIMIT_FAILED")), MAIL_FAILURE_WORDS.limitConfig);
  assert.match(QUOTE_SEND.failed, /^The quote did not send\./);
  assert.match(QUOTE_SEND.failed, /Nothing was sent/);
  assert.match(QUOTE_SEND.failed, /pr-axis/);
});

test("an invoice send names the same mail causes", async () => {
  const tenant = await makeBusiness("crm_system");
  const { data: invoice, error } = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenant.id,
      contact_id: tenant.contactId,
      number: `INV-R-${stamp}`,
      issue_date: today(),
      due_date: today(),
      total_cents: 15000,
      state: "draft",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  await service.from("customer_invoice_lines").insert({
    tenant_id: tenant.id,
    invoice_id: invoice.id,
    description: "Work",
    quantity: 1,
    unit_price_cents: 15000,
    amount_cents: 15000,
    position: 0,
  });

  const result = await sendInvoiceToCustomer(service, {
    tenant,
    invoiceId: invoice.id,
    from: "noreply@pr-axisdev.com",
    provider: stubProvider({ ok: false, reason: "rejected", status: 422 }),
  });
  assert.equal(result.status, "failed");
  assert.equal(result.message, MAIL_FAILURE_WORDS.refused);
});
