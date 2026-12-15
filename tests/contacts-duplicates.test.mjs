import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The same-person rule: one phone or one email, compared after spaces, capitals
 * and the country prefix are taken out. A match stops a second hand-added
 * person and names the existing one. A booking attaches to the match. Add
 * anyway still writes the second row. The contact page names the pair.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP duplicate person gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date().toISOString();

let tenantA;
let tenantB;
let anaA;
let anaB;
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

const { createLead, findSamePersonPeers, phoneKey, emailKey } = await import("@/lib/db/contacts");
const { createPersonAction } = await import("@/app/(client)/contacts/actions");

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Same person QA ${label} ${stamp}`,
      slug: `same-person-qa-${label}-${stamp}`,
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

async function person(tenantId, name, { phone = null, email = null } = {}) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
      email,
      source: "manual",
      lifecycle: "won",
      won_at: now,
      last_activity_at: now,
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function countPeople(tenantId) {
  const rows = await service
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  return rows.count ?? 0;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  anaA = await person(tenantA, "Ana Cruz", { phone: "+63 917 123 4567", email: "ana.cruz@example.test" });
  anaB = await person(tenantB, "Ana Cruz", { phone: "+63 917 123 4567" });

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

test("a new person with a phone that already exists is refused and names the existing person", async () => {
  const before = await countPeople(tenantA);
  const result = await createPersonAction({
    name: "Ana Cruz",
    phone: "+63 917 123 4567",
    email: "",
    company: "",
  });
  assert.equal(result.error, null);
  assert.equal(result.created, false);
  assert.equal(result.duplicate?.id, anaA);
  assert.equal(result.duplicate?.name, "Ana Cruz");
  assert.equal(result.duplicate?.matchedOn, "phone");
  assert.equal(await countPeople(tenantA), before, "no second row was written");
});

test("the same phone written differently is still caught", async () => {
  assert.equal(phoneKey("0917 123 4567"), phoneKey("+63 917 123 4567"));
  const result = await createPersonAction({
    name: "Ana again",
    phone: "0917 123 4567",
    email: "",
    company: "",
  });
  assert.equal(result.created, false);
  assert.equal(result.duplicate?.id, anaA);
});

test("the same email in different capitals is caught", async () => {
  assert.equal(emailKey(" Ana.Cruz@Example.TEST "), "ana.cruz@example.test");
  const result = await createPersonAction({
    name: "Ana by mail",
    phone: "",
    email: "ANA.CRUZ@EXAMPLE.TEST",
    company: "",
  });
  assert.equal(result.created, false);
  assert.equal(result.duplicate?.id, anaA);
  assert.equal(result.duplicate?.matchedOn, "email");
});

test("a matching phone in another business does not block", async () => {
  const onlyInB = "+63 999 555 0000";
  await person(tenantB, "Person only in B", { phone: onlyInB });

  const result = await createPersonAction({
    name: "Person only in A",
    phone: onlyInB,
    email: "",
    company: "",
  });
  assert.equal(result.error, null);
  assert.equal(result.created, true, "the other business's phone is no match here");

  // The other direction: business B's own Ana holds the phone used in A, and a
  // save in A never sees B's row.
  const second = await createLead(service, tenantA, {
    name: "Person only in A again",
    phone: onlyInB,
    source: "manual",
  });
  assert.equal(second.ok, true);
  assert.equal(second.data.created, false, "business A's own row matches now");
  assert.notEqual(second.data.duplicate?.id ?? null, anaB);
});

test("a booking from the booking page attaches to the person who matches and writes no second row", async () => {
  const before = await countPeople(tenantA);
  // Phone only: the data the booking page takes, written in the local form.
  // The database writer compares the phone as written, so the shared rule is
  // what finds her.
  const lead = await createLead(service, tenantA, {
    name: "Ana Cruz booking",
    phone: "0917 123 4567",
    source: "booking",
  });
  assert.equal(lead.ok, true);
  if (!lead.ok) return;
  assert.equal(lead.data.created, false, "the booking attached to the existing person");
  assert.equal(lead.data.duplicate.id, anaA);
  assert.equal(await countPeople(tenantA), before, "no second person row");
});

test("Add anyway creates the second row", async () => {
  const before = await countPeople(tenantA);
  const result = await createPersonAction({
    name: "Ana Cruz",
    phone: "0917 123 4567",
    email: "",
    company: "",
    allowDuplicate: true,
  });
  assert.equal(result.error, null);
  assert.equal(result.created, true);
  assert.equal(await countPeople(tenantA), before + 1);

  const second = await service
    .from("contacts")
    .select("id, name, phone, source")
    .eq("tenant_id", tenantA)
    .neq("id", anaA)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  assert.equal(second.data.name, "Ana Cruz");
  assert.equal(second.data.source, "manual", "the source stays the one Add person writes");
});

test("the contact page names the other person with the same phone", async () => {
  const peers = await findSamePersonPeers(service, tenantA, {
    id: anaA,
    phone: "+63 917 123 4567",
    email: "ana.cruz@example.test",
  });
  assert.equal(peers.ok, true);
  if (!peers.ok) return;
  assert.equal(peers.data.length, 1, "the pair is found once, not the person herself");
  assert.equal(peers.data[0].name, "Ana Cruz");
  assert.equal(peers.data[0].matchedOn, "phone");

  const blocks = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
  assert.match(blocks, /Another person on your list has this phone number: /);
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(page, /findSamePersonPeers/);
  assert.match(page, /peers=\{peers\?\.ok \? peers\.data : \[\]\}/, "the page passes the pair to the blocks");
});
