import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { DashboardNeedsToday } from "@/components/client/DashboardNeedsToday";
import {
  NEEDS_TODAY_COPY,
  buildNeedsToday,
  needsTodayHref,
  needsTodayLine,
  oldestLateLine,
} from "@/lib/dashboard-needs-today";

/**
 * The Dashboard "What needs you today" strip: four filtered count links, plain
 * lines, calm zero lines, one all-clear line, money hidden by role, plan gates,
 * staff task ownership, and one real known set of rows through the shared
 * count helpers.
 */

const TODAY = "2026-12-16";
const ALL_ON = { invoices: true, quotes: true, tasks: true, appointments: true };

function knownCounts() {
  return {
    invoices: { count: 3, oldestDaysLate: 12 },
    quotes: { count: 1 },
    tasks: { count: 2, oldestDueDate: "2026-12-14" },
    appointments: { count: 1, firstTime: "09:00" },
  };
}

test("four counts each link to their filtered list with a plain line under the count", () => {
  const data = buildNeedsToday({
    today: TODAY,
    role: "client_admin",
    enabled: ALL_ON,
    counts: knownCounts(),
  });
  assert.equal(data.allClear, false);
  assert.deepEqual(
    data.items.map((item) => item.key),
    ["invoices", "quotes", "tasks", "appointments"],
  );
  const [invoices, quotes, tasks, appointments] = data.items;
  assert.equal(invoices.line, "3 invoices past due");
  assert.equal(invoices.detail, "The oldest is 12 days late");
  assert.equal(invoices.href, "/invoices?filter=overdue");
  assert.equal(quotes.line, "1 quote waiting on a reply");
  assert.equal(quotes.detail, "Sent and not answered yet");
  assert.equal(quotes.href, "/quotes?status=waiting");
  assert.equal(tasks.line, "2 tasks due today or late");
  assert.equal(tasks.detail, "The oldest is 2 days late");
  assert.equal(tasks.href, "/follow-ups?due=today");
  assert.equal(appointments.line, "1 appointment today");
  assert.equal(appointments.detail, "The first starts at 09:00");
  assert.equal(appointments.href, "/calendar?view=month&month=2026-12&day=2026-12-16");

  const html = renderToStaticMarkup(createElement(DashboardNeedsToday, { data }));
  assert.ok(html.includes('href="/invoices?filter=overdue"'));
  assert.ok(html.includes('href="/quotes?status=waiting"'));
  assert.ok(html.includes('href="/follow-ups?due=today"'));
  assert.ok(html.includes('href="/calendar?view=month&amp;month=2026-12&amp;day=2026-12-16"'));
  assert.ok(html.includes("3 invoices past due"));
  assert.ok(html.includes("The oldest is 12 days late"));
  assert.ok(html.includes("1 quote waiting on a reply"));
  assert.ok(html.includes("2 tasks due today or late"));
  assert.ok(html.includes("1 appointment today"));
  assert.ok(html.includes("min-h-11"));
  assert.ok(html.includes("sm:grid-cols-2 lg:grid-cols-4"));
  assert.ok(html.includes("rounded-control"));
  assert.equal(html.includes("shadow"), false);
  assert.equal(html.includes("$"), false);
});

test("a zero card shows a calm line with no link, and all four zero becomes one line", () => {
  const oneZero = buildNeedsToday({
    today: TODAY,
    role: "client_admin",
    enabled: ALL_ON,
    counts: {
      invoices: { count: 2, oldestDaysLate: 4 },
      quotes: { count: 0 },
      tasks: { count: 0 },
      appointments: { count: 0, firstTime: null },
    },
  });
  assert.equal(oneZero.allClear, false);
  assert.equal(oneZero.items[0].count, 2);
  assert.equal(oneZero.items[1].empty, "No quotes are waiting on a reply");
  assert.equal(oneZero.items[2].empty, "No tasks are due today or late");
  assert.equal(oneZero.items[3].empty, "No appointments today");
  const partialHtml = renderToStaticMarkup(createElement(DashboardNeedsToday, { data: oneZero }));
  assert.ok(partialHtml.includes("No quotes are waiting on a reply"));
  assert.ok(partialHtml.includes("No tasks are due today or late"));
  assert.ok(partialHtml.includes("No appointments today"));
  assert.ok(partialHtml.includes('href="/invoices?filter=overdue"'));
  assert.equal(partialHtml.includes('href="/quotes?status=waiting"'), false);
  assert.equal(partialHtml.includes(">0</span>"), false);

  const allZero = buildNeedsToday({
    today: TODAY,
    role: "client_admin",
    enabled: ALL_ON,
    counts: {
      invoices: { count: 0, oldestDaysLate: null },
      quotes: { count: 0 },
      tasks: { count: 0, oldestDueDate: null },
      appointments: { count: 0, firstTime: null },
    },
  });
  assert.equal(allZero.allClear, true);
  assert.equal(allZero.items.length, 4);
  assert.equal(allZero.items[0].empty, "No invoices past due");
  assert.equal(allZero.items[1].empty, "No quotes are waiting on a reply");
  assert.equal(allZero.items[2].empty, "No tasks are due today or late");
  assert.equal(allZero.items[3].empty, "No appointments today");
  const allHtml = renderToStaticMarkup(createElement(DashboardNeedsToday, { data: allZero }));
  assert.ok(allHtml.includes("Nothing is waiting on you today."));
  assert.equal(allHtml.includes("<a "), false);
  assert.equal(allHtml.includes("href="), false);
  assert.equal(allHtml.includes("aria-label=\"0"), false);
  assert.equal(allHtml.includes(">0</span>"), false);
  assert.equal(allHtml.includes("No invoices past due"), false);
});

test("a role that cannot see money gets no invoice card and no amount", () => {
  const data = buildNeedsToday({
    today: TODAY,
    role: "praxis_admin",
    enabled: ALL_ON,
    counts: knownCounts(),
  });
  assert.deepEqual(
    data.items.map((item) => item.key),
    ["quotes", "tasks", "appointments"],
  );
  assert.equal(data.items.some((item) => item.key === "invoices"), false);
  const html = renderToStaticMarkup(createElement(DashboardNeedsToday, { data }));
  assert.equal(html.includes("/invoices?filter=overdue"), false);
  assert.equal(html.includes("invoices past due"), false);
  assert.equal(html.includes("$"), false);
  assert.equal(html.includes("The oldest is 12 days late"), false);
  assert.ok(html.includes('href="/quotes?status=waiting"'));
});

test("plan gates drop cards whose feature is off, and helpers keep singular words", () => {
  const data = buildNeedsToday({
    today: TODAY,
    role: "client_admin",
    enabled: { invoices: false, quotes: true, tasks: false, appointments: false },
    counts: knownCounts(),
  });
  assert.deepEqual(data.items.map((item) => item.key), ["quotes"]);
  assert.equal(needsTodayLine("invoices", 1), "1 invoice past due");
  assert.equal(needsTodayLine("tasks", 1), "1 task due today or late");
  assert.equal(needsTodayLine("appointments", 1), "1 appointment today");
  assert.equal(oldestLateLine(1), "The oldest is 1 day late");
  assert.equal(oldestLateLine(0), null);
  assert.equal(needsTodayHref("tasks", TODAY, true), "/follow-ups?owner=me&due=today");
  assert.equal(needsTodayHref("tasks", TODAY, false), "/follow-ups?due=today");
  assert.equal(NEEDS_TODAY_COPY.allClear, "Nothing is waiting on you today.");
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-needs-today database tests: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getDashboardNeedsToday } = await import("@/lib/db/dashboard-needs-today");
  const { getNeedsYouToday } = await import("@/lib/db/dashboard-today");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const NOW = new Date("2026-12-16T12:00:00.000Z");
  const ENABLED = ["core_crm", "appointment"];
  const FEATURES = ["core_crm:quotes", "core_crm:tasks", "appointment:calendar"];
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const clients = [];

  let tenantA;
  let tenantB;
  let ownerA;
  let ownerB;
  let clientA;
  let clientB;
  let contactA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Needs today QA ${label} ${stamp}`,
        slug: `needs-today-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `needs-today-${label}-${stamp}@example.com`;
    const password = `NeedsToday-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    const userId = created.data.user.id;
    users.push(userId);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", userId);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    clients.push(signed);
    return { client: signed, userId };
  }

  async function makeInvoice(options) {
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantA,
        number: options.number,
        contact_id: contactA,
        company_id: null,
        quote_id: null,
        issue_date: "2026-11-01",
        due_date: options.dueDate,
        currency: "USD",
        state: options.state ?? "sent",
        total_cents: options.totalCents ?? 10000,
        sent_at: options.state === "draft" ? null : "2026-12-01T10:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeQuote(number, status, validUntil) {
    const { error } = await service.from("quotes").insert({
      tenant_id: tenantA,
      contact_id: contactA,
      number,
      title: `Needs today quote ${number}`,
      status,
      valid_until: validUntil,
      sent_at: status === "draft" ? null : "2026-12-10T10:00:00.000Z",
    });
    assert.equal(error, null, String(error));
  }

  async function makeTask(title, dueDate, owner, status = "open") {
    const { error } = await service.from("tasks").insert({
      tenant_id: tenantA,
      title,
      due_date: dueDate,
      owner,
      status,
      done_at: status === "done" ? "2026-12-15T10:00:00.000Z" : null,
    });
    assert.equal(error, null, String(error));
  }

  let serviceA;

  async function makeVisit(title, startsAt, status = "booked", extra = {}) {
    const start = new Date(startsAt);
    const { error } = await service.from("appointments").insert({
      tenant_id: tenantA,
      contact_id: contactA,
      service_id: serviceA,
      title,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
      status,
      is_test: false,
      ...extra,
    });
    assert.equal(error, null, String(error));
  }

  async function readStrip(role, userId, client = clientA, tenantId = tenantA) {
    return getDashboardNeedsToday(client, tenantId, {
      enabledModuleIds: ENABLED,
      enabledFeatureKeys: FEATURES,
      timeZone: "UTC",
      now: NOW,
      currency: "USD",
      userId,
      role,
    });
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    const a = await makeUser(tenantA, "a");
    const b = await makeUser(tenantB, "b");
    ownerA = a.userId;
    ownerB = b.userId;
    clientA = a.client;
    clientB = b.client;

    const contact = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA,
        name: "Needs Today Client",
        phone: `+1555${String(stamp).slice(-5)}1`,
        email: `needs-today-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
      })
      .select("id")
      .single();
    assert.equal(contact.error, null, String(contact.error));
    contactA = contact.data.id;

    const svc = await service
      .from("services")
      .insert({ tenant_id: tenantA, name: "Consult", price_cents: 5000, length_minutes: 60 })
      .select("id")
      .single();
    assert.equal(svc.error, null, String(svc.error));
    serviceA = svc.data.id;

    const paidInvoice = await makeInvoice({
      number: `NT-PAID-${stamp}`,
      dueDate: "2026-12-04",
      totalCents: 25000,
    });
    const payment = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantA,
      invoice_id: paidInvoice,
      amount_cents: 25000,
      paid_on: "2026-12-05",
      method: "bank_transfer",
    });
    assert.equal(payment.error, null, String(payment.error));

    await makeInvoice({ number: `NT-1-${stamp}`, dueDate: "2026-12-04", totalCents: 25000 });
    await makeInvoice({ number: `NT-2-${stamp}`, dueDate: "2026-12-10", totalCents: 12000 });
    await makeInvoice({ number: `NT-3-${stamp}`, dueDate: "2026-12-15", totalCents: 8000 });
    await makeInvoice({ number: `NT-4-${stamp}`, dueDate: "2026-12-20", totalCents: 5000 });
    await makeInvoice({
      number: `NT-DRAFT-${stamp}`,
      dueDate: "2026-12-04",
      state: "draft",
      totalCents: 99999,
    });

    await makeQuote(`NQ-1-${stamp}`, "sent", null);
    await makeQuote(`NQ-2-${stamp}`, "sent", "2026-12-20");
    await makeQuote(`NQ-3-${stamp}`, "sent", "2026-12-15");
    await makeQuote(`NQ-4-${stamp}`, "draft", null);
    await makeQuote(`NQ-5-${stamp}`, "accepted", null);

    await makeTask("Late task", "2026-12-14", ownerA);
    await makeTask("Due today task", "2026-12-16", null);
    await makeTask("Future task", "2026-12-18", ownerA);
    await makeTask("Done late task", "2026-12-13", ownerA, "done");

    await makeVisit("Morning visit", "2026-12-16T09:00:00.000Z");
    await makeVisit("Afternoon visit", "2026-12-16T14:00:00.000Z");
    await makeVisit("Cancelled visit", "2026-12-16T10:00:00.000Z", "cancelled");
    await makeVisit("Test visit", "2026-12-16T11:00:00.000Z", "booked", { is_test: true });
    await makeVisit("Tomorrow visit", "2026-12-17T09:00:00.000Z");
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("known rows give the four counts, oldest lines and filtered links", async () => {
    const result = await readStrip("client_admin", ownerA);
    assert.equal(result.ok, true, result.ok ? "" : String(result.error));
    if (!result.ok) return;
    const [invoices, quotes, tasks, appointments] = result.data.items;
    assert.equal(result.data.allClear, false);
    assert.deepEqual(
      result.data.items.map((item) => item.key),
      ["invoices", "quotes", "tasks", "appointments"],
    );
    assert.equal(invoices.count, 3, "only sent past-due unpaid invoices count");
    assert.equal(invoices.line, "3 invoices past due");
    assert.equal(invoices.detail, "The oldest is 12 days late");
    assert.equal(invoices.href, "/invoices?filter=overdue");
    assert.equal(quotes.count, 2, "sent quotes still open on their end date count");
    assert.equal(quotes.line, "2 quotes waiting on a reply");
    assert.equal(quotes.href, "/quotes?status=waiting");
    assert.equal(tasks.count, 2, "open tasks due today or late count; future and done do not");
    assert.equal(tasks.line, "2 tasks due today or late");
    assert.equal(tasks.detail, "The oldest is 2 days late");
    assert.equal(tasks.href, "/follow-ups?due=today");
    assert.equal(appointments.count, 2, "today's booked visits count; cancelled, test and tomorrow do not");
    assert.equal(appointments.line, "2 appointments today");
    assert.equal(appointments.detail, "The first starts at 9:00 AM");
    assert.equal(appointments.href, "/calendar?view=month&month=2026-12&day=2026-12-16");

    const html = renderToStaticMarkup(createElement(DashboardNeedsToday, { data: result.data }));
    assert.ok(html.includes("3 invoices past due"));
    assert.ok(html.includes('href="/invoices?filter=overdue"'));
    assert.ok(html.includes("The oldest is 12 days late"));
    assert.ok(html.includes('href="/quotes?status=waiting"'));
    assert.ok(html.includes('href="/follow-ups?due=today"'));
    assert.ok(html.includes('href="/calendar?view=month&amp;month=2026-12&amp;day=2026-12-16"'));
    assert.equal(html.includes("$"), false);
  });

  test("staff see only their own tasks and the task link keeps Me selected", async () => {
    const staff = await readStrip("client_user", ownerA);
    assert.equal(staff.ok, true, staff.ok ? "" : String(staff.error));
    if (!staff.ok) return;
    const tasks = staff.data.items.find((item) => item.key === "tasks");
    assert.ok(tasks);
    assert.equal(tasks.count, 1, "the staff seat counts only tasks assigned to them");
    assert.equal(tasks.detail, "The oldest is 2 days late");
    assert.equal(tasks.href, "/follow-ups?owner=me&due=today");
    assert.equal(staff.data.items.some((item) => item.key === "invoices"), true);
  });

  test("a role that cannot see money never gets the invoice card", async () => {
    const hidden = await readStrip("praxis_admin", ownerA);
    assert.equal(hidden.ok, true, hidden.ok ? "" : String(hidden.error));
    if (!hidden.ok) return;
    assert.deepEqual(
      hidden.data.items.map((item) => item.key),
      ["quotes", "tasks", "appointments"],
    );
    const html = renderToStaticMarkup(createElement(DashboardNeedsToday, { data: hidden.data }));
    assert.equal(html.includes("/invoices?filter=overdue"), false);
    assert.equal(html.includes("invoices past due"), false);
    assert.equal(html.includes("$"), false);
    assert.equal(html.includes("The oldest is 12 days late"), false);
  });

  test("an empty business becomes one all-clear line and passes the same needs-you promise", async () => {
    const needsYou = getNeedsYouToday(
      clientB,
      tenantB,
      ENABLED,
      FEATURES,
      "UTC",
      NOW,
      "USD",
      ownerB,
    );
    const result = await getDashboardNeedsToday(clientB, tenantB, {
      enabledModuleIds: ENABLED,
      enabledFeatureKeys: FEATURES,
      timeZone: "UTC",
      now: NOW,
      currency: "USD",
      userId: ownerB,
      role: "client_admin",
      needsYou,
    });
    assert.equal(result.ok, true, result.ok ? "" : String(result.error));
    if (!result.ok) return;
    assert.equal(result.data.allClear, true);
    assert.deepEqual(
      result.data.items.map((item) => [item.key, item.count, item.empty]),
      [
        ["invoices", 0, "No invoices past due"],
        ["quotes", 0, "No quotes are waiting on a reply"],
        ["tasks", 0, "No tasks are due today or late"],
        ["appointments", 0, "No appointments today"],
      ],
    );
    const html = renderToStaticMarkup(createElement(DashboardNeedsToday, { data: result.data }));
    assert.ok(html.includes("Nothing is waiting on you today."));
    assert.equal(html.includes("<a "), false);
    assert.equal(html.includes("href="), false);
    assert.equal(html.includes("aria-label=\"0"), false);
    assert.equal(html.includes(">0</span>"), false);
    assert.equal(html.includes("No invoices past due"), false);
  });
}
