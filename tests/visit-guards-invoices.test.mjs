import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Code review 6 items 2 and 5, plus the Invoices menu entry.
 * save_visits refuses a foreign or inactive service, refuses a repeated start
 * inside one batch and writes nothing, and still saves a clean batch of four.
 * The staff-name trigger ignores every name the caller sends.
 * The menu has one Invoices entry owned by the quotes feature.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP visit guards gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

let tenantA;
let tenantB;
let ownerA;
let ana;
let memberB;
let contactA;
let contactB;
let activeServiceA;
let inactiveServiceA;
let serviceB;

let session = null;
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
const { saveVisitAction } = await import("@/app/(client)/calendar/actions");
const { buildNav, routeIsDisabled } = await import("@/lib/modules");
const { DEFAULT_WORK_WORD } = await import("@/lib/visit-words");

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Visit guards QA ${label} ${stamp}`,
      slug: `visit-guards-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "4" : "5"}`,
      timezone: "UTC",
      currency_code: "USD",
      booking_slot_minutes: 30,
      a2p_status: "not_required",
      business_hours: {},
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeUser(tenantId, label, fullName) {
  const email = `visit-guards-${label}-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password: `VisitGuards-${stamp}`,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_user" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId, role: "client_user", full_name: fullName })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));
  return created.data.user.id;
}

async function makeContact(tenantId, name) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "lead",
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

async function makeService(tenantId, name, isActive = true) {
  const row = await service
    .from("services")
    .insert({ tenant_id: tenantId, name, price_cents: 5000, length_minutes: 60, is_active: isActive })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function appointmentsOf(contactId) {
  const { data, error } = await service
    .from("appointments")
    .select("id, starts_at, ends_at, service_id, staff_user_id, staff_name, status")
    .eq("contact_id", contactId)
    .is("deleted_at", null);
  assert.equal(error, null, String(error));
  return data;
}

function saveRpc(contactId, serviceId, starts, ends, staffUserId = null) {
  return service.rpc("save_visits", {
    p_tenant_id: tenantA,
    p_contact_id: contactId,
    p_service_id: serviceId,
    p_title: "Batch visit",
    p_starts_at: starts,
    p_ends_at: ends,
    p_staff_user_id: staffUserId,
    p_meeting_method: null,
  });
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  ownerA = await makeUser(tenantA, "owner", "Owner Guard");
  ana = await makeUser(tenantA, "ana", "Ana Cruz");
  memberB = await makeUser(tenantB, "other", "Other Business Person");
  contactA = await makeContact(tenantA, "Guard Customer");
  contactB = await makeContact(tenantB, "Other Customer");
  activeServiceA = await makeService(tenantA, "Active Service", true);
  inactiveServiceA = await makeService(tenantA, "Switched Off Service", false);
  serviceB = await makeService(tenantB, "Other Business Service", true);

  session = {
    ok: true,
    data: {
      tenant: {
        id: tenantA,
        timezone: "UTC",
        booking_slot_minutes: 30,
        currency_code: "USD",
        work_word: DEFAULT_WORK_WORD,
      },
      role: "client_admin",
      userId: ownerA,
    },
  };
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("appointments").delete().eq("tenant_id", tenantId);
    await service.from("services").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
  }
  for (const userId of [ownerA, ana, memberB].filter(Boolean)) {
    await service.auth.admin.deleteUser(userId);
  }
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("another business's service id is refused and nothing is written", async () => {
  const direct = await saveRpc(
    contactA,
    serviceB,
    ["2027-04-01T09:00:00Z"],
    ["2027-04-01T10:00:00Z"],
  );
  assert.notEqual(direct.error, null, "the RPC refuses a service from another business");
  assert.match(String(direct.error?.message), /CRM_SERVICE_NOT_OFFERED/);
  assert.equal((await appointmentsOf(contactA)).length, 0);

  const action = await saveVisitAction({
    contactId: contactA,
    serviceId: serviceB,
    startsAt: "2027-04-02T09:00",
    staffUserId: null,
  });
  assert.equal(action.error, "That service is no longer offered. Choose another one.");
  assert.equal((await appointmentsOf(contactA)).length, 0);
});

test("a service that is switched off is refused and nothing is written", async () => {
  const direct = await saveRpc(
    contactA,
    inactiveServiceA,
    ["2027-04-03T09:00:00Z"],
    ["2027-04-03T10:00:00Z"],
  );
  assert.notEqual(direct.error, null, "the RPC refuses a switched-off service");
  assert.match(String(direct.error?.message), /CRM_SERVICE_NOT_OFFERED/);
  assert.equal((await appointmentsOf(contactA)).length, 0);

  const action = await saveVisitAction({
    contactId: contactA,
    serviceId: inactiveServiceA,
    startsAt: "2027-04-04T09:00",
    staffUserId: null,
  });
  assert.equal(action.error, "That service is no longer offered. Choose another one.");
  assert.equal((await appointmentsOf(contactA)).length, 0);
});

test("two rows for one person at one time are refused and nothing is written", async () => {
  const direct = await saveRpc(
    contactA,
    activeServiceA,
    ["2027-04-05T09:00:00Z", "2027-04-05T09:00:00Z"],
    ["2027-04-05T10:00:00Z", "2027-04-05T11:00:00Z"],
  );
  assert.notEqual(direct.error, null, "the batch with a repeated start is refused");
  assert.match(String(direct.error?.message), /CRM_VISIT_SLOT_TAKEN/);
  assert.equal((await appointmentsOf(contactA)).length, 0, "no row from the bad batch is saved");
});

test("a clean batch of four saves all four in one transaction", async () => {
  const starts = [
    "2027-04-06T09:00:00Z",
    "2027-04-13T09:00:00Z",
    "2027-04-20T09:00:00Z",
    "2027-04-27T09:00:00Z",
  ];
  const ends = starts.map((value) => new Date(new Date(value).getTime() + 60 * 60_000).toISOString());
  const saved = await saveRpc(contactA, activeServiceA, starts, ends, ana);
  assert.equal(saved.error, null, String(saved.error));
  assert.equal(Array.isArray(saved.data), true);
  assert.equal(saved.data.length, 4);
  const rows = await appointmentsOf(contactA);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((row) => new Date(row.starts_at).toISOString()).sort(),
    starts.map((value) => new Date(value).toISOString()).sort(),
  );
  for (const row of rows) {
    assert.equal(row.service_id, activeServiceA);
    assert.equal(row.staff_user_id, ana);
    assert.equal(row.staff_name, "Ana Cruz");
    assert.equal(row.status, "booked");
  }
});

test("a supplied staff name is ignored when a staff id is given", async () => {
  const inserted = await service
    .from("appointments")
    .insert({
      tenant_id: tenantA,
      contact_id: contactA,
      title: "Staffed visit",
      starts_at: "2027-05-01T09:00:00Z",
      ends_at: "2027-05-01T10:00:00Z",
      status: "booked",
      is_test: false,
      staff_user_id: ana,
      staff_name: "Forged Name From Another Business",
    })
    .select("id, staff_user_id, staff_name")
    .single();
  assert.equal(inserted.error, null, String(inserted.error));
  assert.equal(inserted.data.staff_user_id, ana);
  assert.equal(inserted.data.staff_name, "Ana Cruz", "the trigger takes the name from the staff row");

  const updated = await service
    .from("appointments")
    .update({ staff_name: "Another Forged Name" })
    .eq("id", inserted.data.id)
    .select("id, staff_user_id, staff_name")
    .single();
  assert.equal(updated.error, null, String(updated.error));
  assert.equal(updated.data.staff_name, "Ana Cruz", "an unchanged staff id keeps the real name");
});

test("a supplied staff name is ignored when there is no staff id", async () => {
  const inserted = await service
    .from("appointments")
    .insert({
      tenant_id: tenantA,
      contact_id: contactA,
      title: "No staff visit",
      starts_at: "2027-05-02T09:00:00Z",
      ends_at: "2027-05-02T10:00:00Z",
      status: "booked",
      is_test: false,
      staff_user_id: null,
      staff_name: "Forged Name With No Person",
    })
    .select("id, staff_user_id, staff_name")
    .single();
  assert.equal(inserted.error, null, String(inserted.error));
  assert.equal(inserted.data.staff_user_id, null);
  assert.equal(inserted.data.staff_name, null, "a name with no staff id is cleared");

  const updated = await service
    .from("appointments")
    .update({ staff_name: "Forged On A Nameless Visit" })
    .eq("id", inserted.data.id)
    .select("staff_user_id, staff_name")
    .single();
  assert.equal(updated.error, null, String(updated.error));
  assert.equal(updated.data.staff_name, null, "a later supplied name on a nameless visit is cleared too");
});

test("a staff id from another business is refused and nothing is written", async () => {
  const before = (await appointmentsOf(contactA)).length;
  const inserted = await service
    .from("appointments")
    .insert({
      tenant_id: tenantA,
      contact_id: contactA,
      title: "Foreign staff visit",
      starts_at: "2027-05-03T09:00:00Z",
      ends_at: "2027-05-03T10:00:00Z",
      status: "booked",
      is_test: false,
      staff_user_id: memberB,
      staff_name: "Ana Cruz",
    })
    .select("id")
    .maybeSingle();
  assert.notEqual(inserted.error, null, "the foreign staff id is refused");
  assert.equal((await appointmentsOf(contactA)).length, before, "the refused insert writes nothing");

  const existing = await service
    .from("appointments")
    .insert({
      tenant_id: tenantA,
      contact_id: contactA,
      title: "Plain visit",
      starts_at: "2027-05-04T09:00:00Z",
      ends_at: "2027-05-04T10:00:00Z",
      status: "booked",
      is_test: false,
      staff_user_id: null,
    })
    .select("id")
    .single();
  assert.equal(existing.error, null, String(existing.error));
  const updated = await service
    .from("appointments")
    .update({ staff_user_id: memberB, staff_name: "Ana Cruz" })
    .eq("id", existing.data.id)
    .select("id, staff_user_id, staff_name")
    .single();
  assert.notEqual(updated.error, null, "the foreign staff id update is refused");
  const { data: after } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", existing.data.id)
    .single();
  assert.equal(after.staff_user_id, null);
  assert.equal(after.staff_name, null);

  const batch = await saveRpc(
    contactA,
    activeServiceA,
    ["2027-05-05T09:00:00Z", "2027-05-06T09:00:00Z"],
    ["2027-05-05T10:00:00Z", "2027-05-06T10:00:00Z"],
    memberB,
  );
  assert.notEqual(batch.error, null, "the batch with a foreign staff id is refused");
  const afterBatch = await appointmentsOf(contactA);
  assert.equal(afterBatch.some((row) => row.staff_user_id === memberB), false);
  assert.equal(afterBatch.length, before + 1, "nothing from the refused batch is written");
});

test("the menu shows Invoices once beside Quotes and hides it without the quotes feature", async () => {
  assert.equal(existsSync("app/(client)/invoices/page.tsx"), true, "the /invoices route exists");
  const core = ["core_crm"];
  const on = buildNav(core, [
    "core_crm:dashboard",
    "core_crm:contacts",
    "core_crm:pipeline",
    "core_crm:quotes",
  ]);
  const invoices = on.filter((route) => route.label === "Invoices");
  assert.equal(invoices.length, 1, "Invoices appears once");
  assert.equal(invoices[0].href, "/invoices");
  assert.equal(invoices[0].icon, "invoices");
  assert.equal(invoices[0].featureId, "quotes", "Invoices is owned by the quotes feature");
  assert.equal(
    on.findIndex((route) => route.href === "/invoices"),
    on.findIndex((route) => route.href === "/quotes") + 1,
    "Invoices sits beside Quotes",
  );
  assert.equal(routeIsDisabled("/invoices", core, ["core_crm:dashboard", "core_crm:quotes"]), false);

  const offKeys = ["core_crm:dashboard", "core_crm:contacts", "core_crm:pipeline"];
  const off = buildNav(core, offKeys);
  assert.equal(off.some((route) => route.href === "/invoices"), false, "Invoices is hidden without quotes");
  assert.equal(off.some((route) => route.label === "Invoices"), false);
  assert.equal(routeIsDisabled("/invoices", core, offKeys), true);
});
