import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The leads page reader: one business's leads, the booking group, the undated
 * lead that waits for nothing, the week counts, the oldest wait and the
 * Mark contacted write.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP leads content gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const NOW = new Date();
const stamp = Date.now();
const iso = (msAgo) => new Date(NOW.getTime() - msAgo).toISOString();
const DAY = 24 * 60 * 60 * 1000;

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);

let tenantA;
let tenantB;
let bookingLead;
let messageLead;
let handLead;
let undatedLead;
let otherLead;
let session;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => session,
}));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...supabaseModule,
  getServerSupabase: async () => service,
}));

const { getLeadsPage, cameWords, lastTouchWords, waitSentence } = await import(
  "@/lib/db/leads-content"
);
const { markLeadContactedAction } = await import("@/app/(client)/leads/actions");
const { withLastTouch } = await import("@/lib/db/lead-touches");

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Leads QA ${label} ${stamp}`,
      slug: `leads-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function lead(tenantId, name, source, createdAt, lastActivityAt, extra = {}) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source,
      lifecycle: "lead",
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      created_at: createdAt,
      last_activity_at: lastActivityAt,
      replied: false,
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");

  bookingLead = await lead(tenantA, "Booking Lead", "booking", iso(2 * 60 * 60_000), iso(3 * DAY), {
    notes: "I want a Tuesday morning slot",
  });
  messageLead = await lead(tenantA, "Message Lead", "text", iso(DAY), iso(DAY));
  handLead = await lead(tenantA, "Hand Lead", "manual", iso(2 * DAY), iso(2 * DAY), {
    replied: true,
    lifecycle: "later",
    later_until: "2026-12-20",
  });
  undatedLead = await lead(tenantA, "Undated Lead", "manual", iso(DAY), null);
  otherLead = await lead(tenantB, "Other Lead", "booking", iso(60 * 60_000), iso(60 * 60_000));

  const activity = await service.from("activity_log").insert([
    {
      tenant_id: tenantA,
      actor_name: "Owner",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Booking Lead",
      created_at: iso(3 * DAY),
    },
    {
      tenant_id: tenantA,
      actor_name: "Owner",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Undated Lead",
      created_at: iso(60_000),
    },
    {
      tenant_id: tenantB,
      actor_name: "Owner",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Other Lead",
      created_at: iso(60_000),
    },
  ]);
  assert.equal(activity.error, null, String(activity.error));

  const sent = await service.from("messages").insert({
    tenant_id: tenantA,
    contact_id: handLead,
    channel: "sms",
    direction: "outbound",
    body: "Thanks for your message.",
    status: "sent",
    sent_at: iso(2 * DAY),
  });
  assert.equal(sent.error, null, String(sent.error));

  session = {
    ok: true,
    data: {
      userId: crypto.randomUUID(),
      role: "client_admin",
      tenant: { id: tenantA },
      profile: { role: "client_admin", tenant_id: tenantA },
    },
  };
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("only this business's leads are read", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  assert.equal(page.ok, true);
  const names = page.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.equal(names.includes("Other Lead"), false);
  assert.ok(names.includes("Booking Lead"));
  assert.equal(page.data.tabs.all, 4);

  const other = await getLeadsPage(service, tenantB, "all", "UTC", NOW);
  assert.deepEqual(
    other.data.groups.flatMap((group) => group.rows.map((row) => row.name)),
    ["Other Lead"],
  );
});

test("a lead from the booking page lands in the booking group and not in the message group", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  const booking = page.data.groups.find((group) => group.key === "booking");
  const message = page.data.groups.find((group) => group.key === "message");
  assert.ok(booking);
  assert.ok(message);
  assert.equal(booking.rows.some((row) => row.name === "Booking Lead"), true);
  assert.equal(message.rows.some((row) => row.name === "Booking Lead"), false);
  assert.equal(message.rows.some((row) => row.name === "Message Lead"), true);
});

test("an undated lead appears in the list but not in the waiting count", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  const names = page.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.ok(names.includes("Undated Lead"), "the undated lead is listed");
  const waitingNames = page.data.groups
    .flatMap((group) => group.rows)
    .filter((row) => row.waiting)
    .map((row) => row.name);
  assert.equal(waitingNames.includes("Undated Lead"), false);
  assert.equal(page.data.band.waiting, 2);
  assert.equal(page.data.tabs.waiting, 2);

  const waiting = await getLeadsPage(service, tenantA, "waiting", "UTC", NOW);
  const waitingList = waiting.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.equal(waitingList.includes("Undated Lead"), false);
});

test("the source strip counts this business's leads, highest count first", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  assert.equal(page.ok, true, JSON.stringify(page));
  assert.deepEqual(page.data.sources, [
    { key: "hand", label: "Added by hand", count: 2 },
    { key: "booking", label: "From the booking page", count: 1 },
    { key: "message", label: "From a message", count: 1 },
  ]);

  const other = await getLeadsPage(service, tenantB, "all", "UTC", NOW);
  assert.equal(other.ok, true, JSON.stringify(other));
  assert.deepEqual(other.data.sources, [
    { key: "booking", label: "From the booking page", count: 1 },
  ]);
});

test("last touch reads the newest activity row, and a dash when there is none", async () => {
  const read = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  assert.equal(read.ok, true, JSON.stringify(read));
  const page = await withLastTouch(service, tenantA, read.data, "UTC", NOW);
  const rows = page.groups.flatMap((group) => group.rows);
  const byName = new Map(rows.map((row) => [row.name, row]));
  assert.equal(byName.get("Booking Lead")?.lastTouchWords, "3 days ago");
  assert.equal(byName.get("Undated Lead")?.lastTouchWords, "Today");
  assert.equal(byName.get("Message Lead")?.lastTouchWords, "-");

  assert.equal(lastTouchWords(iso(60_000), "UTC", NOW), "Today");
  assert.equal(lastTouchWords(iso(DAY), "UTC", NOW), "Yesterday");
  assert.equal(lastTouchWords(iso(3 * DAY), "UTC", NOW), "3 days ago");
});

test("the oldest wait in days matches the rows", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  assert.equal(page.data.band.oldestWaitDays, 3);
  assert.equal(waitSentence(page.data.band), "2 are waiting for a first reply, the oldest for 3 days.");
  assert.match(cameWords(iso(2 * 60 * 60_000), "UTC", NOW), /^Today, /);
  assert.match(cameWords(iso(DAY - 60_000), "UTC", NOW), /^Yesterday, /);
  assert.equal(cameWords(iso(2 * DAY), "UTC", NOW), "2 days ago");
});

test("Mark contacted removes the row from the waiting tab and leaves it in All", async () => {
  const result = await markLeadContactedAction(bookingLead);
  assert.equal(result.error, null, String(result.error));

  const waiting = await getLeadsPage(service, tenantA, "waiting", "UTC", NOW);
  const waitingNames = waiting.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.equal(waitingNames.includes("Booking Lead"), false);

  const all = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  const allNames = all.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.ok(allNames.includes("Booking Lead"));
  assert.equal(all.data.band.waiting, 1);
});

test("a lead id from another business reads nothing", async () => {
  const crossed = await markLeadContactedAction(otherLead);
  assert.notEqual(crossed.error, null, "the write refuses another business's lead");
  const row = await service.from("contacts").select("replied").eq("id", otherLead).single();
  assert.equal(row.data.replied, false, "the other business's row is unchanged");

  const other = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  const ids = other.data.groups.flatMap((group) => group.rows.map((row) => row.id));
  assert.equal(ids.includes(otherLead), false);
  assert.equal(
    other.data.groups
      .flatMap((group) => group.rows)
      .some((row) => row.name === "Other Lead"),
    false,
    "another business's lead stays out of the list",
  );
  const otherRead = await getLeadsPage(service, tenantB, "all", "UTC", NOW);
  const otherPage = await withLastTouch(service, tenantB, otherRead.data, "UTC", NOW);
  const otherRow = otherPage.groups
    .flatMap((group) => group.rows)
    .find((row) => row.id === otherLead);
  assert.equal(otherRow?.lastTouchWords, "Today");
});

test("lead source totals cover the whole directory and tied rows page without gaps", async () => {
  const inserted = await service.from("contacts").insert(
    Array.from({ length: 52 }, (_, index) => ({
      tenant_id: tenantB,
      name: `New lead ${index}`,
      phone: `+12025550${String(index).padStart(3, "0")}`,
      source: "manual",
      lifecycle: "lead",
      created_at: iso(2 * DAY),
    })),
  ).select("id");
  assert.equal(inserted.error, null);
  const expected = inserted.data.map(({ id }) => id).sort().reverse();
  const ids = [];
  for (const page of [1, 2]) {
    const result = await getLeadsPage(service, tenantB, "not_contacted", "UTC", NOW, page);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.data.tabs.not_contacted, 53);
    assert.equal(result.data.band.weekTotal, 53);
    const rows = result.data.groups.flatMap((group) => group.rows);
    assert.equal(rows.length, page === 1 ? 50 : 3);
    ids.push(...rows.map(({ id }) => id));
  }
  assert.ok(ids.includes(otherLead));
  assert.deepEqual(ids.filter((id) => id !== otherLead), expected);
});

test("search finds a lead by name and narrows the summary and total", async () => {
  const found = await getLeadsPage(service, tenantA, "all", "UTC", NOW, 1, {
    search: "Message Lead",
  });
  assert.equal(found.ok, true, JSON.stringify(found));
  const names = found.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.deepEqual(names, ["Message Lead"]);
  assert.equal(found.data.total, 1);
  assert.equal(found.data.band.weekTotal, 1);
  const row = found.data.groups[0].rows[0];
  assert.equal(row.sourceLabel, "From a message");
  assert.ok(row.addedWords.length > 0, "the row carries the date added in the business timezone");

  const none = await getLeadsPage(service, tenantA, "all", "UTC", NOW, 1, {
    search: "No-Lead-Matches-This",
  });
  assert.equal(none.ok, true, JSON.stringify(none));
  assert.equal(none.data.groups.length, 0);
  assert.equal(none.data.total, 0);
});

test("the source filter keeps one group and one summary source", async () => {
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW, 1, {
    source: "message",
  });
  assert.equal(page.ok, true, JSON.stringify(page));
  const names = page.data.groups.flatMap((group) => group.rows.map((row) => row.name));
  assert.ok(names.includes("Message Lead"));
  assert.equal(names.includes("Booking Lead"), false);
  assert.equal(page.data.groups.every((group) => group.key === "message"), true);
  assert.deepEqual(page.data.band.buckets, [{ key: "message", count: 1 }]);
  assert.equal(page.data.band.weekTotal, 1);
});

test("the summary counts converted leads in the last 7 days", async () => {
  await lead(tenantA, "Won Lead", "booking", iso(60 * 60_000), iso(60 * 60_000), {
    lifecycle: "won",
    won_at: iso(60 * 60_000),
  });
  const page = await getLeadsPage(service, tenantA, "all", "UTC", NOW);
  assert.equal(page.ok, true, JSON.stringify(page));
  assert.equal(page.data.band.converted, 1);
});
