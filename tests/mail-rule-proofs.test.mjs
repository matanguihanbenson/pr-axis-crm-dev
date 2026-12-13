import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-111 proofs for inbound rules 2, 9 and 10: the shared secret fails closed,
 * a guessed tenant code reaches no contact, and every refusal is a counted
 * health event with its cause.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail rule proofs: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_INBOUND_KEY = "mail-key-for-test";
mock.module("server-only", () => ({}));

const { POST } = await import("@/app/api/mail/inbound/route");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const slug = `mail-rule-${stamp}`;
const friend = `rule-friend-${stamp}@example.com`;

let tenantId;

function request(body, headers) {
  return new Request("http://localhost/api/mail/inbound", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function message(overrides = {}) {
  const id = `mail-rule-${stamp}-${crypto.randomUUID()}`;
  return {
    to: `${slug}@mail.example.test`,
    from: friend,
    subject: "Hello",
    text: "Plain body.",
    providerMessageId: id,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
    ...overrides,
    providerMessageId: id,
  };
}

async function rowFor(providerMessageId) {
  const { data, error } = await service
    .from("mail_messages")
    .select("*")
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000600_reply_verification.sql",
    "20261211000700_quarantine_data.sql",
    "20261211001200_inbound_day_limits.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data, error } = await service
    .from("tenants")
    .insert({
      slug,
      business_name: `Mail Rule ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenantId = data.id;

  const contact = await service.from("contacts").insert({
    tenant_id: tenantId,
    name: "Rule Friend",
    phone: `+1555${String(stamp).slice(-7)}`,
    email: friend,
    source: "manual",
  });
  assert.equal(contact.error, null, String(contact.error));
});

afterAll(async () => {
  if (tenantId) {
    for (const table of ["contacts", "mail_reply_tokens", "mail_messages", "health_events"]) {
      await service.from(table).delete().eq("tenant_id", tenantId);
    }
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("rule 2: a missing shared secret fails closed and writes no row", async () => {
  const body = message();
  const saved = process.env.MAIL_INBOUND_KEY;
  delete process.env.MAIL_INBOUND_KEY;
  let status;
  try {
    const response = await POST(request(body, { "x-mail-key": "anything" }));
    status = response.status;
  } finally {
    process.env.MAIL_INBOUND_KEY = saved;
  }

  assert.notEqual(status, 200, "an unset secret is not a door");
  assert.equal(await rowFor(body.providerMessageId), null, "nothing is stored");
});

test("rule 2: a call with no secret header is refused", async () => {
  const body = message();
  const response = await POST(request(body, {}));

  assert.equal(response.status, 401);
  const answered = await response.json();
  assert.equal(answered.code, "CRM_UNAUTHORIZED");
  assert.equal(await rowFor(body.providerMessageId), null);
});

test("rule 9: a guessed tenant code writes no contact and no row with a business", async () => {
  const body = message({ to: `guessed-${stamp}@mail.example.test`, from: `who-${stamp}@example.com` });
  const response = await POST(request(body, { "x-mail-key": "mail-key-for-test" }));
  const answered = await response.json();

  assert.equal(answered.state, "failed");
  const row = await rowFor(body.providerMessageId);
  assert.ok(row);
  assert.equal(row.tenant_id, null, "the row belongs to no business");

  const { data: contacts, error } = await service
    .from("contacts")
    .select("id")
    .eq("email", `who-${stamp}@example.com`);
  assert.equal(error, null, String(error));
  assert.equal(contacts.length, 0, "no contact is written for a guessed code");
});

test("rule 10: a wrong secret counts the refusal in the health log", async () => {
  const open = async () => {
    const { data, error } = await service
      .from("health_events")
      .select("id, occurrences, detail")
      .eq("code", "CRM_UNAUTHORIZED")
      .is("tenant_id", null)
      .is("resolved_at", null)
      .limit(1)
      .maybeSingle();
    assert.equal(error, null, String(error));
    return data;
  };

  const before = await open();
  const body = message();
  const response = await POST(request(body, { "x-mail-key": "not-the-key" }));
  assert.equal(response.status, 401);
  const after = await open();

  assert.ok(after, "the refusal is a health event, not a silent 401");
  assert.equal(after.detail?.route, "/api/mail/inbound", "the event names the route");
  assert.ok(
    (after.occurrences ?? 0) > (before?.occurrences ?? 0),
    "the refusal is counted",
  );
});
