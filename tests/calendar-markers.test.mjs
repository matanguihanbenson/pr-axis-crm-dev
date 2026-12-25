import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import {
  CALENDAR_MARKER_COPY,
  CALENDAR_MARKER_LIMIT,
  buildCalendarMarkers,
  calendarMarkerOptions,
  calendarMarkerSlice,
} from "@/lib/calendar-markers";

const BASE = {
  from: "2026-12-01",
  to: "2026-12-31",
  today: "2026-12-20",
  currency: "PHP",
  canSeeMoney: true,
  includeInvoices: true,
  includeQuotes: true,
  includeProjects: true,
  includeExpenses: true,
};

const INVOICES = [
  {
    id: "inv-part",
    number: "INV-100",
    due_date: "2026-12-15",
    state: "sent",
    total_cents: 3_000_000,
    payments: [{ amount_cents: 500_000 }],
  },
  {
    id: "inv-paid",
    number: "INV-101",
    due_date: "2026-12-15",
    state: "sent",
    total_cents: 100_000,
    payments: [{ amount_cents: 100_000 }],
  },
  {
    id: "inv-draft",
    number: "INV-102",
    due_date: "2026-12-15",
    state: "draft",
    total_cents: 999_000,
    payments: [],
  },
  {
    id: "inv-void",
    number: "INV-103",
    due_date: "2026-12-15",
    state: "void",
    total_cents: 999_000,
    payments: [],
  },
];

const QUOTES = [
  {
    id: "q-sent",
    number: "Q-100",
    title: "Kitchen refresh",
    status: "sent",
    valid_until: "2026-12-16",
    lines: [{ quantity: 2, unit_price_cents: 100_000 }],
  },
  {
    id: "q-accepted",
    number: "Q-101",
    title: "Accepted work",
    status: "accepted",
    valid_until: "2026-12-16",
    lines: [{ quantity: 1, unit_price_cents: 900_000 }],
  },
  {
    id: "q-draft",
    number: "Q-102",
    title: "Draft work",
    status: "draft",
    valid_until: "2026-12-16",
    lines: [{ quantity: 1, unit_price_cents: 150_000 }],
  },
];

const PROJECTS = [
  { id: "p-1", name: "Kitchen website", due_date: "2026-12-17", value_cents: 5_000_000 },
  { id: "p-2", name: "No value project", due_date: "2026-12-17", value_cents: null },
];

const EXPENSES = [
  {
    id: "e-active",
    paid_to: "Host Co",
    amount_cents: 250_000,
    repeat_rule: "monthly",
    repeat_anchor: "2026-11-18",
    repeat_index: 0,
    repeat_stopped_at: null,
    repeat_source_id: null,
    spent_on: "2026-11-18",
  },
  {
    id: "e-stopped",
    paid_to: "Stopped Co",
    amount_cents: 100_000,
    repeat_rule: "monthly",
    repeat_anchor: "2026-11-18",
    repeat_index: 0,
    repeat_stopped_at: "2026-12-01T00:00:00.000Z",
    repeat_source_id: null,
    spent_on: "2026-11-18",
  },
  {
    id: "e-copy",
    paid_to: "Copy Co",
    amount_cents: 100_000,
    repeat_rule: "none",
    repeat_anchor: null,
    repeat_index: 0,
    repeat_stopped_at: null,
    repeat_source_id: "e-active",
    spent_on: "2026-11-18",
  },
];

test("the four calendar marker kinds carry labels, amounts, links and overdue wording", () => {
  const markers = buildCalendarMarkers({
    ...BASE,
    invoices: INVOICES,
    quotes: QUOTES,
    projects: PROJECTS,
    expenses: EXPENSES,
  });

  const kinds = markers.map((marker) => marker.kind);
  assert.deepEqual(kinds, ["invoice", "quote", "quote", "project", "project", "expense"]);

  const invoice = markers.find((marker) => marker.id === "invoice:inv-part");
  assert.equal(invoice.label, CALENDAR_MARKER_COPY.invoiceDue);
  assert.equal(invoice.detail, "INV-100");
  assert.equal(invoice.amountWords, "₱25,000");
  assert.equal(invoice.overdueWords, "Overdue by 5 days");
  assert.equal(invoice.href, "/invoices/inv-part");
  assert.ok(!markers.some((marker) => marker.id === "invoice:inv-paid"));
  assert.ok(!markers.some((marker) => marker.id === "invoice:inv-draft"));
  assert.ok(!markers.some((marker) => marker.id === "invoice:inv-void"));

  const quote = markers.find((marker) => marker.id === "quote:q-sent");
  assert.equal(quote.label, CALENDAR_MARKER_COPY.quoteExpires);
  assert.equal(quote.amountWords, "₱2,000");
  assert.equal(quote.detail, "Q-100: Kitchen refresh");
  assert.equal(quote.href, "/quotes/q-sent");
  assert.ok(!markers.some((marker) => marker.id === "quote:q-accepted"));
  assert.equal(markers.find((marker) => marker.id === "quote:q-draft").amountWords, "₱1,500");

  const project = markers.find((marker) => marker.id === "project:p-1");
  assert.equal(project.label, CALENDAR_MARKER_COPY.projectDue);
  assert.equal(project.amountWords, "₱50,000");
  assert.equal(project.href, "/projects/p-1");
  assert.equal(
    markers.find((marker) => marker.id === "project:p-2").amountWords,
    "No value",
  );

  const expense = markers.find((marker) => marker.id === "expense:e-active");
  assert.equal(expense.label, CALENDAR_MARKER_COPY.repeatExpense);
  assert.equal(expense.day, "2026-12-18");
  assert.equal(expense.amountWords, "₱2,500");
  assert.equal(expense.href, "/expenses?expense=e-active");
  assert.ok(!markers.some((marker) => marker.id === "expense:e-stopped"));
  assert.ok(!markers.some((marker) => marker.id === "expense:e-copy"));
});

test("a day shows at most three markers and one more line opens the rest", () => {
  const markers = buildCalendarMarkers({
    ...BASE,
    invoices: INVOICES,
    quotes: QUOTES,
    projects: PROJECTS,
    expenses: EXPENSES,
  });
  const base = markers.find((marker) => marker.kind === "invoice");
  const five = Array.from({ length: 5 }, (_, index) => ({
    ...base,
    id: `invoice:extra-${index}`,
    href: `/invoices/extra-${index}`,
  }));
  const slice = calendarMarkerSlice(five);
  assert.equal(CALENDAR_MARKER_LIMIT, 3);
  assert.equal(slice.shown.length, 3);
  assert.equal(slice.extra, 2);
  assert.equal(slice.moreLabel, "+2 more");
  assert.equal(calendarMarkerSlice(five.slice(0, 4)).moreLabel, "+1 more");
  assert.equal(calendarMarkerSlice(five.slice(0, 3)).moreLabel, null);
});

test("a person who cannot see money sees project dates and no money markers", () => {
  const markers = buildCalendarMarkers({
    ...BASE,
    canSeeMoney: false,
    invoices: INVOICES,
    quotes: QUOTES,
    projects: PROJECTS,
    expenses: EXPENSES,
  });
  assert.deepEqual(
    markers.map((marker) => marker.kind),
    ["project", "project"],
  );
  for (const marker of markers) {
    assert.equal(marker.amountCents, null);
    assert.equal(marker.amountWords, null);
  }
  assert.ok(!markers.some((marker) => marker.kind === "invoice"));
  assert.ok(!markers.some((marker) => marker.kind === "quote"));
  assert.ok(!markers.some((marker) => marker.kind === "expense"));
});

test("marker options follow the enabled features and never leave a dead route", () => {
  const none = calendarMarkerOptions({
    canSeeMoney: true,
    currency: "PHP",
    enabledFeatures: [],
  });
  assert.deepEqual(none, {
    canSeeMoney: true,
    currency: "PHP",
    includeInvoices: false,
    includeQuotes: false,
    includeProjects: false,
    includeExpenses: false,
  });
  const all = calendarMarkerOptions({
    canSeeMoney: true,
    currency: "PHP",
    enabledFeatures: ["core_crm:quotes", "core_crm:projects", "expenses:expenses"],
  });
  assert.equal(all.includeInvoices, true);
  assert.equal(all.includeQuotes, true);
  assert.equal(all.includeProjects, true);
  assert.equal(all.includeExpenses, true);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP calendar marker database gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
const { getCalendarMonthData } = await import("@/lib/db/calendar-month");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

let tenantA;
let tenantB;
const fixture = {};

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Calendar Markers QA ${label} ${stamp}`,
      slug: `calendar-markers-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "6" : "7"}`,
      timezone: "UTC",
      currency_code: "PHP",
      a2p_status: "not_required",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeContact(tenantId, name, suffix) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-5)}${suffix}`,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      booked: true,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function seed(tenantId, label) {
  const contactId = await makeContact(tenantId, `Marker Person ${label}`, label === "a" ? "1" : "2");
  const appointment = await service.from("appointments").insert({
    tenant_id: tenantId,
    contact_id: contactId,
    title: `Booking ${label}`,
    starts_at: "2026-12-15T10:00:00.000Z",
    ends_at: "2026-12-15T10:30:00.000Z",
    status: "confirmed",
    is_test: false,
  });
  assert.equal(appointment.error, null, String(appointment.error));

  const invoice = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      number: `INV-CAL-${stamp}-${label}`,
      issue_date: "2026-12-01",
      due_date: "2026-12-15",
      total_cents: 3_000_000,
      currency: "PHP",
      state: "sent",
      sent_at: "2026-12-01T10:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(invoice.error, null, String(invoice.error));
  const payment = await service.from("customer_invoice_payments").insert({
    tenant_id: tenantId,
    invoice_id: invoice.data.id,
    amount_cents: 500_000,
    paid_on: "2026-12-10",
    method: "bank_transfer",
  });
  assert.equal(payment.error, null, String(payment.error));

  const draft = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      number: `INV-CAL-DRAFT-${stamp}-${label}`,
      issue_date: "2026-12-01",
      due_date: "2026-12-15",
      total_cents: 999_000,
      currency: "PHP",
      state: "draft",
    })
    .select("id")
    .single();
  assert.equal(draft.error, null, String(draft.error));

  const quote = await service
    .from("quotes")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title: `Quote ${label}`,
      status: "sent",
      valid_until: "2026-12-16",
      sent_at: "2026-12-05T10:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(quote.error, null, String(quote.error));
  const quoteLine = await service.from("quote_lines").insert({
    quote_id: quote.data.id,
    description: "Work",
    quantity: 2,
    unit_price_cents: 100_000,
    position: 0,
  });
  assert.equal(quoteLine.error, null, String(quoteLine.error));
  const accepted = await service
    .from("quotes")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title: `Accepted ${label}`,
      status: "accepted",
      valid_until: "2026-12-16",
    })
    .select("id")
    .single();
  assert.equal(accepted.error, null, String(accepted.error));

  const project = await service
    .from("projects")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      name: `Project ${label}`,
      due_date: "2026-12-17",
      value_cents: 5_000_000,
      stage: "in_progress",
    })
    .select("id")
    .single();
  assert.equal(project.error, null, String(project.error));

  const expense = await service
    .from("expenses")
    .insert({
      tenant_id: tenantId,
      spent_on: "2026-11-18",
      paid_to: `Host ${label}`,
      amount_cents: 250_000,
      currency: "PHP",
      category: "hosting",
      repeat_rule: "monthly",
      repeat_anchor: "2026-11-18",
      repeat_index: 0,
    })
    .select("id")
    .single();
  assert.equal(expense.error, null, String(expense.error));

  return {
    contactId,
    invoiceId: invoice.data.id,
    draftId: draft.data.id,
    quoteId: quote.data.id,
    acceptedId: accepted.data?.id ?? null,
    projectId: project.data.id,
    expenseId: expense.data.id,
  };
}

beforeAll(async () => {
  [tenantA, tenantB] = await Promise.all([makeTenant("a"), makeTenant("b")]);
  [fixture.a, fixture.b] = await Promise.all([seed(tenantA, "a"), seed(tenantB, "b")]);
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the month reader keeps another business's rows out and shows the four kinds", async () => {
  const result = await getCalendarMonthData(service, tenantA, "2026-12", "2026-12-20", {
    canSeeMoney: true,
    currency: "PHP",
    includeInvoices: true,
    includeQuotes: true,
    includeProjects: true,
    includeExpenses: true,
  });
  assert.equal(result.ok, true);
  const markers = result.data.markers ?? [];
  const ids = markers.map((marker) => marker.id);
  const kinds = markers.map((marker) => marker.kind).sort();
  assert.deepEqual(kinds, ["expense", "invoice", "project", "quote"]);
  assert.ok(ids.includes(`invoice:${fixture.a.invoiceId}`));
  assert.ok(ids.includes(`quote:${fixture.a.quoteId}`));
  assert.ok(ids.includes(`project:${fixture.a.projectId}`));
  assert.ok(ids.includes(`expense:${fixture.a.expenseId}`));
  assert.ok(!ids.includes(`invoice:${fixture.b.invoiceId}`));
  assert.ok(!ids.includes(`quote:${fixture.b.quoteId}`));
  assert.ok(!ids.includes(`project:${fixture.b.projectId}`));
  assert.ok(!ids.includes(`expense:${fixture.b.expenseId}`));
  assert.ok(!ids.includes(`invoice:${fixture.a.draftId}`));
  assert.ok(!ids.includes(`quote:${fixture.a.acceptedId}`));
  assert.equal(result.data.appointments.length, 1);
  assert.equal(result.data.appointments[0].is_test, false);

  const invoice = markers.find((marker) => marker.id === `invoice:${fixture.a.invoiceId}`);
  assert.equal(invoice.amountWords, "₱25,000");
  assert.equal(invoice.overdueWords, "Overdue by 5 days");
  assert.equal(invoice.href, `/invoices/${fixture.a.invoiceId}`);
  const quote = markers.find((marker) => marker.id === `quote:${fixture.a.quoteId}`);
  assert.equal(quote.amountWords, "₱2,000");
  assert.equal(quote.href, `/quotes/${fixture.a.quoteId}`);
  const project = markers.find((marker) => marker.id === `project:${fixture.a.projectId}`);
  assert.equal(project.amountWords, "₱50,000");
  assert.equal(project.href, `/projects/${fixture.a.projectId}`);
  const expense = markers.find((marker) => marker.id === `expense:${fixture.a.expenseId}`);
  assert.equal(expense.day, "2026-12-18");
  assert.equal(expense.amountWords, "₱2,500");
  assert.equal(expense.href, `/expenses?expense=${fixture.a.expenseId}`);
});

test("without money permission the bookings and project date remain and money markers stay hidden", async () => {
  const result = await getCalendarMonthData(service, tenantA, "2026-12", "2026-12-20", {
    canSeeMoney: false,
    currency: "PHP",
    includeInvoices: true,
    includeQuotes: true,
    includeProjects: true,
    includeExpenses: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.appointments.length, 1);
  const markers = result.data.markers ?? [];
  assert.deepEqual(
    markers.map((marker) => marker.kind),
    ["project"],
  );
  assert.equal(markers[0].id, `project:${fixture.a.projectId}`);
  assert.equal(markers[0].amountWords, null);
  assert.ok(!markers.some((marker) => marker.kind === "invoice"));
  assert.ok(!markers.some((marker) => marker.kind === "quote"));
  assert.ok(!markers.some((marker) => marker.kind === "expense"));
});

test("the month action wiring passes the role money rule and saves the month list", async () => {
  const page = await Bun.file("app/(client)/calendar/page.tsx").text();
  const actions = await Bun.file("app/(client)/calendar/actions.ts").text();
  const month = await Bun.file("components/client/AppointmentMonth.tsx").text();
  const panel = await Bun.file("components/client/AppointmentDayPanel.tsx").text();
  const expensesPage = await Bun.file("app/(client)/expenses/page.tsx").text();
  assert.ok(page.includes("canSeeMoney: canSeeMoney(role)"));
  assert.ok(actions.includes("canSeeMoney: canSeeMoney(role)"));
  assert.ok(page.includes("getCalendarMonthData(supabase, tenantId, month, today, markerOptions)"));
  assert.ok(month.includes("calendarMarkerSlice(dayMarkers)"));
  assert.ok(month.includes("markers={markersByDay.get(openDay) ?? []}"));
  assert.ok(panel.includes("<CalendarMarkerItem marker={marker} />"));
  assert.ok(expensesPage.includes("searchParams: Promise<{ page?: string; filter?: string; expense?: string }>"));
  assert.ok(expensesPage.includes("findExpense(supabase, tenant.id, expenseId)"));
  assert.ok(expensesPage.includes("initialExpense={initialExpense}"));

  const reader = await Bun.file("lib/db/calendar-markers.ts").text();
  for (const table of ["customer_invoices", "quotes", "projects", "expenses"]) {
    assert.equal(reader.split(`.from("${table}")`).length - 1, 1, `${table} is read once`);
  }
  assert.ok(reader.includes(".eq(\"tenant_id\", tenantId)"));
  assert.ok(!reader.includes("for ("));
});
