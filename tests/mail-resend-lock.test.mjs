import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The admin Resend button takes one lock per failed message. Two presses send
 * once and the second reads its sentence. A send that never reached the mail
 * service releases the lock so a real retry can go out.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail resend lock gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

let credentialAvailable = true;
const credentialsModule = await import("@/lib/db/credentials");
mock.module("@/lib/db/credentials", () => ({
  ...credentialsModule,
  getTenantCredential: async () =>
    credentialAvailable ? { id: "qa-resend", label: "QA", value: "re_qa_key" } : null,
}));

let emailMode = "ok";
let emailCalls = 0;
const resendModule = await import("@/lib/providers/resend");
mock.module("@/lib/providers/resend", () => ({
  ...resendModule,
  sendEmail: async () => {
    emailCalls += 1;
    if (emailMode === "fail") throw new Error("The mail service could not be reached.");
    if (emailMode === "slow") {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return { providerMessageId: `qa-resend-${emailCalls}` };
  },
}));

const auditCalls = [];
const auditModule = await import("@/lib/db/audit");
mock.module("@/lib/db/audit", () => ({
  ...auditModule,
  recordAuditOrThrow: async (entry) => {
    auditCalls.push(entry);
  },
}));

const adminContextModule = await import("@/lib/auth/admin-context");
mock.module("@/lib/auth/admin-context", () => ({
  ...adminContextModule,
  requireAdminContext: async () => ({
    session: {
      userId: "00000000-0000-0000-0000-000000000001",
      email: "resend-lock-qa@example.com",
      profile: { role: "praxis_admin" },
    },
    supabase: service,
  }),
}));

const { resendFailedMessage } = await import("@/app/(admin)/admin/clients/actions");

let tenantId;
let contactId;
let messageOne;
let messageTwo;
let messageThree;
let messageFour;

async function failedMessage(label) {
  const { data, error } = await service
    .from("messages")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      channel: "email",
      direction: "outbound",
      body: `Please resend this message ${label}.`,
      subject: "A failed message",
      status: "failed",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

beforeAll(async () => {
  for (const file of [
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001400_claim_outbox_retry.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const tenant = await service
    .from("tenants")
    .insert({
      slug: `mail-resend-lock-${stamp}`,
      business_name: `Resend Lock QA ${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-7)}`,
      contact_email: `owner-${stamp}@example.test`,
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const contact = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: "Resend Customer",
      email: `customer-${stamp}@example.com`,
      phone: `+1555${String(stamp).slice(-7)}`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(contact.error, null, String(contact.error));
  contactId = contact.data.id;

  messageOne = await failedMessage("one");
  messageTwo = await failedMessage("two");
  messageThree = await failedMessage("three");
  messageFour = await failedMessage("four");
});

afterAll(async () => {
  if (tenantId) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("messages").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("two resend presses send once and the second says it already went", async () => {
  emailMode = "ok";
  const callsBefore = emailCalls;

  const first = await resendFailedMessage(tenantId, messageOne);
  assert.equal(first.error, null, String(first.error));
  assert.equal(emailCalls, callsBefore + 1);

  const second = await resendFailedMessage(tenantId, messageOne);
  assert.equal(second.error, "This message has already gone.");
  assert.equal(emailCalls, callsBefore + 1, "the second press sends nothing");

  const outbox = await service
    .from("mail_outbox")
    .select("state, provider_message_id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `resent:${messageOne}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "sent");
  assert.equal(outbox.data.provider_message_id, `qa-resend-${callsBefore + 1}`);

  const copies = await service
    .from("messages")
    .select("id, status")
    .eq("tenant_id", tenantId)
    .eq("resent_from", messageOne);
  assert.equal(copies.error, null, String(copies.error));
  assert.equal(copies.data.length, 1, "one sent copy is written");
  assert.equal(copies.data[0].status, "sent");
  assert.ok(auditCalls.some((entry) => entry.action === "admin.message_resent" && entry.targetId === messageOne));
});

test("a retry after the send never reached the mail service still sends", async () => {
  emailMode = "fail";
  const callsBefore = emailCalls;

  const first = await resendFailedMessage(tenantId, messageTwo);
  assert.ok(first.error, "the failed try reports an error");
  assert.equal(emailCalls, callsBefore + 1);

  const failedOutbox = await service
    .from("mail_outbox")
    .select("state")
    .eq("tenant_id", tenantId)
    .eq("message_key", `resent:${messageTwo}`)
    .single();
  assert.equal(failedOutbox.error, null, String(failedOutbox.error));
  assert.equal(failedOutbox.data.state, "failed", "a send that never went releases the lock");

  emailMode = "ok";
  const retried = await resendFailedMessage(tenantId, messageTwo);
  assert.equal(retried.error, null, String(retried.error));
  assert.equal(emailCalls, callsBefore + 2, "the real retry sends");

  const sentOutbox = await service
    .from("mail_outbox")
    .select("state, provider_message_id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `resent:${messageTwo}`)
    .single();
  assert.equal(sentOutbox.error, null, String(sentOutbox.error));
  assert.equal(sentOutbox.data.state, "sent");
  assert.equal(sentOutbox.data.provider_message_id, `qa-resend-${callsBefore + 2}`);
});

test("two resend presses at the same moment send once and one reads already gone", async () => {
  emailMode = "slow";
  const callsBefore = emailCalls;

  const [first, second] = await Promise.all([
    resendFailedMessage(tenantId, messageThree),
    resendFailedMessage(tenantId, messageThree),
  ]);
  const errors = [first.error, second.error];
  assert.equal(errors.filter((value) => value === null).length, 1, "one press wins");
  assert.equal(
    errors.filter((value) => value === "This message has already gone.").length,
    1,
    "the other press reads its sentence",
  );
  assert.equal(emailCalls, callsBefore + 1, "the provider is called once");

  const copies = await service
    .from("messages")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("resent_from", messageThree);
  assert.equal(copies.error, null, String(copies.error));
  assert.equal(copies.data.length, 1);
});

test("a press with no credential leaves no lock and a later press sends", async () => {
  credentialAvailable = false;
  emailMode = "ok";
  const callsBefore = emailCalls;

  const first = await resendFailedMessage(tenantId, messageFour);
  assert.match(first.error ?? "", /credential/i);
  const locked = await service
    .from("mail_outbox")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `resent:${messageFour}`);
  assert.equal(locked.error, null, String(locked.error));
  assert.equal(locked.data.length, 0, "a message that never reached the service leaves no lock");

  credentialAvailable = true;
  const retried = await resendFailedMessage(tenantId, messageFour);
  assert.equal(retried.error, null, String(retried.error));
  assert.equal(emailCalls, callsBefore + 1);
});
