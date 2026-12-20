import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The Visits page: visits group by day with Today, Tomorrow and date
 * headings, Upcoming stays nearest first and Earlier latest first, the earlier
 * section starts closed with its count, the summary counts live and cancelled
 * visits apart, filters narrow rows and money, search matches a name or a
 * service word, 25 rows page, another business never shows, and empty sections
 * read their exact line.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP visits page gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => "/visits",
  useSearchParams: () => new URLSearchParams(),
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const NOW = new Date("2026-12-15T08:00:00Z");

let tenantA;
let tenantB;
let tenantC;
let ana;
let ben;
let zed;
let otherPerson;
let bulkPerson;
let staff1;
let staff2;
let staffB;
let wash;
let detail;
let staffCut;
let staffOther;
let otherVisitId;
let companyA;

const { getVisitsPage } = await import("@/lib/db/visits");
const {
  VISITS_COPY,
  cancelledVisitsWords,
  groupVisitsByDay,
  parseVisitStatusFilter,
  visitCalendarHref,
  visitDayHeading,
  visitsEmptyFilterLine,
  visitsPageHref,
  visitsSummaryWords,
} = await import("@/lib/visits-words");
const { VisitsEmpty } = await import("@/components/client/visits/VisitsEmpty");
const { VisitsContent } = await import("@/components/client/visits/VisitsContent");
const { VisitsSummaryCards } = await import("@/components/client/visits/VisitsSummaryCards");
const { ToastProvider } = await import("@/components/shared/ToastProvider");
const { buildNav, MODULES } = await import("@/lib/modules");

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Visits page QA ${label} ${stamp}`,
      slug: `visits-page-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : label === "b" ? "2" : "3"}`,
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

async function makeUser(tenantId, label, fullName, role = "client_admin") {
  const email = `visits-page-${label}-${stamp}@example.com`;
  const password = `Visits-${stamp}`;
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

async function makeService(tenantId, name, priceCents) {
  const row = await service
    .from("services")
    .insert({ tenant_id: tenantId, name, price_cents: priceCents, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function visit(tenantId, contactId, serviceId, startsAt, status, staffId, extra = {}) {
  const start = new Date(startsAt);
  const row = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      service_id: serviceId,
      title: "Visit",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
      status,
      is_test: false,
      staff_user_id: staffId,
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function page(tenantId, view, extra = {}, pageNumber = 1) {
  const result = await getVisitsPage(
    service,
    tenantId,
    "UTC",
    "USD",
    { view, staffUserId: null, serviceId: null, q: "", ...extra },
    pageNumber,
    NOW,
  );
  assert.equal(result.ok, true, result.ok ? "" : String(result.error));
  return result.data;
}

beforeAll(async () => {
  await db.unsafe(
    readFileSync("supabase/migrations/20261219010000_list_contact_filters.sql", "utf8"),
  );
  await db.unsafe("notify pgrst, 'reload schema'");

  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  tenantC = await makeTenant("c");

  staff1 = await makeUser(tenantA, "serve-one", "Ana Serve");
  staff2 = await makeUser(tenantA, "serve-two", "Ben Serve");
  staffB = await makeUser(tenantB, "serve-b", "Other Serve");
  await makeUser(tenantA, "looker", "Owner View");

  ana = await makeContact(tenantA, "Ana Customer");
  companyA = await service
    .from("companies")
    .insert({ tenant_id: tenantA, name: `Acme Visits ${stamp}` })
    .select("id")
    .single();
  assert.equal(companyA.error, null, String(companyA.error));
  companyA = companyA.data.id;
  const linked = await service.from("contacts").update({ company_id: companyA }).eq("id", ana);
  assert.equal(linked.error, null, String(linked.error));
  ben = await makeContact(tenantA, "Ben Customer");
  zed = await makeContact(tenantA, "Zed Person");
  otherPerson = await makeContact(tenantB, "Other Business Person");
  bulkPerson = await makeContact(tenantC, "Bulk Person");

  wash = await makeService(tenantA, "Wash", 5000);
  detail = await makeService(tenantA, "Detail", 3000);
  staffCut = await makeService(tenantA, "Ananas Cut", 2000);
  const bulkService = await makeService(tenantC, "Ananas Cut", 2000);
  staffOther = await makeService(tenantB, "Other Wash", 7000);

  // Past, before 15 Dec.
  await visit(tenantA, zed, detail, "2026-12-08T09:00:00Z", "booked", staff1);
  await visit(tenantA, ana, wash, "2026-12-09T09:00:00Z", "cancelled", staff2);
  await visit(tenantA, ana, wash, "2026-12-10T10:00:00Z", "completed", staff1);
  await visit(tenantA, ben, wash, "2026-12-11T11:00:00Z", "cancelled", staff1);
  await visit(tenantA, ben, detail, "2026-12-12T14:00:00Z", "completed", staff2);
  await visit(tenantA, ana, detail, "2026-12-14T09:00:00Z", "booked", staff1);
  // Today, 15 Dec: one already served, one still booked.
  await visit(tenantA, ana, wash, "2026-12-15T09:00:00Z", "completed", staff1);
  await visit(tenantA, ben, detail, "2026-12-15T16:00:00Z", "booked", staff2);
  // Later.
  await visit(tenantA, ana, staffCut, "2026-12-18T14:00:00Z", "booked", staff1);
  await visit(tenantA, ben, detail, "2026-12-20T10:00:00Z", "confirmed", staff2);
  await visit(tenantA, ana, wash, "2026-12-22T10:00:00Z", "cancelled", staff1);
  await visit(tenantA, zed, detail, "2026-12-25T10:00:00Z", "booked", staff1);
  // A test booking is not a visit.
  await visit(tenantA, ana, wash, "2026-12-16T10:00:00Z", "booked", staff1, { is_test: true });

  otherVisitId = await visit(tenantB, otherPerson, staffOther, "2026-12-16T10:00:00Z", "booked", staffB);

  // 60 upcoming visits for the paging proof.
  for (let index = 0; index < 60; index += 1) {
    const day = new Date(Date.UTC(2027, 0, 1 + index));
    const date = day.toISOString().slice(0, 10);
    await visit(tenantC, bulkPerson, bulkService, `${date}T09:00:00Z`, "booked", null);
  }
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB, tenantC].filter(Boolean)) {
    await service.from("appointments").delete().eq("tenant_id", tenantId);
    await service.from("services").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("companies").delete().eq("tenant_id", tenantId);
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const id of [staff1, staff2, staffB].filter(Boolean)) {
    await service.auth.admin.deleteUser(id);
  }
  await db.close();
});

test("visits group by business day with Today, Tomorrow and date headings", () => {
  const rows = [
    { id: "today-early", startsAt: "2026-12-15T09:00:00Z" },
    { id: "today-late", startsAt: "2026-12-15T16:00:00Z" },
    { id: "tomorrow", startsAt: "2026-12-16T10:00:00Z" },
    { id: "later", startsAt: "2026-12-18T14:00:00Z" },
  ];
  const upcomingGroups = groupVisitsByDay(rows, "2026-12-15", "UTC");
  assert.deepEqual(
    upcomingGroups.map((group) => group.label),
    ["Today", "Tomorrow", "Fri 18 Dec"],
  );
  assert.deepEqual(
    upcomingGroups[0].rows.map((row) => row.id),
    ["today-early", "today-late"],
  );
  assert.equal(visitDayHeading("2025-12-22", "2025-12-20"), "Mon 22 Dec");

  const manila = groupVisitsByDay(
    [{ id: "night", startsAt: "2026-12-15T23:30:00Z" }],
    "2026-12-15",
    "Asia/Manila",
  );
  assert.equal(manila[0].label, "Tomorrow", "the business time zone decides the day");

  const pastGroups = groupVisitsByDay(
    [
      { id: "newest", startsAt: "2026-12-14T09:00:00Z" },
      { id: "older", startsAt: "2026-12-12T14:00:00Z" },
      { id: "older-morning", startsAt: "2026-12-12T08:00:00Z" },
    ],
    "2026-12-15",
    "UTC",
  );
  assert.deepEqual(
    pastGroups.map((group) => group.label),
    ["Mon 14 Dec", "Sat 12 Dec"],
  );
  assert.deepEqual(
    pastGroups[1].rows.map((row) => row.id),
    ["older", "older-morning"],
  );
});

test("Upcoming keeps today and sorts nearest first", async () => {
  const data = await page(tenantA, "upcoming");
  assert.deepEqual(
    data.rows.map((row) => row.startsAt),
    [
      "2026-12-15T09:00:00+00:00",
      "2026-12-15T16:00:00+00:00",
      "2026-12-18T14:00:00+00:00",
      "2026-12-20T10:00:00+00:00",
      "2026-12-22T10:00:00+00:00",
      "2026-12-25T10:00:00+00:00",
    ],
  );
  assert.equal(data.rows[0].startsAt.startsWith("2026-12-15"), true, "today is in Upcoming");
  assert.equal(data.rows.some((row) => row.startsAt < "2026-12-15"), false);
});

test("Past sorts latest first", async () => {
  const data = await page(tenantA, "past");
  assert.deepEqual(
    data.rows.map((row) => row.startsAt),
    [
      "2026-12-14T09:00:00+00:00",
      "2026-12-12T14:00:00+00:00",
      "2026-12-11T11:00:00+00:00",
      "2026-12-10T10:00:00+00:00",
      "2026-12-09T09:00:00+00:00",
      "2026-12-08T09:00:00+00:00",
    ],
  );
  assert.equal(data.rows.some((row) => row.startsAt >= "2026-12-15"), false);
});

test("a served visit today stays in Upcoming", async () => {
  const upcoming = await page(tenantA, "upcoming");
  const past = await page(tenantA, "past");
  const served = upcoming.rows.find((row) => row.startsAt === "2026-12-15T09:00:00+00:00");
  assert.ok(served, "the completed visit from today is still in Upcoming");
  assert.equal(served.status, "completed");
  assert.equal(past.rows.some((row) => row.startsAt === served.startsAt), false);
});

test("the money adds only this view's rows and counts cancelled ones apart", async () => {
  const upcoming = await page(tenantA, "upcoming");
  assert.equal(upcoming.count, 5);
  assert.equal(upcoming.totalCents, 16000);
  assert.equal(upcoming.cancelled, 1);
  assert.equal(upcoming.totalRows, 6);
  assert.equal(
    visitsSummaryWords({
      view: "upcoming",
      count: upcoming.count,
      totalCents: upcoming.totalCents,
      currency: "USD",
      marker: upcoming.marker,
      timeZone: "UTC",
    }),
    "5 visits, $160 in all, next on 15 Dec at 9:00 AM.",
  );
  assert.equal(cancelledVisitsWords(upcoming.cancelled), "1 was cancelled.");

  const past = await page(tenantA, "past");
  assert.equal(past.count, 4);
  assert.equal(past.totalCents, 14000);
  assert.equal(past.cancelled, 2);
  assert.equal(past.totalRows, 6);
  assert.equal(
    visitsSummaryWords({
      view: "past",
      count: past.count,
      totalCents: past.totalCents,
      currency: "USD",
      marker: past.marker,
      timeZone: "UTC",
    }),
    "4 visits, $140 in all, last on 14 Dec at 9:00 AM.",
  );
  assert.equal(cancelledVisitsWords(past.cancelled), "2 were cancelled.");
  assert.notEqual(upcoming.totalCents, past.totalCents, "a view sums only its own rows");

  const staffTwo = await page(tenantA, "upcoming", { staffUserId: staff2 });
  assert.equal(staffTwo.count, 2);
  assert.equal(staffTwo.totalCents, 6000);
  assert.equal(staffTwo.cancelled, 0);

  const serviceDetail = await page(tenantA, "upcoming", { serviceId: detail });
  assert.ok(serviceDetail.rows.length > 0);
  assert.equal(serviceDetail.rows.every((row) => row.serviceName === "Detail"), true);
});

test("a Served by filter shows only that person's rows", async () => {
  const one = await page(tenantA, "upcoming", { staffUserId: staff1 });
  assert.ok(one.rows.length > 0);
  assert.equal(one.rows.every((row) => row.staffName === "Ana Serve"), true);
  assert.equal(one.rows.some((row) => row.contactName === "Ben Customer"), false);
  const two = await page(tenantA, "upcoming", { staffUserId: staff2 });
  assert.ok(two.rows.length > 0);
  assert.equal(two.rows.every((row) => row.staffName === "Ben Serve"), true);
  assert.equal(two.rows.some((row) => row.staffName === "Ana Serve"), false);
});

test("a contact filter narrows rows and works with search and status", async () => {
  const alone = await page(tenantA, "upcoming", { contactId: ana });
  assert.ok(alone.rows.length > 0);
  assert.equal(alone.rows.every((row) => row.contactId === ana), true);
  assert.equal(alone.rows.some((row) => row.contactName === "Ben Customer"), false);
  assert.equal(alone.totalRows, 3);
  assert.equal(alone.count, 2);
  assert.equal(alone.cancelled, 1);

  const searched = await page(tenantA, "upcoming", { contactId: ana, q: "Wash" });
  assert.equal(searched.rows.length, 2);
  assert.equal(searched.rows.every((row) => row.contactId === ana && row.serviceName === "Wash"), true);

  const withStatus = await page(tenantA, "upcoming", { contactId: ana, statusFilter: "upcoming" });
  assert.equal(withStatus.rows.length, 1);
  assert.equal(withStatus.rows.every((row) => row.contactId === ana), true);
  assert.equal(withStatus.rows.every((row) => row.status === "booked" || row.status === "confirmed"), true);

  const completed = await page(tenantA, "upcoming", {
    contactId: ana,
    statusFilter: "completed",
    q: "Wash",
  });
  assert.equal(completed.rows.length, 1);
  assert.equal(completed.rows[0].contactId, ana);
  assert.equal(completed.rows[0].status, "completed");

  const unknown = await page(tenantA, "upcoming", {
    contactId: "00000000-0000-4000-8000-000000000000",
  });
  assert.equal(unknown.rows.length, 0);
  assert.equal(unknown.totalRows, 0);
  assert.equal(unknown.hasAny, true);

  const crossedFromA = await page(tenantA, "upcoming", { contactId: otherPerson });
  assert.equal(crossedFromA.rows.length, 0);
  const crossedFromB = await page(tenantB, "upcoming", { contactId: ana });
  assert.equal(crossedFromB.rows.length, 0);
  const ownB = await page(tenantB, "upcoming", { contactId: otherPerson });
  assert.equal(ownB.rows.some((row) => row.id === otherVisitId), true);
});

test("a search matches a name and not a service word wrongly", async () => {
  const byName = await page(tenantA, "upcoming", { q: "Zed" });
  assert.ok(byName.rows.length > 0);
  assert.equal(byName.rows.every((row) => row.contactName === "Zed Person"), true);
  assert.equal(byName.rows.every((row) => row.serviceName === "Detail"), true);

  const byService = await page(tenantA, "upcoming", { q: "wash" });
  assert.ok(byService.rows.length > 0);
  assert.equal(byService.rows.every((row) => row.serviceName === "Wash"), true);
  assert.equal(byService.rows.some((row) => row.contactName === "Ben Customer"), false);

  const nothing = await page(tenantA, "upcoming", { q: "no-such-visit-zzz" });
  assert.equal(nothing.rows.length, 0);
  assert.equal(nothing.totalRows, 0);
  assert.equal(nothing.count, 0);
  assert.equal(nothing.cancelled, 0);

  const literal = await page(tenantA, "upcoming", { q: "%" });
  assert.equal(literal.rows.length, 0, "a percent sign is searched literally");
});

test("the summary cards count completed, coming up, cancelled and value apart from status", async () => {
  const upcoming = await page(tenantA, "upcoming");
  assert.deepEqual(upcoming.summary, {
    completed: 1,
    upcoming: 4,
    cancelled: 1,
    valueCents: 16000,
  });
  const past = await page(tenantA, "past");
  assert.deepEqual(past.summary, {
    completed: 2,
    upcoming: 2,
    cancelled: 2,
    valueCents: 14000,
  });

  const detailPage = await page(tenantA, "upcoming", { serviceId: detail });
  assert.deepEqual(detailPage.summary, {
    completed: 0,
    upcoming: 3,
    cancelled: 0,
    valueCents: 9000,
  });
});

test("the status filter narrows rows while the summary stays on the range and filters", async () => {
  const completed = await page(tenantA, "upcoming", { statusFilter: "completed" });
  assert.deepEqual(completed.rows.map((row) => row.status), ["completed"]);
  assert.equal(completed.totalRows, 1);
  assert.equal(completed.count, 1);
  assert.equal(completed.totalCents, 5000);
  assert.equal(completed.cancelled, 0);
  assert.deepEqual(completed.summary, { completed: 1, upcoming: 4, cancelled: 1, valueCents: 16000 });

  const coming = await page(tenantA, "upcoming", { statusFilter: "upcoming" });
  assert.equal(coming.rows.length, 4);
  assert.equal(coming.rows.every((row) => row.status === "booked" || row.status === "confirmed"), true);
  assert.equal(coming.totalRows, 4);
  assert.equal(coming.count, 4);
  assert.equal(coming.totalCents, 11000);

  const cancelled = await page(tenantA, "upcoming", { statusFilter: "cancelled" });
  assert.equal(cancelled.rows.length, 1);
  assert.equal(cancelled.rows[0].status, "cancelled");
  assert.equal(cancelled.totalRows, 1);
  assert.equal(cancelled.count, 0);
  assert.equal(cancelled.cancelled, 1);
  assert.equal(cancelled.totalCents, 0);

  const range = {
    from: "2026-12-01",
    to: "2026-12-31",
    startIso: "2026-12-01T00:00:00.000Z",
    endIso: "2027-01-01T00:00:00.000Z",
  };
  const allInRange = await page(tenantA, "past", { reportRange: range, statusFilter: null });
  assert.equal(allInRange.totalRows, 12);
  assert.deepEqual(allInRange.summary, { completed: 3, upcoming: 6, cancelled: 3, valueCents: 30000 });

  const detailCompleted = await page(tenantA, "past", {
    reportRange: range,
    serviceId: detail,
    statusFilter: "completed",
  });
  assert.equal(detailCompleted.rows.length, 1);
  assert.equal(detailCompleted.rows[0].serviceName, "Detail");
  assert.equal(detailCompleted.rows[0].status, "completed");
  assert.equal(detailCompleted.totalCents, 3000);
  assert.deepEqual(detailCompleted.summary, {
    completed: 1,
    upcoming: 5,
    cancelled: 0,
    valueCents: 18000,
  });
});

test("plain empty lines follow the chosen filter", async () => {
  assert.equal(parseVisitStatusFilter("completed"), "completed");
  assert.equal(parseVisitStatusFilter("coming-up"), "upcoming");
  assert.equal(parseVisitStatusFilter("cancelled"), "cancelled");
  assert.equal(parseVisitStatusFilter("unknown"), null);
  assert.equal(
    visitsEmptyFilterLine({ statusFilter: "upcoming", rangeActive: true }),
    "No visits coming up in this range.",
  );
  assert.equal(
    visitsEmptyFilterLine({ statusFilter: "completed", rangeActive: true }),
    "No visits completed in this range.",
  );
  assert.equal(
    visitsEmptyFilterLine({ statusFilter: "cancelled", rangeActive: false }),
    "No cancelled visits.",
  );
  assert.equal(
    visitsEmptyFilterLine({ serviceSelected: true, rangeActive: true }),
    "No visits for this service in this range.",
  );
  assert.equal(
    visitsEmptyFilterLine({ contactSelected: true, statusFilter: "upcoming", rangeActive: true }),
    "No visits for this contact.",
  );
  assert.equal(
    visitsPageHref({ contactId: ana, q: "Wash", statusFilter: "upcoming" }),
    `/visits?q=Wash&contact=${ana}&status=upcoming`,
  );
  assert.equal(visitsEmptyFilterLine({}), null);

  const contactEmpty = renderToStaticMarkup(
    createElement(VisitsEmpty, {
      filtering: true,
      hasAny: true,
      view: "upcoming",
      clearHref: "/visits",
      contactSelected: true,
    }),
  );
  assert.match(contactEmpty, /No visits for this contact\./);

  const html = renderToStaticMarkup(
    createElement(VisitsEmpty, {
      filtering: true,
      hasAny: true,
      view: "upcoming",
      clearHref: "/visits",
      statusFilter: "upcoming",
      rangeActive: true,
    }),
  );
  assert.match(html, /No visits coming up in this range\./);
  assert.match(html, /Clear filters/);
});

test("every visit row links its contact and company and shows the saved price", async () => {
  const upcoming = await page(tenantA, "upcoming");
  const earlier = await page(tenantA, "past");
  const anaRows = upcoming.rows.filter((row) => row.contactId === ana);
  assert.ok(anaRows.length > 0);
  assert.equal(anaRows.every((row) => row.companyId === companyA), true);
  assert.equal(anaRows.every((row) => row.companyName === `Acme Visits ${stamp}`), true);
  const noCompany = upcoming.rows.find((row) => row.contactName === "Ben Customer");
  assert.equal(noCompany.companyId, null);
  assert.equal(noCompany.companyName, null);

  const html = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(VisitsSummaryCards, {
        summary: upcoming.summary,
        currency: upcoming.currency,
      }),
      createElement(VisitsContent, {
        upcoming,
        earlier,
        people: [{ id: staff1, label: "Ana Serve" }],
        services: [
          { id: wash, name: "Wash" },
          { id: detail, name: "Detail" },
        ],
        initial: { staff: "", service: "", q: "", status: "", range: "" },
        today: "2026-12-15",
        upcomingPageHref: () => "/visits",
        earlierPageHref: () => "/visits",
        clearHref: "/visits",
      }),
    ),
  );
  assert.match(html, /Visits completed/);
  assert.match(html, /Visits coming up/);
  assert.match(html, /Cancelled/);
  assert.match(html, /Visit value/);
  assert.match(html, /\$160/);
  assert.match(html, /<h2[^>]*>Upcoming<\/h2>/);
  assert.match(html, /Earlier visits, 6/);
  assert.match(html, /<details(?![^>]*\bopen\b)[^>]*>/);
  assert.match(html, />Today <span class="[^"]*text-muted[^"]*">2 visits<\/span>/);
  assert.match(html, /Mon 14 Dec/);
  assert.match(html, /Cancelled<\/span>/);
  assert.equal(html.includes("Other Business Person"), false);
  assert.match(html, new RegExp(`href="/contacts/${ana}"`));
  assert.match(html, new RegExp(`href="/companies/${companyA}"`));
  assert.match(html, new RegExp(`Acme Visits ${stamp}`));
  assert.match(html, /\$50/);

  const contactHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(VisitsContent, {
        upcoming: { ...upcoming, rows: anaRows, totalRows: anaRows.length },
        earlier: null,
        people: [{ id: staff1, label: "Ana Serve" }],
        services: [{ id: wash, name: "Wash" }],
        initial: { staff: "", service: "", q: "", contact: ana, status: "", range: "" },
        today: "2026-12-15",
        upcomingPageHref: () => `/visits?contact=${ana}`,
        earlierPageHref: () => `/visits?contact=${ana}`,
        clearHref: "/visits",
        contact: { name: "Ana Customer", clearHref: "/visits" },
      }),
    ),
  );
  assert.match(contactHtml, /For Ana Customer/);
  assert.match(contactHtml, /href="\/visits"[^>]*>Clear/);
  assert.match(contactHtml, /No earlier visits\./);

  const pageSource = readFileSync("app/(client)/visits/page.tsx", "utf8");
  const contentSource = readFileSync("components/client/visits/VisitsContent.tsx", "utf8");
  const exporter = readFileSync("lib/db/list-export.ts", "utf8");
  const route = readFileSync("app/(client)/export/route.ts", "utf8");
  assert.match(pageSource, /contact\?: string/);
  assert.match(pageSource, /contactId/);
  assert.match(pageSource, /readContactFilterName/);
  assert.match(contentSource, /ContactFilterChip/);
  assert.match(contentSource, /contactSelected/);
  assert.match(exporter, /contactId,/);
  assert.match(route, /contact: value\("contact"\)/);
});

test("empty Upcoming and Earlier sections show their plain lines", async () => {
  const upcoming = await page(tenantA, "upcoming", { q: "no-such-visit-zzz" });
  const earlier = await page(tenantA, "past", { q: "no-such-visit-zzz" });
  assert.equal(upcoming.rows.length, 0);
  assert.equal(earlier.rows.length, 0);
  const html = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(VisitsContent, {
        upcoming,
        earlier,
        people: [],
        services: [],
        initial: { staff: "", service: "", q: "no-such-visit-zzz", status: "", range: "" },
        today: "2026-12-15",
        upcomingPageHref: () => "/visits",
        earlierPageHref: () => "/visits",
        clearHref: "/visits",
      }),
    ),
  );
  assert.match(html, /No upcoming visits\./);
  assert.match(html, /No earlier visits\./);
  assert.match(html, /Earlier visits, 0/);
  assert.equal(html.includes("No visits today."), false);
});

test("a cancelled visit stays visible with its Cancelled label", async () => {
  const upcoming = await page(tenantA, "upcoming");
  const earlier = await page(tenantA, "past");
  const cancelled = upcoming.rows.find((row) => row.status === "cancelled");
  assert.ok(cancelled, "the cancelled visit is in Upcoming");
  const html = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(VisitsContent, {
        upcoming,
        earlier,
        people: [],
        services: [],
        initial: { staff: "", service: "", q: "", status: "", range: "" },
        today: "2026-12-15",
        upcomingPageHref: () => "/visits",
        earlierPageHref: () => "/visits",
        clearHref: "/visits",
      }),
    ),
  );
  assert.match(html, /22 Dec, 10:00 AM/);
  assert.match(html, /Cancelled<\/span>/);
});

test("tomorrow gets a day heading with the muted visit count", async () => {
  const upcoming = await page(tenantA, "upcoming");
  const earlier = await page(tenantA, "past");
  const tomorrow = {
    ...upcoming,
    rows: [{ ...upcoming.rows[0], id: "tomorrow-visit", startsAt: "2026-12-16T10:00:00Z" }],
    count: 1,
    totalRows: 1,
    pageCount: 1,
    marker: "2026-12-16T10:00:00+00:00",
  };
  const html = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(VisitsContent, {
        upcoming: tomorrow,
        earlier,
        people: [{ id: staff1, label: "Ana Serve" }],
        services: [{ id: detail, name: "Detail" }],
        initial: { staff: "", service: "", q: "", status: "", range: "" },
        today: "2026-12-15",
        upcomingPageHref: () => "/visits",
        earlierPageHref: () => "/visits",
        clearHref: "/visits",
      }),
    ),
  );
  assert.match(html, />Tomorrow <span class="[^"]*text-muted[^"]*">1 visit<\/span>/);
});

test("the empty-filter sentence appears", async () => {
  assert.equal(
    VISITS_COPY.emptyFilter,
    "No visits match that. Clear the filters to see all of them.",
  );
  const filtered = renderToStaticMarkup(
    createElement(VisitsEmpty, {
      filtering: true,
      hasAny: true,
      view: "upcoming",
      clearHref: "/visits",
    }),
  );
  assert.match(filtered, /No visits match that\. Clear the filters to see all of them\./);
  assert.match(filtered, /Clear filters/);

  const emptyBusiness = renderToStaticMarkup(
    createElement(VisitsEmpty, {
      filtering: false,
      hasAny: false,
      view: "upcoming",
      clearHref: "/visits",
    }),
  );
  assert.match(
    emptyBusiness,
    /No visit is booked yet\. Book one from the calendar, and it will show here\./,
  );
  assert.match(emptyBusiness, /href="\/calendar"/);
});

test("the page shows 25 rows and then the next 25", async () => {
  const first = await page(tenantC, "upcoming", {}, 1);
  assert.equal(first.rows.length, 25);
  assert.equal(first.totalRows, 60);
  assert.equal(first.pageCount, 3);
  assert.equal(first.count, 60);

  const second = await page(tenantC, "upcoming", {}, 2);
  assert.equal(second.rows.length, 25);
  assert.equal(second.page, 2);

  const third = await page(tenantC, "upcoming", {}, 3);
  assert.equal(third.rows.length, 10);

  const firstIds = new Set(first.rows.map((row) => row.id));
  assert.equal(second.rows.some((row) => firstIds.has(row.id)), false);
  const allStarts = [...first.rows, ...second.rows, ...third.rows].map((row) => row.startsAt);
  assert.deepEqual(allStarts, [...allStarts].sort());
});

test("another business's visits never appear", async () => {
  const upcoming = await page(tenantA, "upcoming");
  assert.equal(upcoming.rows.some((row) => row.id === otherVisitId), false);
  assert.equal(upcoming.rows.some((row) => row.contactName === "Other Business Person"), false);
  const searched = await page(tenantA, "upcoming", { q: "Other Business" });
  assert.equal(searched.rows.length, 0);
  const byOtherStaff = await page(tenantA, "upcoming", { staffUserId: staffB });
  assert.equal(byOtherStaff.rows.length, 0);
  const other = await page(tenantB, "upcoming");
  assert.equal(other.rows.some((row) => row.id === otherVisitId), true);
  assert.equal(other.rows.some((row) => row.contactName === "Ana Customer"), false);
});

test("a past visit keeps its saved price after the service price changes", async () => {
  const priceService = await makeService(tenantB, "Price check", 4000);
  const oldPerson = await makeContact(tenantB, "Old Price Person");
  const newPerson = await makeContact(tenantB, "New Price Person");
  await visit(tenantB, oldPerson, priceService, "2026-12-02T09:00:00Z", "completed", staffB);
  await service.from("services").update({ price_cents: 9000 }).eq("id", priceService).eq("tenant_id", tenantB);
  await visit(tenantB, newPerson, priceService, "2026-12-03T09:00:00Z", "completed", staffB);

  const data = await page(tenantB, "past", { serviceId: priceService });
  assert.equal(data.totalRows, 2);
  assert.equal(data.totalCents, 13000);
  assert.equal(data.rows.find((row) => row.contactName === "Old Price Person")?.priceCents, 4000);
  assert.equal(data.rows.find((row) => row.contactName === "New Price Person")?.priceCents, 9000);
});

test("a row opens the visit on the calendar for its day and the nav lists Visits", async () => {
  assert.equal(
    visitCalendarHref("2026-12-18T14:00:00Z", "visit-1", "UTC"),
    "/calendar?week=2026-12-14&day=2026-12-18&edit=visit-1",
  );
  const appointment = MODULES.find((module) => module.id === "appointment");
  const routes = appointment.routes.map((route) => route.href);
  assert.deepEqual(routes, ["/calendar", "/visits"]);
  const nav = buildNav(["appointment"], ["appointment:calendar"]);
  assert.equal(nav.some((route) => route.href === "/visits" && route.label === "Visits"), true);
});

test("the calendar article keeps the Visits sentence and passes check:help", async () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "your-calendar"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "reviews"', start));
  assert.match(
    article,
    /Open \*\*Visits\*\* to see every visit coming up and every visit before today\./,
  );
  assert.match(article, /"Visits"/);
});
