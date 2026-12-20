import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import {
  DASHBOARD_TODAY_COPY,
  DashboardTodayRow,
  dashboardTodayRowLabel,
} from "@/components/client/DashboardTodayRow";

/**
 * The dashboard's Today row: three linked counts from existing tenant records,
 * with snoozed, done, archived and foreign rows left out, plain zero lines,
 * and the links that open the matching list pages.
 */

test("the Today row links each count with its number and label, side by side on desktop", () => {
  const html = renderToStaticMarkup(
    createElement(DashboardTodayRow, {
      items: [
        { key: "tasks", href: "/follow-ups?owner=me", count: 4 },
        { key: "visits", href: "/visits", count: 2 },
        { key: "invoices", href: "/invoices?state=sent", count: 3 },
      ],
    }),
  );
  assert.match(html, /grid-cols-1 gap-px bg-hairline/);
  assert.match(html, /sm:grid-cols-3/);
  assert.match(html, /min-h-11/);
  assert.ok(html.includes('href="/follow-ups?owner=me"'));
  assert.ok(html.includes('href="/visits"'));
  assert.ok(html.includes('href="/invoices?state=sent"'));
  assert.ok(html.includes('aria-label="4 tasks due today"'));
  assert.ok(html.includes('aria-label="2 visits today"'));
  assert.ok(html.includes('aria-label="3 invoices past due"'));
  assert.match(html, />4<\/span>/);
  assert.match(html, /tasks due today/);
  assert.ok(html.includes(DASHBOARD_TODAY_COPY.tasks.meaning));
  assert.ok(html.includes(DASHBOARD_TODAY_COPY.visits.meaning));
  assert.ok(html.includes(DASHBOARD_TODAY_COPY.invoices.meaning));
  assert.equal(dashboardTodayRowLabel("tasks", 1), "1 task due today");
  assert.equal(dashboardTodayRowLabel("visits", 1), "1 visit today");
  assert.equal(dashboardTodayRowLabel("invoices", 1), "1 invoice past due");
});

test("the Today row shows one plain line for each zero count and no dead link", () => {
  const html = renderToStaticMarkup(
    createElement(DashboardTodayRow, {
      items: [
        { key: "tasks", href: "/follow-ups?owner=me", count: 0 },
        { key: "visits", href: "/visits", count: 0 },
        { key: "invoices", href: "/invoices?state=sent", count: 0 },
      ],
    }),
  );
  assert.ok(html.includes("No tasks due today."));
  assert.ok(html.includes("No visits booked for today."));
  assert.ok(html.includes("No invoice is overdue."));
  assert.match(html, /py-2 text-sm text-muted/);
  assert.equal(html.includes("<a "), false);
  assert.equal(html.includes("aria-label="), false);
  assert.equal(html.includes(">0</span>"), false);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-today-row database test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getNeedsYouToday } = await import("@/lib/db/dashboard-today");
  const { snoozeTask } = await import("@/lib/db/tasks");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const NOW = new Date("2026-12-16T12:00:00.000Z");
  const TODAY = "2026-12-16";
  const TOMORROW = "2026-12-17";
  const ENABLED = ["core_crm", "appointment", "instant_reply", "booking_page"];
  const FEATURES = [
    "core_crm:tasks",
    "core_crm:quotes",
    "core_crm:pipeline",
    "appointment:calendar",
    "instant_reply:messages",
  ];

  const tenants = [];
  const users = [];
  const clients = [];

  let tenantA;
  let tenantB;
  let tenantC;
  let userA;
  let userB;
  let userC;
  let clientA;
  let clientB;
  let clientC;
  let contactA;
  let contactB;
  let serviceA;
  let serviceB;
  let visitToday1;
  let visitToday2;
  let visitCancelled;
  let visitTest;
  let visitArchived;
  let visitTomorrow;
  let visitB;
  let invoice1;
  let invoice2;
  let invoiceDueToday;
  let invoicePaidOff;
  let invoiceDraft;
  let invoiceVoid;
  let invoicePaid;
  let invoiceB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Today row QA ${label} ${stamp}`,
        slug: `today-row-qa-${label}-${stamp}`,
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
    const email = `today-row-${label}-${stamp}@example.com`;
    const password = `TodayRow-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    clients.push(signed);
    return { client: signed, userId: created.data.user.id };
  }

  async function makeContact(tenantId, name) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1555${String(stamp).slice(-5)}${Math.floor(Math.random() * 10)}`,
        email: `${name.replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase()}-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeService(tenantId, name) {
    const { data, error } = await service
      .from("services")
      .insert({ tenant_id: tenantId, name, price_cents: 5000, length_minutes: 60 })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeTask(tenantId, title, dueDate, owner, extra = {}) {
    const { data, error } = await service
      .from("tasks")
      .insert({
        tenant_id: tenantId,
        title,
        due_date: dueDate,
        owner,
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeVisit(tenantId, contactId, serviceId, title, startsAt, status = "booked", extra = {}) {
    const start = new Date(startsAt);
    const { data, error } = await service
      .from("appointments")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        service_id: serviceId,
        title,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
        status,
        is_test: false,
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeInvoice(tenantId, number, options) {
    const state = options.state ?? "sent";
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        contact_id: options.contactId ?? null,
        company_id: null,
        quote_id: null,
        issue_date: options.issueDate ?? "2026-11-01",
        due_date: options.dueDate,
        currency: "USD",
        state,
        total_cents: options.totalCents,
        sent_at: state === "sent" || state === "paid" ? "2026-11-01T00:00:00.000Z" : null,
        paid_at: state === "paid" ? "2026-12-01T00:00:00.000Z" : null,
        voided_at: state === "void" ? "2026-12-02T00:00:00.000Z" : null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makePayment(tenantId, invoiceId, amountCents, paidOn) {
    const { error } = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantId,
      invoice_id: invoiceId,
      amount_cents: amountCents,
      paid_on: paidOn,
      method: "bank_transfer",
    });
    assert.equal(error, null, String(error));
  }

  async function tasksCount(tenantId, userId, client = clientA) {
    const snapshot = await getNeedsYouToday(client, tenantId, ENABLED, FEATURES, "UTC", NOW, "USD", userId);
    assert.equal(snapshot.tasks.ok, true, snapshot.tasks.ok ? "" : String(snapshot.tasks.error));
    return snapshot.tasks.ok ? snapshot.tasks.data.count : -1;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    userA = await makeUser(tenantA, "owner-a");
    const otherA = await makeUser(tenantA, "other-a");
    userB = await makeUser(tenantB, "owner-b");
    userC = await makeUser(tenantC, "owner-c");
    clientA = userA.client;
    clientB = userB.client;
    clientC = userC.client;

    await makeTask(tenantA, "Call today one", TODAY, userA.userId);
    await makeTask(tenantA, "Call today two", TODAY, userA.userId);
    await makeTask(tenantA, "Done task today", TODAY, userA.userId, {
      status: "done",
      done_at: "2026-12-16T08:00:00.000Z",
    });
    await makeTask(tenantA, "Task tomorrow", TOMORROW, userA.userId);
    await makeTask(tenantA, "Task yesterday", "2026-12-15", userA.userId);
    const snoozed = await makeTask(tenantA, "Task snoozed today", TODAY, userA.userId);
    const moved = await snoozeTask(service, tenantA, snoozed, TOMORROW);
    assert.equal(moved.ok, true, moved.ok ? "" : String(moved.error));
    await makeTask(tenantA, "Teammate task today", TODAY, otherA.userId);
    await makeTask(tenantA, "Unowned task today", TODAY, null);
    await makeTask(tenantB, "Other business task today", TODAY, userB.userId);

    contactA = await makeContact(tenantA, "Today Client A");
    contactB = await makeContact(tenantB, "Today Client B");
    serviceA = await makeService(tenantA, "Today Service A");
    serviceB = await makeService(tenantB, "Today Service B");

    visitToday1 = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Today booked",
      "2026-12-16T09:00:00.000Z",
      "booked",
    );
    visitToday2 = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Today confirmed",
      "2026-12-16T15:00:00.000Z",
      "confirmed",
    );
    visitCancelled = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Today cancelled",
      "2026-12-16T11:00:00.000Z",
      "cancelled",
    );
    visitTest = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Today test",
      "2026-12-16T12:00:00.000Z",
      "booked",
      { is_test: true },
    );
    visitArchived = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Today archived",
      "2026-12-16T13:00:00.000Z",
      "booked",
      { deleted_at: "2026-12-10T00:00:00.000Z" },
    );
    visitTomorrow = await makeVisit(
      tenantA,
      contactA,
      serviceA,
      "Tomorrow visit",
      "2026-12-17T09:00:00.000Z",
      "booked",
    );
    visitB = await makeVisit(
      tenantB,
      contactB,
      serviceB,
      "Other business today",
      "2026-12-16T10:00:00.000Z",
      "booked",
    );

    invoice1 = await makeInvoice(tenantA, `TODAYROW-1-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-01",
      totalCents: 30000,
    });
    await makePayment(tenantA, invoice1, 5000, "2026-12-05");
    invoice2 = await makeInvoice(tenantA, `TODAYROW-2-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-10",
      totalCents: 12000,
    });
    invoiceDueToday = await makeInvoice(tenantA, `TODAYROW-3-${stamp}`, {
      contactId: contactA,
      dueDate: TODAY,
      totalCents: 9000,
    });
    invoicePaidOff = await makeInvoice(tenantA, `TODAYROW-4-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-01",
      totalCents: 7000,
    });
    await makePayment(tenantA, invoicePaidOff, 7000, "2026-12-05");
    invoiceDraft = await makeInvoice(tenantA, `TODAYROW-5-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-01",
      totalCents: 50000,
      state: "draft",
    });
    invoiceVoid = await makeInvoice(tenantA, `TODAYROW-6-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-01",
      totalCents: 50000,
      state: "void",
    });
    invoicePaid = await makeInvoice(tenantA, `TODAYROW-7-${stamp}`, {
      contactId: contactA,
      dueDate: "2026-12-01",
      totalCents: 50000,
      state: "paid",
    });
    invoiceB = await makeInvoice(tenantB, `TODAYROW-B-${stamp}`, {
      contactId: contactB,
      dueDate: "2026-12-01",
      totalCents: 60000,
    });
    await makePayment(tenantB, invoiceB, 10000, "2026-12-05");
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("Today counts open tasks for the signed-in owner, visits today and past-due invoices still owed", async () => {
    const snapshot = await getNeedsYouToday(
      clientA,
      tenantA,
      ENABLED,
      FEATURES,
      "UTC",
      NOW,
      "USD",
      userA.userId,
    );
    assert.equal(snapshot.tasks.ok, true, snapshot.tasks.ok ? "" : String(snapshot.tasks.error));
    assert.equal(snapshot.visits.ok, true, snapshot.visits.ok ? "" : String(snapshot.visits.error));
    assert.equal(snapshot.overdue.ok, true, snapshot.overdue.ok ? "" : String(snapshot.overdue.error));
    if (!snapshot.tasks.ok || !snapshot.visits.ok || !snapshot.overdue.ok) return;

    assert.equal(snapshot.tasks.data.count, 2, "done, snoozed, undated, teammate, unowned and foreign tasks are left out");
    assert.equal(snapshot.visits.data.todayCount, 2, "cancelled, test, archived and other-day visits are left out");
    assert.deepEqual(
      snapshot.visits.data.today.map((item) => item.id),
      [visitToday1, visitToday2],
    );
    for (const excluded of [visitCancelled, visitTest, visitArchived, visitTomorrow, visitB]) {
      assert.equal(snapshot.visits.data.today.some((item) => item.id === excluded), false);
    }
    assert.equal(snapshot.overdue.data.count, 2, "draft, paid, void and paid-off invoices are left out");
    assert.equal(snapshot.overdue.data.totalCents, 37000);
    assert.deepEqual(
      snapshot.overdue.data.items.map((item) => item.id),
      [invoice1, invoice2],
    );
    for (const excluded of [invoiceDueToday, invoicePaidOff, invoiceDraft, invoiceVoid, invoicePaid, invoiceB]) {
      assert.equal(snapshot.overdue.data.items.some((item) => item.id === excluded), false);
    }
  });

  test("snoozing a task due today removes it from the count", async () => {
    const before = await tasksCount(tenantA, userA.userId);
    const id = await makeTask(tenantA, "Snooze from today", TODAY, userA.userId);
    assert.equal(await tasksCount(tenantA, userA.userId), before + 1);
    const moved = await snoozeTask(service, tenantA, id, TOMORROW);
    assert.equal(moved.ok, true, moved.ok ? "" : String(moved.error));
    assert.equal(await tasksCount(tenantA, userA.userId), before);
  });

  test("another business counts only its own tasks, visits and invoices", async () => {
    const snapshot = await getNeedsYouToday(
      clientB,
      tenantB,
      ENABLED,
      FEATURES,
      "UTC",
      NOW,
      "USD",
      userB.userId,
    );
    assert.equal(snapshot.tasks.ok, true);
    assert.equal(snapshot.visits.ok, true);
    assert.equal(snapshot.overdue.ok, true);
    if (!snapshot.tasks.ok || !snapshot.visits.ok || !snapshot.overdue.ok) return;
    assert.equal(snapshot.tasks.data.count, 1);
    assert.equal(snapshot.visits.data.todayCount, 1);
    assert.equal(snapshot.visits.data.today[0].id, visitB);
    assert.equal(snapshot.visits.data.today[0].title, "Today Client B");
    assert.equal(snapshot.overdue.data.count, 1);
    assert.equal(snapshot.overdue.data.totalCents, 50000);
    assert.equal(snapshot.overdue.data.items[0].id, invoiceB);
    assert.equal(snapshot.overdue.data.items.some((item) => item.id === invoice1), false);
  });

  test("an empty business returns zero counts and the row renders the three plain lines", async () => {
    const snapshot = await getNeedsYouToday(
      clientC,
      tenantC,
      ENABLED,
      FEATURES,
      "UTC",
      NOW,
      "USD",
      userC.userId,
    );
    assert.equal(snapshot.tasks.ok, true);
    assert.equal(snapshot.visits.ok, true);
    assert.equal(snapshot.overdue.ok, true);
    if (!snapshot.tasks.ok || !snapshot.visits.ok || !snapshot.overdue.ok) return;
    assert.equal(snapshot.tasks.data.count, 0);
    assert.equal(snapshot.visits.data.todayCount, 0);
    assert.equal(snapshot.overdue.data.count, 0);

    const html = renderToStaticMarkup(
      createElement(DashboardTodayRow, {
        items: [
          { key: "tasks", href: "/follow-ups?owner=me", count: snapshot.tasks.data.count },
          { key: "visits", href: "/visits", count: snapshot.visits.data.todayCount },
          { key: "invoices", href: "/invoices?state=sent", count: snapshot.overdue.data.count },
        ],
      }),
    );
    assert.ok(html.includes("No tasks due today."));
    assert.ok(html.includes("No visits booked for today."));
    assert.ok(html.includes("No invoice is overdue."));
    assert.equal(html.includes("<a "), false);
  });
}
