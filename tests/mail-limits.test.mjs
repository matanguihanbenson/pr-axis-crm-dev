import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-105. The cap and the spend watch. The counter lives in `mail_send_ledger`
 * and the checks run in one database function, so twenty parallel calls take
 * exactly the limit and a refused send writes no cost and no message.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const { reserveMailSend, readMailSpend } = await import("@/lib/mail/limits");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();

const SETTING_KEYS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
  "mail_warn_percent",
  "mail_global_paused",
];

const DEFAULT_SETTINGS = {
  mail_minute_limit: "10",
  mail_tenant_day_limit: "100",
  mail_plan_day_crm_system: "50",
  mail_plan_day_full_automate: "500",
  mail_global_day_limit: "30",
  mail_cost_micros: "250",
  mail_warn_percent: "80",
  mail_global_paused: "false",
};

const original = new Map();
const tenants = new Map();

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function removeSetting(key) {
  const { error } = await service.from("system_settings").delete().eq("key", key);
  assert.equal(error, null, String(error));
}

async function createTenant(label, plan = "crm_system") {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `mail-limit-${stamp}-${label}`,
      business_name: `Mail Limit ${label} ${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${String(tenants.size).padStart(2, "0")}`,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.set(label, data.id);
  return data.id;
}

async function ledgerRows(tenantId) {
  const { data, error } = await service
    .from("mail_send_ledger")
    .select("id, cost_micros")
    .eq("tenant_id", tenantId)
    .order("id");
  assert.equal(error, null, String(error));
  return data;
}

async function clearLedger() {
  const { error } = await service.from("mail_send_ledger").delete().gte("id", 0);
  assert.equal(error, null, String(error));
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261211000500_mail_limits.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await setSetting(key, value);
  }

  await createTenant("parallel");
  await createTenant("warning");
  await createTenant("runaway");
  await createTenant("bystander");
  await createTenant("global-a");
  await createTenant("global-b");
  await createTenant("paused");
  await createTenant("other");
  await createTenant("order");
  await createTenant("spend");
});

afterAll(async () => {
  for (const tenantId of tenants.values()) {
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("mail_spend_alerts").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of tenants.values()) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
    else await removeSetting(key);
  }
});

test("twenty parallel attempts take exactly the limit", async () => {
  const tenantId = tenants.get("parallel");
  const results = await Promise.all(
    Array.from({ length: 20 }, () => reserveMailSend(service, tenantId)),
  );

  assert.equal(results.filter((result) => result.allowed).length, 10);
  assert.equal(
    results.filter((result) => !result.allowed && result.reason === "minute").length,
    10,
  );

  const rows = await ledgerRows(tenantId);
  assert.equal(rows.length, 10);
  assert.ok(rows.every((row) => row.cost_micros === 250));

  const messages = await service
    .from("mail_messages")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  assert.equal(messages.error, null, String(messages.error));
  assert.equal(messages.count, 0);
});

test("a refused send writes no cost and no message", async () => {
  const tenantId = tenants.get("parallel");
  const before = await ledgerRows(tenantId);

  const refused = await reserveMailSend(service, tenantId);
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, "minute");
  assert.match(refused.message, /reached its sending limit/);

  const after = await ledgerRows(tenantId);
  assert.equal(after.length, before.length);

  const { data: events, error: eventError } = await service
    .from("health_events")
    .select("code, detail")
    .eq("tenant_id", tenantId)
    .eq("code", "CRM_MAIL_OVER_PLAN");
  assert.equal(eventError, null, String(eventError));
  assert.ok(events.length >= 1, "a refusal is stored as a health event");
  assert.equal(events[0].detail.cap, "minute");
});

test("the warning event fires once a day per tenant", async () => {
  const tenantId = tenants.get("warning");
  await setSetting("mail_warn_percent", "10");

  for (let index = 0; index < 7; index += 1) {
    const result = await reserveMailSend(service, tenantId);
    assert.equal(result.allowed, true, `send ${index + 1}`);
  }

  const { data, error } = await service
    .from("health_events")
    .select("id, code, detail")
    .eq("tenant_id", tenantId)
    .eq("code", "CRM_MAIL_SPEND_WARNING");
  assert.equal(error, null, String(error));
  assert.equal(data.length, 1, "one warning row, not one per send");
  assert.equal(data[0].detail.limit, 50);
  assert.equal(data[0].detail.warnPercent, 10);

  await setSetting("mail_warn_percent", "80");
});

test("a runaway hits its own tenant cap and the other tenant keeps working", async () => {
  await setSetting("mail_tenant_day_limit", "2");
  const runaway = tenants.get("runaway");
  const bystander = tenants.get("bystander");

  assert.equal((await reserveMailSend(service, runaway)).allowed, true);
  assert.equal((await reserveMailSend(service, runaway)).allowed, true);
  const stopped = await reserveMailSend(service, runaway);
  assert.equal(stopped.allowed, false);
  assert.equal(stopped.reason, "tenant_day");

  const other = await reserveMailSend(service, bystander);
  assert.equal(other.allowed, true);

  await setSetting("mail_tenant_day_limit", "100");
});

test("the global cap stops a runaway from any tenant", async () => {
  await clearLedger();
  await setSetting("mail_global_day_limit", "2");

  const a = tenants.get("global-a");
  const b = tenants.get("global-b");
  assert.equal((await reserveMailSend(service, a)).allowed, true);
  assert.equal((await reserveMailSend(service, b)).allowed, true);

  const refused = await reserveMailSend(service, a);
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, "global_day");

  await setSetting("mail_global_day_limit", "30");
});

test("the off switch stops a tenant at once, and the global switch stops everyone", async () => {
  const paused = tenants.get("paused");
  const other = tenants.get("other");

  const { error: tenantPauseError } = await service
    .from("tenants")
    .update({ workflows_paused: true })
    .eq("id", paused);
  assert.equal(tenantPauseError, null, String(tenantPauseError));

  const before = (await ledgerRows(paused)).length;
  const tenantStopped = await reserveMailSend(service, paused);
  assert.equal(tenantStopped.allowed, false);
  assert.equal(tenantStopped.reason, "paused_tenant");
  assert.equal((await ledgerRows(paused)).length, before);
  assert.equal((await reserveMailSend(service, other)).allowed, true);

  await setSetting("mail_global_paused", "true");
  const globalStopped = await reserveMailSend(service, other);
  assert.equal(globalStopped.allowed, false);
  assert.equal(globalStopped.reason, "paused_global");

  await setSetting("mail_global_paused", "false");
  await service.from("tenants").update({ workflows_paused: false }).eq("id", paused);
});

test("a store that fails refuses the send instead of allowing it", async () => {
  const broken = {
    rpc: () => ({ single: async () => ({ data: null, error: { message: "database down" } }) }),
    from: () => {
      throw new Error("database down");
    },
  };
  const result = await reserveMailSend(broken, tenants.get("other"));
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "store");
  assert.match(result.message, /could not check the sending limit/);
});

test("the plan is checked before the pause, and a missing limit refuses", async () => {
  const tenantId = tenants.get("order");
  await service.from("tenants").update({ workflows_paused: true }).eq("id", tenantId);
  await setSetting("mail_plan_day_crm_system", "0");

  const planFirst = await reserveMailSend(service, tenantId);
  assert.equal(planFirst.allowed, false);
  assert.equal(planFirst.reason, "plan");

  await setSetting("mail_plan_day_crm_system", "50");
  await removeSetting("mail_minute_limit");
  const config = await reserveMailSend(service, tenantId);
  assert.equal(config.allowed, false);
  assert.equal(config.reason, "config");

  await setSetting("mail_minute_limit", "10");
  await service.from("tenants").update({ workflows_paused: false }).eq("id", tenantId);
});

test("one query answers today and this month, for the tenant and in total", async () => {
  const tenantId = tenants.get("spend");
  assert.equal((await reserveMailSend(service, tenantId)).allowed, true);
  assert.equal((await reserveMailSend(service, tenantId)).allowed, true);

  const spend = await readMailSpend(service, tenantId);
  assert.equal(spend.ok, true);
  assert.equal(spend.data.tenantTodayMicros, 500);
  assert.equal(spend.data.tenantMonthMicros, 500);
  assert.ok(spend.data.allTodayMicros >= 500);
  assert.ok(spend.data.allMonthMicros >= 500);
});

test("a caller may name a cost and the ledger records that estimate", async () => {
  const tenantId = tenants.get("spend");
  const result = await reserveMailSend(service, tenantId, 999);
  assert.equal(result.allowed, true);

  const rows = await ledgerRows(tenantId);
  assert.equal(rows.at(-1).cost_micros, 999);
});
