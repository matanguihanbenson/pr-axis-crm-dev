import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The held-mail screen. Only this business's held rows appear, reasons are
 * plain sentences, Try again sends once and a second press does nothing,
 * Delete is atomic and cannot be undone, and a staff admin cannot open
 * a tenant's held body from here.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP held-mail gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.test>";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const { createTestProvider } = await import("@/lib/mail/providers/test");
let providerMode = "ok";
let providerSeq = 0;
let entryResolver = null;
let holdResolver = null;
function waitForProviderEntry() {
  return new Promise((resolve) => {
    entryResolver = resolve;
  });
}
function releaseProvider() {
  const resolve = holdResolver;
  holdResolver = null;
  resolve?.();
}
const provider = createTestProvider(async () => {
  entryResolver?.();
  entryResolver = null;
  if (providerMode === "hold") {
    await new Promise((resolve) => {
      holdResolver = resolve;
    });
  }
  if (providerMode === "fail") return { ok: false, reason: "down", status: 503 };
  return { ok: true, providerMessageId: `held-send-${++providerSeq}` };
});
mock.module("@/lib/mail/providers", () => ({
  resolveMailProvider: async () => ({ ok: true, provider }),
}));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anon = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let sessionForAction = null;
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => sessionForAction,
}));
const adminModule = await import("@/lib/supabase/admin");
mock.module("@/lib/supabase/admin", () => ({
  ...adminModule,
  getAdminSupabase: () => service,
}));

const { listHeldMailPage } = await import("@/lib/db/held-mail");
const { closeHeldMailAction, openHeldMailAction, retryHeldMailAction } = await import(
  "@/app/(client)/held-mail/actions"
);
const { HELD_COPY, heldReasonText, heldSummary, heldRetryFailureText } = await import(
  "@/lib/mail/held"
);

const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const baseTime = Date.parse("2026-12-12T12:00:00.000Z");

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
const originalSettings = new Map();

let tenantA;
let tenantB;
let tenantPages;
let userId;
let adminId;
let waitNew;
let replyRow;
let waitOld;
let forwardRow;
let quarantineRow;
let retryRow;
let failRow;
let raceRow;
let closeRow;
let otherRow;

function signIn(tenantId, role = "client_admin", id = userId) {
  sessionForAction = {
    ok: true,
    data: {
      userId: id,
      email: "held-owner@example.test",
      profile: { role, full_name: "Held Owner" },
      tenant: { id: tenantId, business_name: "Held Mail QA", timezone: "UTC" },
      role,
      businesses: [],
    },
  };
}

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function makeTenant(label, notifyEmail) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `held-${label}-${stamp}`,
      business_name: `Held Mail ${label} ${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      a2p_status: "not_required",
      timezone: "UTC",
      notify_email: notifyEmail,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function insertMail(tenantId, input = {}) {
  const id = crypto.randomUUID();
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: tenantId,
      tenant_code: `held-${stamp}`,
      address: `held-${stamp}@mail.example.test`,
      sender: "customer@example.com",
      subject: "A held message",
      body_text: "Plain body.",
      thread_key: `thread-${stamp}-${id}`,
      provider_message_id: `held-${stamp}-${id}`,
      mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
      state: "held",
      held_reason: "mail_inbound_tenant_day",
      received_at: new Date(baseTime).toISOString(),
      ...input,
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000500_mail_limits.sql",
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001100_quarantine_unverified.sql",
    "20261211001200_inbound_day_limits.sql",
    "20261211001300_mail_forward_failed.sql",
    "20261211001400_claim_outbox_retry.sql",
    "20261215002000_held_mail_screen.sql",
    "20261215006000_held_mail_sending.sql",
    "20261215024000_held_messages.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const existing = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of existing.data ?? []) originalSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries({
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  })) {
    await setSetting(key, value);
  }

  const owner = await service.auth.admin.createUser({
    email: `held-owner-${stamp}@example.com`,
    password: `Held-${stamp}`,
    email_confirm: true,
  });
  assert.equal(owner.error, null, String(owner.error));
  userId = owner.data.user.id;

  const admin = await service.auth.admin.createUser({
    email: `held-admin-${stamp}@example.com`,
    password: `HeldAdmin-${stamp}`,
    email_confirm: true,
  });
  assert.equal(admin.error, null, String(admin.error));
  adminId = admin.data.user.id;
  const promoted = await service
    .from("profiles")
    .update({ role: "praxis_admin" })
    .eq("id", adminId);
  assert.equal(promoted.error, null, String(promoted.error));

  tenantA = await makeTenant("a", `held-owner-${stamp}@example.test`);
  tenantB = await makeTenant("b", `held-other-${stamp}@example.test`);
  tenantPages = await makeTenant("pages", `held-pages-${stamp}@example.test`);

  waitNew = await insertMail(tenantA, {
    subject: "Newest held",
    address: `held-a-${stamp}@mail.example.test`,
    body_text: `Hello <script>window.__ran = true</script>\nhttps://example.test/evil`,
    held_reason: "mail_inbound_tenant_day",
    received_at: new Date(baseTime).toISOString(),
  });
  replyRow = await insertMail(tenantA, {
    subject: "A reply held",
    address: `reply+${"a".repeat(32)}@mail.example.test`,
    held_reason: "config",
    received_at: new Date(baseTime - 60_000).toISOString(),
  });
  waitOld = await insertMail(tenantA, {
    subject: "Older held",
    held_reason: "mail_inbound_sender_day",
    received_at: new Date(baseTime - 2 * 60 * 60_000).toISOString(),
  });
  forwardRow = await insertMail(tenantA, {
    subject: "Already forwarded",
    state: "forwarded",
    held_reason: null,
    received_at: new Date(baseTime - 3 * 60 * 60_000).toISOString(),
  });
  quarantineRow = await insertMail(tenantA, {
    subject: "Quarantined one",
    state: "quarantined",
    held_reason: null,
    received_at: new Date(baseTime - 3 * 60 * 60_000).toISOString(),
  });
  retryRow = await insertMail(tenantA, {
    subject: "Retry me",
    held_reason: "mail_inbound_global_day",
    received_at: new Date(baseTime - 4 * 60 * 60_000).toISOString(),
  });
  failRow = await insertMail(tenantA, {
    subject: "Fails once",
    received_at: new Date(baseTime - 5 * 60 * 60_000).toISOString(),
  });
  raceRow = await insertMail(tenantA, {
    subject: "Race me",
    received_at: new Date(baseTime - 7 * 60 * 60_000).toISOString(),
  });
  closeRow = await insertMail(tenantA, {
    subject: "Close me",
    body_text: "Close body.",
    received_at: new Date(baseTime - 6 * 60 * 60_000).toISOString(),
  });
  otherRow = await insertMail(tenantB, {
    subject: "Other business secret",
    body_text: "Other secret body.",
    address: `held-b-${stamp}@mail.example.test`,
    received_at: new Date(baseTime + 10_000).toISOString(),
  });

  const bulk = Array.from({ length: 60 }, (_, index) => ({
    tenant_id: tenantPages,
    tenant_code: `held-pages-${stamp}`,
    address: `held-pages-${stamp}@mail.example.test`,
    sender: "bulk@example.com",
    subject: `Bulk held ${index}`,
    body_text: "Bulk body.",
    thread_key: `thread-pages-${stamp}-${index}`,
    provider_message_id: `held-pages-${stamp}-${index}`,
    mail_check: {},
    state: "held",
    held_reason: "mail_inbound_tenant_day",
    received_at: new Date(baseTime - index * 1000).toISOString(),
  }));
  const inserted = await service.from("mail_messages").insert(bulk);
  assert.equal(inserted.error, null, String(inserted.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB, tenantPages].filter(Boolean)) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const [key, value] of originalSettings) {
    if (value === null) await service.from("system_settings").delete().eq("key", key);
    else await setSetting(key, value);
  }
  if (userId) await service.auth.admin.deleteUser(userId);
  if (adminId) await service.auth.admin.deleteUser(adminId);
  await db.close();
});

test("the waiting list shows only this business's held rows, newest first, with plain reasons", async () => {
  const page = await listHeldMailPage(service, {
    tenantId: tenantA,
    view: "waiting",
    page: 1,
  });
  assert.equal(page.ok, true, JSON.stringify(page));
  const items = page.data.items;
  const ids = items.map((item) => item.id);
  assert.ok(ids.includes(waitNew.id));
  assert.ok(ids.includes(replyRow.id));
  assert.ok(ids.includes(waitOld.id));
  assert.equal(ids.includes(otherRow.id), false, "another business's held mail never appears");
  assert.equal(ids.includes(forwardRow.id), false, "a forwarded row is not held mail");
  assert.equal(ids.includes(quarantineRow.id), false, "a quarantined row is not held mail");
  for (let i = 1; i < items.length; i += 1) {
    assert.ok(
      Date.parse(items[i - 1].heldAt) >= Date.parse(items[i].heldAt),
      "newest held first",
    );
  }
  const first = items.find((item) => item.id === waitNew.id);
  assert.equal(first.reasonText, heldReasonText("mail_inbound_tenant_day"));
  assert.ok(first.reasonText.endsWith("."));
  assert.equal(first.reasonText.includes("mail_inbound"), false, "the reason is not a key");
  assert.equal(first.reasonText.includes("_"), false, "the reason is not a code");
  assert.equal(first.recipient, `held-a-${stamp}@mail.example.test`, "who it was for");
  assert.equal(first.kindLabel, "Incoming email", "the kind of mail");
  assert.equal(first.subject, "Newest held");
  assert.equal(
    items.find((item) => item.id === replyRow.id).kindLabel,
    "Reply",
    "a reply address reads as a reply",
  );
  assert.equal(page.data.waitingCount, items.length);
  assert.equal(
    Date.parse(page.data.oldestHeldAt),
    Math.min(...items.map((item) => Date.parse(item.heldAt))),
    "the oldest waiting row is the earliest held date",
  );
  assert.equal(
    heldSummary(3, "2026-12-12T12:00:00.000Z", "UTC"),
    "3 messages are held for review. The oldest was held on 12 Dec.",
  );
  assert.equal(heldSummary(1, "2026-12-12T12:00:00.000Z", "UTC"),
    "1 message is held for review. The oldest was held on 12 Dec.");
  assert.equal(heldSummary(0, null, "UTC"), "No messages are held for review.");

  for (const reason of [
    "mail_inbound_tenant_day",
    "mail_inbound_sender_day",
    "mail_inbound_global_day",
    "config",
    "store",
    "something-new",
  ]) {
    const sentence = heldReasonText(reason);
    assert.ok(sentence.endsWith("."), `plain sentence: ${sentence}`);
    assert.equal(sentence.includes("_"), false, "no key leaks into the sentence");
    assert.equal(sentence.includes(reason), false, "the code is never the sentence");
  }

  const theirs = await listHeldMailPage(service, {
    tenantId: tenantB,
    view: "waiting",
    page: 1,
  });
  assert.equal(theirs.ok, true);
  assert.deepEqual(theirs.data.items.map((item) => item.id), [otherRow.id]);
  assert.equal(theirs.data.waitingCount, 1);
});

test("the list is 25 per page and the next page has no overlap", async () => {
  const first = await listHeldMailPage(service, {
    tenantId: tenantPages,
    view: "waiting",
    page: 1,
  });
  assert.equal(first.ok, true);
  assert.equal(first.data.items.length, 25);
  assert.equal(first.data.pages, 3);
  assert.equal(first.data.total, 60);

  const second = await listHeldMailPage(service, {
    tenantId: tenantPages,
    view: "waiting",
    page: 2,
  });
  assert.equal(second.ok, true);
  assert.equal(second.data.items.length, 25);
  assert.equal(
    second.data.items.some((item) => first.data.items.some((earlier) => earlier.id === item.id)),
    false,
    "the second page does not repeat a row",
  );

  const third = await listHeldMailPage(service, {
    tenantId: tenantPages,
    view: "waiting",
    page: 3,
  });
  assert.equal(third.ok, true);
  assert.equal(third.data.items.length, 10);
  assert.equal(third.data.items[0].subject, "Bulk held 50", "newest first across pages");
});

test("Try again sends once and a second press does nothing", async () => {
  signIn(tenantA);
  providerMode = "ok";
  const callsBefore = provider.calls.length;

  const sent = await retryHeldMailAction(retryRow.id);
  assert.equal(sent.ok, true, JSON.stringify(sent));
  assert.equal(sent.status, "sent");
  assert.equal(provider.calls.length, callsBefore + 1, "the provider is called once");
  assert.equal(provider.calls.at(-1).envelope.to[0], `held-owner-${stamp}@example.test`);
  assert.match(provider.calls.at(-1).subjectText, /^Fwd: Retry me$/);

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, closed_by, resolution")
    .eq("id", retryRow.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "forwarded");
  assert.equal(stored.data.resolution, "sent");
  assert.ok(stored.data.closed_at);
  assert.equal(stored.data.closed_by, userId);
  const closedAt = stored.data.closed_at;

  const waiting = await listHeldMailPage(service, { tenantId: tenantA, view: "waiting", page: 1 });
  assert.equal(waiting.ok, true);
  assert.equal(waiting.data.items.some((item) => item.id === retryRow.id), false, "left Waiting at once");
  const closed = await listHeldMailPage(service, { tenantId: tenantA, view: "closed", page: 1 });
  assert.equal(closed.ok, true);
  const dealt = closed.data.items.find((item) => item.id === retryRow.id);
  assert.ok(dealt, "the sent row appears in Handled");
  assert.equal(dealt.status, "released");

  const second = await retryHeldMailAction(retryRow.id);
  assert.equal(second.ok, false);
  assert.equal(second.status, "already_gone");
  assert.equal(second.message, HELD_COPY.alreadyGone);
  assert.equal(provider.calls.length, callsBefore + 1, "a second press sends nothing");

  const again = await service
    .from("mail_messages")
    .select("closed_at, resolution")
    .eq("id", retryRow.id)
    .single();
  assert.equal(again.error, null, String(again.error));
  assert.equal(again.data.closed_at, closedAt, "the dealt-with time did not change");
  assert.equal(again.data.resolution, "sent");
});

test("a failed Try again says why plainly and keeps the row waiting", async () => {
  signIn(tenantA);
  providerMode = "fail";
  const callsBefore = provider.calls.length;

  const failed = await retryHeldMailAction(failRow.id);
  assert.equal(failed.ok, false);
  assert.equal(failed.status, "failed");
  assert.equal(failed.message, heldRetryFailureText("provider"));
  assert.match(failed.message, /mail service/i);
  assert.equal(failed.message.includes("_"), false);
  assert.equal(provider.calls.length, callsBefore + 1);

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, resolution, held_reason, claimed_at, claimed_by")
    .eq("id", failRow.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "held");
  assert.equal(stored.data.closed_at, null);
  assert.equal(stored.data.resolution, null);
  assert.equal(stored.data.held_reason, "provider", "the failed row keeps the reason");
  assert.equal(stored.data.claimed_at, null);
  assert.equal(stored.data.claimed_by, null);
  const waiting = await listHeldMailPage(service, { tenantId: tenantA, view: "waiting", page: 1 });
  assert.equal(waiting.ok, true);
  assert.ok(waiting.data.items.some((item) => item.id === failRow.id), "still waiting after a failed retry");

  providerMode = "ok";
  const retried = await retryHeldMailAction(failRow.id);
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(provider.calls.length, callsBefore + 2, "a later try can send it once");
});

test("a close during a send refuses, and a second retry refuses, while the message leaves once", async () => {
  signIn(tenantA);
  providerMode = "hold";
  const callsBefore = provider.calls.length;
  const entered = waitForProviderEntry();
  const sending = retryHeldMailAction(raceRow.id);
  await entered;

  const claimed = await service
    .from("mail_messages")
    .select("state, claimed_at, claimed_by, closed_at, resolution")
    .eq("id", raceRow.id)
    .single();
  assert.equal(claimed.error, null, String(claimed.error));
  assert.equal(claimed.data.state, "sending");
  assert.equal(claimed.data.claimed_by, userId);
  assert.ok(claimed.data.claimed_at);
  assert.equal(claimed.data.closed_at, null);
  assert.equal(claimed.data.resolution, null);

  const closed = await closeHeldMailAction(raceRow.id);
  assert.equal(closed.ok, false);
  assert.equal(closed.status, "sending");
  assert.equal(closed.message, HELD_COPY.deleteWhileSending);
  assert.match(closed.message, /cannot be deleted/i);

  const second = await retryHeldMailAction(raceRow.id);
  assert.equal(second.ok, false);
  assert.equal(second.status, "sending");
  assert.equal(second.message, HELD_COPY.alreadySending);
  assert.equal(provider.calls.length, callsBefore + 1, "only the first retry reaches the provider");

  const page = await listHeldMailPage(service, { tenantId: tenantA, view: "waiting", page: 1 });
  assert.equal(page.ok, true);
  const sendingItem = page.data.items.find((item) => item.id === raceRow.id);
  assert.ok(sendingItem, "the sending row stays visible while it is going out");
  assert.equal(sendingItem.status, "sending");

  releaseProvider();
  const sent = await sending;
  assert.equal(sent.ok, true, JSON.stringify(sent));
  assert.equal(sent.status, "sent");
  assert.equal(provider.calls.length, callsBefore + 1, "the message leaves exactly once");

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, closed_by, resolution")
    .eq("id", raceRow.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "forwarded");
  assert.equal(stored.data.resolution, "sent");
  assert.equal(stored.data.closed_by, userId);
  providerMode = "ok";
});

test("a stuck sending row older than five minutes can be claimed again", async () => {
  signIn(tenantA);
  providerMode = "ok";
  const stale = await insertMail(tenantA, {
    subject: "Stuck sending",
    state: "sending",
    claimed_at: new Date(Date.now() - 6 * 60_000).toISOString(),
    claimed_by: userId,
    received_at: new Date(baseTime - 8 * 60 * 60_000).toISOString(),
  });

  const sent = await retryHeldMailAction(stale.id);
  assert.equal(sent.ok, true, JSON.stringify(sent));
  assert.equal(sent.status, "sent");

  const stored = await service
    .from("mail_messages")
    .select("state, resolution, closed_by")
    .eq("id", stale.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "forwarded");
  assert.equal(stored.data.resolution, "sent");
  assert.equal(stored.data.closed_by, userId);
});

test("Delete is atomic, leaves Waiting at once, and cannot be undone", async () => {
  signIn(tenantA);
  const callsBefore = provider.calls.length;

  const closed = await closeHeldMailAction(closeRow.id);
  assert.equal(closed.ok, true, JSON.stringify(closed));
  assert.equal(closed.status, "deleted");

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, closed_by, resolution")
    .eq("id", closeRow.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "held");
  assert.equal(stored.data.resolution, "deleted");
  assert.ok(stored.data.closed_at);
  assert.equal(stored.data.closed_by, userId);
  const closedAt = stored.data.closed_at;

  const waiting = await listHeldMailPage(service, { tenantId: tenantA, view: "waiting", page: 1 });
  assert.equal(waiting.ok, true);
  assert.equal(waiting.data.items.some((item) => item.id === closeRow.id), false, "left Waiting at once");
  const closedPage = await listHeldMailPage(service, { tenantId: tenantA, view: "closed", page: 1 });
  assert.equal(closedPage.ok, true);
  const dealt = closedPage.data.items.find((item) => item.id === closeRow.id);
  assert.ok(dealt, "the deleted row appears in Handled");
  assert.equal(dealt.status, "deleted");

  const second = await closeHeldMailAction(closeRow.id);
  assert.equal(second.ok, false);
  assert.equal(second.status, "already_deleted");
  assert.equal(second.message, HELD_COPY.alreadyDeleted);

  const undo = await retryHeldMailAction(closeRow.id);
  assert.equal(undo.ok, false);
  assert.equal(undo.status, "already_deleted");
  assert.equal(undo.message, HELD_COPY.alreadyDeleted);
  assert.equal(provider.calls.length, callsBefore, "a deleted message is never sent");

  const again = await service
    .from("mail_messages")
    .select("closed_at, resolution")
    .eq("id", closeRow.id)
    .single();
  assert.equal(again.error, null, String(again.error));
  assert.equal(again.data.closed_at, closedAt, "a second press changes nothing");
  assert.equal(again.data.resolution, "deleted");
});

test("another business cannot read, send, close, or open this mail", async () => {
  signIn(tenantA);
  providerMode = "ok";
  const callsBefore = provider.calls.length;

  const opened = await openHeldMailAction(otherRow.id);
  assert.equal(opened.ok, false);
  assert.equal("mail" in opened, false);
  assert.doesNotMatch(JSON.stringify(opened), /Other secret body/);

  const retried = await retryHeldMailAction(otherRow.id);
  assert.equal(retried.ok, false);
  assert.equal(provider.calls.length, callsBefore, "another business's row never sends");

  const closed = await closeHeldMailAction(otherRow.id);
  assert.equal(closed.ok, false);

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, resolution, body_text")
    .eq("id", otherRow.id)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "held");
  assert.equal(stored.data.closed_at, null);
  assert.equal(stored.data.resolution, null);
  assert.equal(stored.data.body_text, "Other secret body.");
});

test("a staff admin cannot open a tenant's held mail body from here", async () => {
  const signed = await anon.auth.signInWithPassword({
    email: `held-admin-${stamp}@example.com`,
    password: `HeldAdmin-${stamp}`,
  });
  assert.equal(signed.error, null, String(signed.error));

  const direct = await anon
    .from("mail_messages")
    .select("id, body_text")
    .eq("id", waitNew.id)
    .maybeSingle();
  assert.equal(direct.error, null, String(direct.error));
  assert.equal(direct.data, null, "RLS returns no tenant mail row to a staff admin");

  sessionForAction = {
    ok: true,
    data: {
      userId: adminId,
      email: `held-admin-${stamp}@example.com`,
      profile: { role: "praxis_admin", full_name: "Staff Admin" },
      tenant: { id: tenantA, business_name: "Held Mail QA", timezone: "UTC" },
      role: "praxis_admin",
      businesses: [],
    },
  };
  const opened = await openHeldMailAction(waitNew.id);
  assert.equal(opened.ok, false);
  assert.equal("mail" in opened, false);
  assert.doesNotMatch(JSON.stringify(opened), /window\.__ran/);
  assert.doesNotMatch(JSON.stringify(opened), /Hello/);
  assert.match(opened.message, /permission/i);
});

test("opening a held body has the same burst limit as retry and close", async () => {
  signIn(tenantA);
  let limited = null;
  for (let index = 0; index < 25; index += 1) {
    const opened = await openHeldMailAction(waitNew.id);
    if (!opened.ok) {
      limited = opened.message;
      break;
    }
  }
  assert.ok(limited, "the open action refuses after its burst limit");
  assert.match(limited, /Too many requests/);
});
