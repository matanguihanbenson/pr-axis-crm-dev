import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Who serves a visit (T-173). A visit keeps the person it was given, a visit
 * with nobody shows no line, another business's person is refused by the
 * database, a removed person's name stays on the old visit, a customer booking
 * names nobody, and the calendar form saves the person with the rest of the
 * visit in one press.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP visit staff gate: Supabase environment is not set.");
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
let bea;
let memberB;
let anaContact;
let otherContact;
let wheelService;
let staffedVisit;
let plainVisit;

const { getContactVisits, servedByWords } = await import("@/lib/db/contact-visits");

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

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Visit staff QA ${label} ${stamp}`,
      slug: `visit-staff-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "6" : "7"}`,
      timezone: "UTC",
      currency_code: "USD",
      booking_slot_minutes: 30,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeUser(tenantId, label, role, fullName) {
  const email = `visit-staff-${label}-${stamp}@example.com`;
  const password = `Visit-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId, role, full_name: fullName })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));
  const signed = createClient(url, anonKey, { auth: { persistSession: false } });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  return { client: signed, id: created.data.user.id, email };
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

async function makeVisit(tenantId, contactId, startsAt, staffUserId = null) {
  const start = new Date(startsAt);
  const row = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title: "Wheel true",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
      status: "completed",
      is_test: false,
      staff_user_id: staffUserId,
    })
    .select("id, staff_user_id, staff_name")
    .single();
  return row;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  ownerA = await makeUser(tenantA, "owner", "client_admin", "Owner Visit");
  ana = await makeUser(tenantA, "ana", "client_user", "Ana Cruz");
  bea = await makeUser(tenantA, "bea", "client_user", "Bea Santos");
  memberB = await makeUser(tenantB, "other", "client_user", "Other Person");
  anaContact = await makeContact(tenantA, "Ana Customer");
  otherContact = await makeContact(tenantA, "Other Customer");

  const svc = await service
    .from("services")
    .insert({ tenant_id: tenantA, name: "Wheel true", price_cents: 6000, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(svc.error, null, String(svc.error));
  wheelService = svc.data.id;

  const staffed = await makeVisit(tenantA, anaContact, "2026-12-01T09:00:00Z", ana.id);
  assert.equal(staffed.error, null, String(staffed.error));
  staffedVisit = staffed.data.id;
  const plain = await makeVisit(tenantA, anaContact, "2026-12-02T09:00:00Z");
  assert.equal(plain.error, null, String(plain.error));
  plainVisit = plain.data.id;

  session = {
    ok: true,
    data: {
      tenant: { id: tenantA, timezone: "UTC", booking_slot_minutes: 30, currency_code: "USD" },
      role: "client_admin",
      userId: ownerA.id,
    },
  };
});

afterAll(async () => {
  for (const person of [ownerA, ana, bea, memberB]) {
    if (person) await person.client.auth.signOut();
  }
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("appointments").delete().eq("tenant_id", tenantId);
    await service.from("services").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
  }
  for (const person of [ownerA, ana, bea, memberB]) {
    if (person) await service.auth.admin.deleteUser(person.id);
  }
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("a visit keeps the staff it was given and the tab shows Handled by Ana Cruz", async () => {
  const { data, error } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", staffedVisit)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.staff_user_id, ana.id);
  assert.equal(data.staff_name, "Ana Cruz");

  const page = await getContactVisits(service, tenantA, anaContact, "UTC", "USD");
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;
  const visit = page.data.visits.find((row) => row.id === staffedVisit);
  assert.equal(visit.staffName, "Ana Cruz");
  assert.equal(servedByWords(visit.staffName), "Handled by Ana Cruz");

  const component = readFileSync("components/client/ContactVisits.tsx", "utf8");
  assert.match(component, /servedByWords\(visit\.staffName\)/);
});

test("a visit with no staff shows no such line", async () => {
  const { data, error } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", plainVisit)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.staff_user_id, null);
  assert.equal(data.staff_name, null);

  const page = await getContactVisits(service, tenantA, anaContact, "UTC", "USD");
  assert.equal(page.ok, true);
  if (!page.ok) return;
  const visit = page.data.visits.find((row) => row.id === plainVisit);
  assert.equal(visit.staffName, null);

  const component = readFileSync("components/client/ContactVisits.tsx", "utf8");
  assert.match(component, /visit\.staffName \?/);
  assert.doesNotMatch(component, /Nobody yet/);
});

test("another business's staff id is refused by the database", async () => {
  const inserted = await makeVisit(tenantA, otherContact, "2026-12-03T09:00:00Z", memberB.id);
  assert.notEqual(inserted.error, null, "the insert is refused");
  assert.match(String(inserted.error.message), /CRM_STAFF_NOT_AVAILABLE|appointments_staff_member_fkey/);

  const updated = await service
    .from("appointments")
    .update({ staff_user_id: memberB.id })
    .eq("id", plainVisit)
    .select("id")
    .maybeSingle();
  assert.notEqual(updated.error, null, "the update is refused");
  const { data: after } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", plainVisit)
    .single();
  assert.equal(after.staff_user_id, null, "the refused update wrote nothing");
  assert.equal(after.staff_name, null);
});

test("a booking written by a customer has no staff", async () => {
  const booked = await service.rpc("create_capacity_booking", {
    p_tenant_id: tenantA,
    p_contact_id: otherContact,
    p_title: "Booking: Other Customer",
    p_starts_at: "2026-12-04T09:00:00Z",
    p_ends_at: "2026-12-04T09:30:00Z",
    p_booking_date: null,
    p_is_test: false,
    p_visitor_token: null,
    p_meeting_method: null,
    p_notes: null,
  });
  assert.equal(booked.error, null, String(booked.error));
  const { data, error } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", booked.data)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.staff_user_id, null);
  assert.equal(data.staff_name, null);
});

test("the calendar form saves the person with the rest of the visit in one press", async () => {
  const saved = await saveVisitAction({
    contactId: anaContact,
    serviceId: wheelService,
    startsAt: "2026-12-20T10:00",
    staffUserId: bea.id,
  });
  assert.equal(saved.error, null, String(saved.error));
  assert.ok(saved.appointmentId);

  const { data, error } = await service
    .from("appointments")
    .select("contact_id, service_id, starts_at, ends_at, staff_user_id, staff_name, title")
    .eq("id", saved.appointmentId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.contact_id, anaContact);
  assert.equal(data.service_id, wheelService);
  assert.equal(data.starts_at, "2026-12-20T10:00:00+00:00");
  assert.equal(data.ends_at, "2026-12-20T11:00:00+00:00");
  assert.equal(data.staff_user_id, bea.id);
  assert.equal(data.staff_name, "Bea Santos");
  assert.equal(data.title, "Wheel true");

  const cleared = await saveVisitAction({
    id: saved.appointmentId,
    contactId: anaContact,
    serviceId: wheelService,
    startsAt: "2026-12-20T10:00",
    staffUserId: null,
  });
  assert.equal(cleared.error, null, String(cleared.error));
  const { data: after } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", saved.appointmentId)
    .single();
  assert.equal(after.staff_user_id, null);
  assert.equal(after.staff_name, null);

  const dialog = readFileSync("components/client/VisitDialog.tsx", "utf8");
  assert.match(dialog, /label="Handled by"/);
  assert.match(dialog, /Nobody yet/);
  assert.match(dialog, /saveVisitAction/);
});

test("a removed person's name stays on their old visits", async () => {
  const removed = await (await import("@/lib/db/team")).removePerson(ownerA.client, ana.id);
  assert.equal(removed.ok, true, JSON.stringify(removed));

  const { data: membership } = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenantA)
    .eq("user_id", ana.id);
  assert.deepEqual(membership, [], "the membership is gone");

  const { data, error } = await service
    .from("appointments")
    .select("staff_user_id, staff_name")
    .eq("id", staffedVisit)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.staff_user_id, null, "the key is cleared");
  assert.equal(data.staff_name, "Ana Cruz", "the name stays");

  const page = await getContactVisits(service, tenantA, anaContact, "UTC", "USD");
  assert.equal(page.ok, true);
  if (!page.ok) return;
  const visit = page.data.visits.find((row) => row.id === staffedVisit);
  assert.equal(visit.staffName, "Ana Cruz");
});
