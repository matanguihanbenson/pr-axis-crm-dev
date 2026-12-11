import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The stored sending domain and its DNS check. The reader is a fake, so no
 * network is used and every outcome is repeatable.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail domain check: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
mock.module("server-only", () => ({}));

const { addSendingDomain, checkSendingDomain, readSendingDomainView } = await import(
  "@/lib/mail/domain-check"
);
const { sendingDomainRecords } = await import("@/lib/mail/domain");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const now = new Date("2026-12-11T12:00:00.000Z");
const DOMAIN = `anas-shop-${stamp}.example`;
const SELECTOR = "pr-axis";
const PUBLIC_KEY = "MIIBfakekey";

const SETTING_KEYS = ["mail_dkim_selector", "mail_dkim_public_key"];
const original = new Map();
const tenants = new Map();

function reader(overrides = {}) {
  const records = sendingDomainRecords(DOMAIN, {
    dkimSelector: SELECTOR,
    dkimPublicKey: PUBLIC_KEY,
  });
  const map = new Map(records.map((record) => [record.name, [record.value]]));
  for (const name of Object.keys(overrides)) map.set(name, overrides[name]);
  return {
    async txt(name) {
      if (!map.has(name)) {
        const error = new Error("no record");
        error.code = "ENOTFOUND";
        throw error;
      }
      return map.get(name);
    },
  };
}

function failingReader() {
  return {
    async txt(name) {
      if (name === DOMAIN) {
        const error = new Error("resolver timeout");
        error.code = "ETIMEOUT";
        throw error;
      }
      const error = new Error("no record");
      error.code = "ENOTFOUND";
      throw error;
    },
  };
}

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `mail-domain-${stamp}-${label}`,
      business_name: `Domain ${label} ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.set(label, data.id);
  return data.id;
}

async function readRow(tenantId) {
  const { data, error } = await service
    .from("mail_sending_domains")
    .select("*")
    .eq("tenant_id", tenantId)
    .single();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  await db.unsafe(
    readFileSync("supabase/migrations/20261211001000_mail_sending_domains.sql", "utf8"),
  );
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  for (const [key, value] of Object.entries({
    mail_dkim_selector: SELECTOR,
    mail_dkim_public_key: PUBLIC_KEY,
  })) {
    const { error } = await service
      .from("system_settings")
      .upsert({ key, value }, { onConflict: "key" });
    assert.equal(error, null, String(error));
  }

  await createTenant("main");
  await createTenant("second");
});

afterAll(async () => {
  for (const tenantId of tenants.values()) {
    await service.from("mail_sending_domains").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) {
      await service.from("system_settings").upsert({ key, value: original.get(key) }, { onConflict: "key" });
    } else {
      await service.from("system_settings").delete().eq("key", key);
    }
  }
  await db.close();
});

test("a free mailbox is refused and writes no row", async () => {
  const tenantId = tenants.get("main");
  const result = await addSendingDomain(service, tenantId, { domain: "gmail.com" });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "free_mailbox");
  assert.match(result.message, /free mailbox/);

  const { data } = await service
    .from("mail_sending_domains")
    .select("id")
    .eq("tenant_id", tenantId);
  assert.equal(data.length, 0);
});

test("all three records verify the domain", async () => {
  const tenantId = tenants.get("main");
  const added = await addSendingDomain(service, tenantId, { domain: DOMAIN });
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(added.row.state, "not_checked");
  assert.equal(added.records.length, 3);

  const result = await checkSendingDomain(service, tenantId, { reader: reader(), now });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.state, "verified");
  assert.deepEqual(result.missing, []);

  const row = await readRow(tenantId);
  assert.equal(row.state, "verified");
  assert.equal(row.spf_ok, true);
  assert.equal(row.dkim_ok, true);
  assert.equal(row.dmarc_ok, true);
  assert.equal(row.last_error, null);
  assert.equal(new Date(row.verified_at).getTime(), now.getTime());

  const view = await readSendingDomainView(service, tenantId);
  assert.equal(view.canSend, true);
});

test("one missing record is not verified and names that record", async () => {
  const tenantId = tenants.get("main");
  const records = sendingDomainRecords(DOMAIN, {
    dkimSelector: SELECTOR,
    dkimPublicKey: PUBLIC_KEY,
  });
  const dkimName = records[1].name;

  const result = await checkSendingDomain(service, tenantId, {
    reader: reader({ [dkimName]: [] }),
    now,
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, "failed");
  assert.equal(result.dkim, false);
  assert.deepEqual(result.missing, ["dkim"]);

  const row = await readRow(tenantId);
  assert.equal(row.state, "failed");
  assert.equal(row.verified_at, null);
  assert.equal(row.last_error, "missing:dkim");
});

test("a DNS read that fails is stored as failed and never verified", async () => {
  const tenantId = tenants.get("main");
  const result = await checkSendingDomain(service, tenantId, {
    reader: failingReader(),
    now,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "dns");
  assert.match(result.message, /could not read/);

  const row = await readRow(tenantId);
  assert.equal(row.state, "failed");
  assert.equal(row.last_error, "ETIMEOUT");
  assert.equal(row.verified_at, null);
  assert.equal(row.spf_ok, false);
});

test("a saved domain resets a verified row", async () => {
  const tenantId = tenants.get("second");
  const added = await addSendingDomain(service, tenantId, { domain: DOMAIN });
  assert.equal(added.ok, true);

  const passed = await checkSendingDomain(service, tenantId, { reader: reader(), now });
  assert.equal(passed.state, "verified");

  const changed = await addSendingDomain(service, tenantId, {
    domain: `new-${DOMAIN}`,
  });
  assert.equal(changed.ok, true);
  assert.equal(changed.row.state, "not_checked");
  assert.equal(changed.row.verified_at, null);
  assert.equal(changed.row.spf_ok, false);
});
