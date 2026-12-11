import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-107. A reply goes only to the address stored from an inbound message that
 * passed the mail check. The reply address carries a single-use token. No
 * caller can name the recipient.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP reply verification gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
mock.module("server-only", () => ({}));

const { prepareReply } = await import("@/lib/mail/reply-service");
const { buildOutboundMessage } = await import("@/lib/mail/outbound");
const { replyAddressFor } = await import("@/lib/mail/reply");
const { findVerifiedSender, recordVerifiedSender } = await import("@/lib/db/mail-senders");
const { consumeReplyToken, mintReplyToken, releaseReplyToken } = await import("@/lib/db/mail-tokens");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const tenantSlug = `reply-verify-${stamp}`;
const fixedDate = new Date("2026-12-11T12:00:00.000Z");

let tenantId;
let replyEmail = `customer-${stamp}@example.com`;

const rowFor = (threadKey) => ({
  tenant_id: tenantId,
  state: "forwarded",
  subject: "Your booking",
  body_text: "Body",
  thread_key: threadKey,
});

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261211000300_mail_messages.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000600_reply_verification.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000700_quarantine_data.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const tenant = await service
    .from("tenants")
    .insert({
      slug: tenantSlug,
      business_name: `Reply Verify ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;
});

afterAll(async () => {
  if (tenantId) {
    await service.from("mail_reply_tokens").delete().eq("tenant_id", tenantId);
    await service.from("mail_thread_senders").delete().eq("tenant_id", tenantId);
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("a verified sender gets one reply, and the token is spent on first use", async () => {
  const threadKey = `thread-${stamp}-happy`;
  const recorded = await recordVerifiedSender(service, {
    tenantId,
    threadKey,
    address: replyEmail,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });
  assert.equal(recorded.ok, true);
  assert.equal(recorded.data.changed, false);

  const prepared = await prepareReply(service, {
    row: rowFor(threadKey),
    from: { address: "shop@example.com", name: "Ana's Shop" },
    text: "Hello. We received your message.",
    date: fixedDate,
  });

  assert.equal(prepared.ok, true, JSON.stringify(prepared));
  const built = buildOutboundMessage({
    ...prepared.draft,
    replyTo: replyAddressFor(prepared.token) ?? undefined,
  });
  assert.equal(built.ok, true);
  assert.match(built.message.raw, new RegExp(`^To: ${replyEmail}\\r$`, "m"));
  assert.match(
    built.message.raw,
    new RegExp(`^Reply-To: reply\\+${prepared.token}@mail\\.example\\.test\\r$`, "m"),
  );

  const first = await consumeReplyToken(service, prepared.token);
  assert.equal(first.ok, true);
  assert.equal(first.data.tenantId, tenantId);
  assert.equal(first.data.threadKey, threadKey);

  const second = await consumeReplyToken(service, prepared.token);
  assert.equal(second.ok, true);
  assert.deepEqual(second.data, { refused: "token_used", tenantId });
});

test("a thread with no verified sender is refused and mints no token", async () => {
  const threadKey = `thread-${stamp}-none`;
  const prepared = await prepareReply(service, {
    row: rowFor(threadKey),
    from: { address: "shop@example.com" },
    text: "Hello.",
    date: fixedDate,
  });

  assert.equal(prepared.ok, false);
  assert.equal(prepared.reason, "no_verified_sender");
  assert.match(prepared.message, /could not confirm the address/);

  const tokens = await service
    .from("mail_reply_tokens")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("thread_key", threadKey);
  assert.equal(tokens.error, null, String(tokens.error));
  assert.equal(tokens.count, 0);

  const events = await service
    .from("health_events")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("code", "CRM_MAIL_REPLY_REFUSED");
  assert.equal(events.error, null, String(events.error));
  assert.ok(events.data.length >= 1);
});

test("a new address on an existing thread never replaces the verified one", async () => {
  const threadKey = `thread-${stamp}-change`;
  const oldAddress = `old-${stamp}@example.com`;
  const newAddress = `new-${stamp}@example.com`;

  assert.equal(
    (
      await recordVerifiedSender(service, {
        tenantId,
        threadKey,
        address: oldAddress,
        mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
      })
    ).ok,
    true,
  );

  const changed = await recordVerifiedSender(service, {
    tenantId,
    threadKey,
    address: newAddress,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });
  assert.equal(changed.ok, true);
  assert.equal(changed.data.changed, true);
  assert.equal(changed.data.sender.address, oldAddress);

  const stored = await findVerifiedSender(service, tenantId, threadKey);
  assert.equal(stored.ok, true);
  assert.equal(stored.data.address, oldAddress);

  const prepared = await prepareReply(service, {
    row: rowFor(threadKey),
    from: { address: "shop@example.com" },
    text: "Hello.",
    date: fixedDate,
  });
  assert.equal(prepared.ok, true);
  const built = buildOutboundMessage({
    ...prepared.draft,
    replyTo: replyAddressFor(prepared.token) ?? undefined,
  });
  assert.equal(built.ok, true);
  assert.match(built.message.raw, new RegExp(`^To: ${oldAddress}\\r$`, "m"));
});

test("a reply with no reply domain is refused before a build", async () => {
  const threadKey = `thread-${stamp}-config`;
  await recordVerifiedSender(service, {
    tenantId,
    threadKey,
    address: replyEmail,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });

  delete process.env.MAIL_REPLY_DOMAIN;
  const prepared = await prepareReply(service, {
    row: rowFor(threadKey),
    from: { address: "shop@example.com" },
    text: "Hello.",
    date: fixedDate,
  });
  process.env.MAIL_REPLY_DOMAIN = "mail.example.test";

  assert.equal(prepared.ok, false);
  assert.equal(prepared.reason, "config");
});

test("a token dies after 30 days, and a fresh one still works", async () => {
  const threadKey = `thread-${stamp}-expiry`;
  const minted = await mintReplyToken(service, tenantId, threadKey);
  assert.equal(minted.ok, true);

  const afterWindow = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
  const expired = await consumeReplyToken(service, minted.data, afterWindow);
  assert.equal(expired.ok, true);
  assert.deepEqual(expired.data, { refused: "token_expired", tenantId });

  // The expired attempt took nothing: the same token, read today, still works.
  const fresh = await consumeReplyToken(service, minted.data);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.data.tenantId, tenantId);
  assert.equal(fresh.data.threadKey, threadKey);
});

test("a token for a real thread and tenant resolves once, and only once", async () => {
  const threadKey = `thread-${stamp}-mint`;
  const minted = await mintReplyToken(service, tenantId, threadKey);
  assert.equal(minted.ok, true);

  const use = await consumeReplyToken(service, minted.data);
  assert.equal(use.ok, true);
  assert.equal(use.data.tenantId, tenantId);
  assert.equal(use.data.threadKey, threadKey);

  // A failed store gives the token back, so the provider retry can finish.
  const released = await releaseReplyToken(service, minted.data);
  assert.equal(released.ok, true);
  const again = await consumeReplyToken(service, minted.data);
  assert.equal(again.ok, true);
  assert.equal(again.data.tenantId, tenantId);
});
