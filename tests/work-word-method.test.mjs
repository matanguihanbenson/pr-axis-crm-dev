import { beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The business word for the work and the way it happens (T-181).
 * Proofs: the setting changes menu and list copy; a call clears the place; a
 * bad meeting link is refused with its sentence; a phone number prefills from
 * the person; a public booking still writes its in-person place; another
 * business's word never leaks; and the help check passes.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP work word and method gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();

let currentSession = null;
let currentClient = service;
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => currentSession,
}));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...supabaseModule,
  getServerSupabase: async () => currentClient,
}));

const { updateSettingsAction } = await import("@/app/(client)/settings/actions");
const { saveVisitAction } = await import("@/app/(client)/calendar/actions");
const { buildNav } = await import("@/lib/modules");
const { visitsCopy } = await import("@/lib/visits-words");
const { VisitsEmpty } = await import("@/components/client/visits/VisitsEmpty");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { MEETING_LINK_ERROR, contactPhoneNumber, workMethodPayload } = await import("@/lib/visit-method");

let tenantA;
let tenantB;
let ownerA;
let ownerB;
let clientA;
let clientB;

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Work word QA ${label} ${stamp}`,
      slug: `work-word-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "8" : "9"}`,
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

async function makeOwner(tenantId, label, fullName) {
  const email = `work-word-${label}-${stamp}@example.com`;
  const password = `WorkWord-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId, role: "client_admin", full_name: fullName })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: created.data.user.id, email, client };
}

async function tenantRow(tenantId) {
  const { data, error } = await service.from("tenants").select("*").eq("id", tenantId).single();
  assert.equal(error, null, String(error));
  return data;
}

async function signIn(tenantId, owner) {
  const row = await tenantRow(tenantId);
  currentSession = {
    ok: true,
    data: { tenant: row, role: "client_admin", userId: owner.id, email: owner.email },
  };
  return row;
}

async function saveSettings(tenantId, owner, workWord) {
  await signIn(tenantId, owner);
  currentClient = owner.client;
  const data = new FormData();
  data.set("businessName", `Work word QA ${tenantId.slice(0, 4)}`);
  data.set("contactName", "");
  data.set("contactEmail", "");
  data.set("contactPhone", "");
  data.set("notifyEmail", "");
  data.set("notifyPhone", "");
  data.set("bookingLink", "");
  data.set("reviewLink", "");
  data.set("brandColor", "#4f46e5");
  data.set("workWord", workWord);
  const result = await updateSettingsAction({ error: null, notice: null, fields: {} }, data);
  assert.equal(result.error, null, String(result.error));
  assert.equal(result.notice, "Your settings are saved.");
  return result;
}

async function makeContact(tenantId, name, phone) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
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

async function appointmentsOf(contactId) {
  const { data, error } = await service
    .from("appointments")
    .select("id, starts_at, ends_at, meeting_method, title")
    .eq("contact_id", contactId)
    .is("deleted_at", null);
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  ownerA = await makeOwner(tenantA, "owner-a", "Owner A");
  ownerB = await makeOwner(tenantB, "owner-b", "Owner B");
  clientA = ownerA.client;
  clientB = ownerB.client;
});

test("the menu and the Visits page read the business word and change with the setting", async () => {
  const before = await tenantRow(tenantA);
  assert.equal(before.work_word, "visit", "a new business starts with Visit");
  const beforeNav = buildNav(["appointment", "core_crm"], ["appointment:calendar"], before.work_word);
  assert.equal(beforeNav.find((route) => route.href === "/visits")?.label, "Visits");

  await saveSettings(tenantA, ownerA, "project");
  const after = await tenantRow(tenantA);
  assert.equal(after.work_word, "project");
  const nav = buildNav(["appointment", "core_crm", "booking_page"], ["appointment:calendar"], after.work_word);
  assert.equal(nav.find((route) => route.href === "/visits")?.label, "Projects");
  assert.equal(visitsCopy(after.work_word).title, "Projects");
  assert.match(visitsCopy(after.work_word).description, /Every project today and later/);

  const empty = renderToStaticMarkup(
    createElement(VisitsEmpty, {
      filtering: false,
      hasAny: false,
      view: "upcoming",
      clearHref: "/visits",
      workWord: after.work_word,
    }),
  );
  assert.match(empty, /No projects yet/);
  assert.doesNotMatch(empty, /No visits yet/);

  const page = readFileSync("app/(client)/visits/page.tsx", "utf8");
  assert.match(page, /workWords\(tenant\.work_word\)/);
  assert.match(page, /title=\{words\.many\}/);
});

test("a call hides and clears the place, and keeps its own field", async () => {
  const contact = await makeContact(tenantA, "Call Customer", "+15550001111");
  currentClient = service;
  await signIn(tenantA, ownerA);

  const video = await saveVisitAction({
    contactId: contact,
    serviceId: null,
    startsAt: "2027-01-10T10:00",
    staffUserId: null,
    how: "video_call",
    place: "Room 1",
    meetingLink: "https://meet.example.com/abc",
    phoneNumber: "+15559999999",
  });
  assert.equal(video.error, null, String(video.error));
  const rows = await appointmentsOf(contact);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].meeting_method, {
    id: "video_call",
    label: "Video call",
    details: "https://meet.example.com/abc",
  });

  const phone = await saveVisitAction({
    contactId: contact,
    serviceId: null,
    startsAt: "2027-01-11T10:00",
    staffUserId: null,
    how: "phone",
    place: "Room 2",
    meetingLink: "https://meet.example.com/ignored",
    phoneNumber: "+15550001111",
  });
  assert.equal(phone.error, null, String(phone.error));
  const afterPhone = await appointmentsOf(contact);
  const phoneRow = afterPhone.find((row) => row.id === phone.appointmentId);
  assert.deepEqual(phoneRow.meeting_method, {
    id: "phone",
    label: "Phone call",
    details: "+15550001111",
  });

  const inPerson = await saveVisitAction({
    contactId: contact,
    serviceId: null,
    startsAt: "2027-01-12T10:00",
    staffUserId: null,
    how: "in_person",
    place: "12 Main St",
    meetingLink: "https://meet.example.com/ignored",
    phoneNumber: "+15550001111",
  });
  assert.equal(inPerson.error, null, String(inPerson.error));
  const inPersonRow = (await appointmentsOf(contact)).find((row) => row.id === inPerson.appointmentId);
  assert.deepEqual(inPersonRow.meeting_method, { id: "in_person", label: "In person", details: "12 Main St" });

  const dialog = readFileSync("components/client/VisitDialog.tsx", "utf8");
  assert.match(dialog, /how === "in_person" \?/);
  assert.match(dialog, /if \(method !== "in_person"\) setPlace\(""\)/);
  assert.deepEqual(workMethodPayload({ how: "phone", place: "Room 3", phoneNumber: "+15550001111" }), {
    id: "phone",
    label: "Phone call",
    details: "+15550001111",
  });
});

test("a meeting link that is not a plain web address is refused with its sentence and writes nothing", async () => {
  const contact = await makeContact(tenantA, "Link Customer", "+15550002222");
  currentClient = service;
  await signIn(tenantA, ownerA);
  for (const bad of ["meet.example.com/x", "ftp://example.com/x", "https://", "not a link"]) {
    const result = await saveVisitAction({
      contactId: contact,
      serviceId: null,
      startsAt: "2027-02-10T10:00",
      staffUserId: null,
      how: "video_call",
      meetingLink: bad,
    });
    assert.equal(result.error, MEETING_LINK_ERROR);
    assert.equal(MEETING_LINK_ERROR, "Enter a full web address that starts with http:// or https://.");
  }
  assert.equal((await appointmentsOf(contact)).length, 0, "a refused link writes nothing");
});

test("a phone number prefills from the person when there is one", async () => {
  const contacts = [
    { id: "one", name: "Ana", phone: "+15550003333" },
    { id: "two", name: "Ben", phone: null },
    { id: "three", name: "Cy" },
  ];
  assert.equal(contactPhoneNumber(contacts, "one"), "+15550003333");
  assert.equal(contactPhoneNumber(contacts, "two"), "");
  assert.equal(contactPhoneNumber(contacts, "three"), "");
  assert.equal(contactPhoneNumber(contacts, "missing"), "");

  const dialog = readFileSync("components/client/VisitDialog.tsx", "utf8");
  assert.match(dialog, /contactPhoneNumber\(contacts, nextId\)/);
  assert.match(dialog, /contactPhoneNumber\(contacts, contactId\)/);
  assert.match(dialog, /label="Phone number"/);
});

test("a public booking still writes its in-person place and has no call link field", async () => {
  const contact = await makeContact(tenantB, "Public Customer", "+15550004444");
  const booked = await service.rpc("create_capacity_booking", {
    p_tenant_id: tenantB,
    p_contact_id: contact,
    p_title: "Public booking",
    p_starts_at: "2027-03-01T10:00:00Z",
    p_ends_at: "2027-03-01T10:30:00Z",
    p_booking_date: null,
    p_is_test: false,
    p_visitor_token: null,
    p_meeting_method: { id: "in_person", label: "In person", details: "12 Main St, Springfield" },
    p_notes: null,
  });
  assert.equal(booked.error, null, String(booked.error));
  const rows = await appointmentsOf(contact);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].meeting_method.id, "in_person");
  assert.equal(rows[0].meeting_method.details, "12 Main St, Springfield");

  const publicForm = readFileSync("components/booking/BookingForm.tsx", "utf8");
  assert.doesNotMatch(publicForm, /Meeting link|meetingLink|video_call/);
  const bookingWriter = readFileSync("lib/db/booking.ts", "utf8");
  assert.doesNotMatch(bookingWriter, /video_call|meetingLink/);
});

test("another business's word never leaks into this one", async () => {
  await saveSettings(tenantB, ownerB, "call");
  const a = await tenantRow(tenantA);
  const b = await tenantRow(tenantB);
  assert.equal(a.work_word, "project");
  assert.equal(b.work_word, "call");
  const navA = buildNav(["appointment"], ["appointment:calendar"], a.work_word);
  const navB = buildNav(["appointment"], ["appointment:calendar"], b.work_word);
  assert.equal(navA.find((route) => route.href === "/visits")?.label, "Projects");
  assert.equal(navB.find((route) => route.href === "/visits")?.label, "Calls");
  assert.equal(visitsCopy(b.work_word).title, "Calls");
  assert.doesNotMatch(visitsCopy(b.work_word).title, /Project/);

  // Saving B's setting never touches A, and A's next read keeps its own word.
  await saveSettings(tenantB, ownerB, "booking");
  assert.equal((await tenantRow(tenantA)).work_word, "project");
  assert.equal((await tenantRow(tenantB)).work_word, "booking");
});

test("the help article for the calendar and Visits names the word setting and check:help passes", async () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "your-calendar"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "reviews"', start));
  assert.match(article, /The word for the work is your business's own/);
  assert.match(article, /What do you call the work\?/);
  assert.match(article, /\*\*Visit\*\*, \*\*Session\*\*, \*\*Call\*\*, \*\*Project\*\* or \*\*Booking\*\*/);

  const check = Bun.spawnSync(["bun", "scripts/check-help.ts"], { stdout: "pipe", stderr: "pipe" });
  assert.equal(check.exitCode, 0, `${check.stdout?.toString()}\n${check.stderr?.toString()}`);
});
