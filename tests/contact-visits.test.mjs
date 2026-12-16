import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A person's visits: every appointment newest first, the money for the
 * completed ones, the next one in words, and a cancelled visit kept.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP visits gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date("2026-12-14T00:00:00.000Z");

let tenantA;
let tenantB;
let ana;
let tapService;
let bravo;

const { getContactVisits, contactTabs, visitsSentence, visitPriceWords, nextVisitSentence, VISITS_EMPTY } =
  await import("@/lib/db/contact-visits");

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Visits QA ${label} ${stamp}`,
      slug: `visits-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, name) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "won",
      won_at: now.toISOString(),
      last_activity_at: now.toISOString(),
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

async function visit(tenantId, contactId, title, startsAt, status, serviceId = null) {
  const start = new Date(startsAt);
  const row = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
      status,
      service_id: serviceId,
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  ana = await person(tenantA, "Ana Cruz");
  bravo = await person(tenantA, "Bravo Cruz");

  const svc = await service
    .from("services")
    .insert({ tenant_id: tenantA, name: "Wheel true", price_cents: 6000, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(svc.error, null, String(svc.error));
  tapService = svc.data.id;
  const cheap = await service
    .from("services")
    .insert({ tenant_id: tenantA, name: "Chain check", price_cents: 0, length_minutes: 30 })
    .select("id")
    .single();
  assert.equal(cheap.error, null, String(cheap.error));
  bravo = bravo;

  await visit(tenantA, ana, "Wheel true", "2026-12-01T09:00:00Z", "completed", tapService);
  await visit(tenantA, ana, "Wheel true", "2026-12-05T09:00:00Z", "completed", tapService);
  await visit(tenantA, ana, "Wheel true", "2026-12-09T09:00:00Z", "completed", tapService);
  await visit(tenantA, ana, "Chain check", "2026-12-10T09:00:00Z", "completed", cheap.data.id);
  await visit(tenantA, ana, "Older repair", "2026-11-20T09:00:00Z", "cancelled");
  await visit(tenantA, ana, "Kitchen tap repair", "2026-12-18T14:00:00Z", "booked");
  // A row of another business that names this person, so a read that forgets
  // the tenant would show it.
  await visit(tenantB, ana, "Other business visit", "2026-12-12T09:00:00Z", "completed");
  bravo = bravo;
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("every visit is listed newest first and the money counts the completed ones", async () => {
  const page = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  const order = page.data.visits.map((row) => row.startsAt);
  assert.deepEqual(order, [...order].sort((a, b) => (a < b ? 1 : -1)));
  assert.equal(page.data.count, 4);
  assert.equal(visitsSentence(page.data.count, page.data.totalCents, "USD"), "4 visits, $180 in all.");
  assert.equal(visitsSentence(3, 18000, "USD"), "3 visits, $180 in all.");
  assert.equal(visitsSentence(1, 6050, "USD"), "1 visit, $60.50 in all.");
  assert.equal(visitPriceWords(0, "USD"), "Free");
  assert.equal(visitPriceWords(6000, "USD"), "$60");
});

test("a person with no visit reads the exact empty sentence", async () => {
  const empty = await person(tenantA, "No Visits");
  const page = await getContactVisits(service, tenantA, empty, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  assert.equal(page.data.visits.length, 0);
  assert.equal(VISITS_EMPTY.none, "No visit is booked yet. Book one from the calendar, and it will show here.");
});

test("a future visit reads as the next visit in words", async () => {
  const page = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  assert.equal(
    nextVisitSentence(page.data.next),
    "Next visit 18 Dec, 2:00 PM, Kitchen tap repair.",
  );
});

test("a cancelled visit stays in the list with its own sentence", async () => {
  const page = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  const cancelled = page.data.visits.find((row) => row.status === "cancelled");
  assert.ok(cancelled, "the cancelled visit is kept");
  assert.equal(cancelled.cancelled, true);
  assert.equal(VISITS_EMPTY.cancelled, "This visit was cancelled.");
  assert.equal(page.data.count, 4, "a cancelled visit adds no visit to the count");
});

test("a visit with no service shows its title and no price, and a set-aside service keeps its name", async () => {
  const page = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  const noService = page.data.visits.find((row) => row.title === "Older repair");
  assert.equal(noService.serviceName, null);
  assert.equal(noService.priceCents, null);
  assert.equal(visitPriceWords(noService.priceCents, "USD"), null);

  await service.from("services").update({ is_active: false }).eq("id", tapService);
  const after = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(after.ok, true);
  if (!after.ok) return;
  const kept = after.data.visits.find((row) => row.serviceName === "Wheel true");
  assert.ok(kept, "the old visit keeps the service name");
});

test("only this business's visits are read", async () => {
  const page = await getContactVisits(service, tenantA, ana, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  assert.equal(
    page.data.visits.some((row) => row.title === "Other business visit"),
    false,
  );
});

test("contact visit money keeps the saved price after the service price changes", async () => {
  const priceService = await service
    .from("services")
    .insert({ tenant_id: tenantA, name: `Price stay ${stamp}`, price_cents: 5000, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(priceService.error, null, String(priceService.error));
  const pricePerson = await person(tenantA, "Price Stay Person");
  await visit(tenantA, pricePerson, "Price stay", "2026-12-03T09:00:00Z", "completed", priceService.data.id);
  await service.from("services").update({ price_cents: 8000 }).eq("id", priceService.data.id);
  await visit(tenantA, pricePerson, "Price stay", "2026-12-04T09:00:00Z", "completed", priceService.data.id);

  const page = await getContactVisits(service, tenantA, pricePerson, "UTC", "USD", now);
  assert.equal(page.ok, true);
  if (!page.ok) return;
  assert.equal(page.data.count, 2);
  assert.equal(page.data.totalCents, 13000);
  assert.deepEqual(page.data.visits.map((visit) => visit.priceCents).sort((a, b) => a - b), [5000, 8000]);
});

test("the Visits tab hides when the calendar module is off", async () => {
  assert.deepEqual(contactTabs(false).map((tab) => tab.key), ["overview"]);
  assert.deepEqual(contactTabs(true).map((tab) => tab.key), ["overview", "visits"]);
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(page, /contactTabs\(hasCalendar, tenant\.work_word\)/);
  assert.match(page, /const hasCalendar = features\.includes\(featureKey\("appointment", "calendar"\)\)/);
  assert.match(page, /<ContactTabs/);
  assert.equal(page.match(/getContactVisits\(/g)?.length, 1, "one visit reader call in the page");
  assert.equal(page.match(/from\("appointments"\)/g), null, "the page reads visits only through the shared reader");
});
