import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import { parseCsv } from "../lib/utils/csv.ts";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const {
  INVOICE_LIST_EMPTY,
  INVOICE_STRIP,
  buildInvoiceStripSummary,
  invoiceCountWords,
  invoiceListHref,
  invoiceStripDraftBillLines,
  invoiceStripEmptyLine,
  invoiceStripHref,
  invoiceStripLabel,
  invoiceStripMoneyValues,
  invoiceStripWindow,
  isInvoiceStripFilter,
} = await import("@/lib/invoice-list");
const { getInvoicesStripSummary } = await import("@/lib/db/invoices-summary");
const { listCustomerInvoices, listCustomerInvoicesForExport } = await import("@/lib/db/customer-invoices");
const { readListExport } = await import("@/lib/db/list-export");
const { InvoicesListSummary } = await import("@/components/client/invoices/InvoicesListSummary");

const TODAY = "2026-12-24";
const TIME_ZONE = "Asia/Manila";

function rowsOf(result) {
  assert.equal(result.ok, true, result.ok ? "" : `${result.error.code}: ${result.error.message}`);
  assert.equal(result.data.csv.startsWith("\uFEFF"), true);
  return parseCsv(result.data.csv.slice(1));
}

test("the business month and today follow the business time zone", () => {
  const manila = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date("2026-12-31T16:30:00.000Z"));
  assert.equal(manila, "2027-01-01", "16:30 UTC is already the next day in Manila");
  assert.equal(new Date("2026-12-31T16:30:00.000Z").toISOString().slice(0, 10), "2026-12-31");

  const january = invoiceStripWindow(manila, "Asia/Manila");
  assert.equal(january.today, "2027-01-01");
  assert.equal(january.month, "2027-01");
  assert.equal(january.monthStart, "2027-01-01");
  assert.equal(january.nextMonthStart, "2027-02-01");
  assert.equal(january.paidMonthEnd, "2027-01-31");
  assert.equal(january.startIso, "2026-12-31T16:00:00.000Z");
  assert.equal(january.endIso, "2027-01-31T16:00:00.000Z");

  const decemberUtc = invoiceStripWindow("2026-12-31", "UTC");
  assert.equal(decemberUtc.monthStart, "2026-12-01");
  assert.equal(decemberUtc.nextMonthStart, "2027-01-01");
  assert.equal(decemberUtc.paidMonthEnd, "2026-12-31");
  assert.equal(invoiceStripWindow("not-a-day", "UTC").monthStart, "1970-01-01");
});

test("the strip helper keeps labels, zero numbers, per-currency money and filters", () => {
  assert.deepEqual(INVOICE_STRIP.map((item) => item.label), [
    "Waiting for payment",
    "Overdue",
    "Paid this month",
    "Drafts",
  ]);
  assert.equal(isInvoiceStripFilter("overdue"), true);
  assert.equal(isInvoiceStripFilter("paid"), false);
  assert.equal(invoiceStripLabel("paid-month"), "Paid this month");
  assert.equal(invoiceStripEmptyLine("drafts"), INVOICE_LIST_EMPTY.drafts);
  assert.equal(invoiceStripHref({ filter: "overdue", active: false }), "/invoices?filter=overdue");
  assert.equal(invoiceStripHref({ filter: "overdue", active: true }), "/invoices");
  assert.equal(
    invoiceStripHref({
      filter: "waiting",
      active: false,
      query: "ana",
      companyId: "company-1",
      contactId: "contact-1",
    }),
    "/invoices?q=ana&company=company-1&contact=contact-1&filter=waiting",
  );
  assert.equal(invoiceListHref({ filter: "waiting" }), "/invoices?filter=waiting");
  assert.equal(
    invoiceListHref({ state: "sent", range: "this-month", filter: "unpaid" }),
    "/invoices?state=sent&range=this-month&filter=unpaid",
  );
  assert.equal(invoiceCountWords(0), "0 invoices");
  assert.equal(invoiceCountWords(1), "1 invoice");
  assert.equal(invoiceCountWords(4), "4 invoices");

  const zero = buildInvoiceStripSummary({
    waiting: { count: "0", totals: [] },
    overdue: { count: 0, totals: [] },
    paidMonth: { totals: [] },
    drafts: { count: "0", totals: [] },
  });
  assert.equal(zero.waitingCount, 0);
  assert.equal(zero.overdueCount, 0);
  assert.equal(zero.draftCount, 0);
  assert.deepEqual(zero.waitingTotals, []);
  assert.deepEqual(invoiceStripMoneyValues(zero.waitingTotals, "USD"), ["$0.00"]);
  assert.deepEqual(invoiceStripDraftBillLines(zero.draftTotals, "USD"), ["Would bill $0.00"]);

  const filled = buildInvoiceStripSummary({
    waiting: {
      count: "3",
      totals: [
        { currency: "usd", cents: "13000" },
        { currency: "EUR", cents: 6000 },
      ],
    },
    overdue: { count: 2, totals: [{ currency: "EUR", cents: 6000 }, { currency: "USD", cents: 8000 }] },
    paidMonth: { totals: [{ currency: "EUR", cents: 3000 }, { currency: "USD", cents: 19000 }] },
    drafts: { count: 2, totals: [{ currency: "EUR", cents: 2500 }, { currency: "USD", cents: 4000 }] },
  });
  assert.deepEqual(filled.waitingTotals, [
    { currency: "EUR", cents: 6000 },
    { currency: "USD", cents: 13000 },
  ]);
  assert.deepEqual(invoiceStripMoneyValues(filled.waitingTotals, "USD"), ["€60.00", "$130.00"]);
  assert.deepEqual(invoiceStripDraftBillLines(filled.draftTotals, "USD"), [
    "Would bill €25.00",
    "Would bill $40.00",
  ]);
});

test("the strip renders four pressable tiles, zero numbers and the active filter", () => {
  const zero = buildInvoiceStripSummary({});
  const html = renderToStaticMarkup(
    createElement(InvoicesListSummary, { summary: zero, currency: "USD", activeFilter: "overdue" }),
  );
  for (const label of ["Waiting for payment", "Overdue", "Paid this month", "Drafts"]) {
    assert.ok(html.includes(label), label);
  }
  assert.ok(html.includes("0 invoices"));
  assert.ok(html.includes("$0.00"));
  assert.ok(html.includes("Would bill $0.00"));
  assert.ok(html.includes('href="/invoices?filter=waiting"'));
  assert.ok(html.includes('href="/invoices?filter=paid-month"'));
  assert.ok(html.includes('href="/invoices?filter=drafts"'));
  assert.ok(html.includes('href="/invoices"'));
  assert.ok(html.includes('aria-current="true"'));
  assert.ok(html.includes("min-h-11"));
  assert.ok(html.includes("rounded-control"));
  assert.equal(html.toLowerCase().includes("shadow"), false);

  const component = readFileSync("components/client/invoices/InvoicesListSummary.tsx", "utf8");
  assert.equal(component.includes("shadow"), false);
});

test("the page, export and migration wire the strip, Showing line and filters", () => {
  const page = readFileSync("app/(client)/invoices/page.tsx", "utf8");
  assert.match(page, /getInvoicesStripSummary\(supabase, tenant\.id, \{ today, timeZone \}\)/);
  assert.match(page, /isInvoiceStripFilter\(params\.filter\)/);
  assert.match(page, /<InvoicesListSummary/);
  assert.match(page, /activeFilter=\{stripFilter\}/);
  assert.match(page, /Showing: <span className="font-semibold">\{stripLabel\}<\/span>/);
  assert.match(page, /clear the filter/);
  assert.match(page, /overdueBefore: lateWindow/);
  assert.match(page, /lateWindow\.dueBefore/);
  assert.match(page, /dueFrom: lateWindow\?\.dueFrom/);
  assert.match(page, /stripFilter === "overdue"\s*\n\s*\? today/);
  assert.match(page, /filter: listFilter/);
  assert.match(page, /getInvoiceLateBandSummary\(supabase, tenant\.id, lateFilter, \{ today \}\)/);
  assert.match(page, /invoiceLateSummaryWords\(/);
  assert.match(page, /lateSummary\.data\.count > 0 && !companyId && !contactId && !searching/);

  assert.match(page, /<InvoiceRecordPaymentButton/);
  assert.match(page, /variant="row"/);
  assert.match(page, /canWrite && invoice\.state === "sent" && invoice\.owedCents > 0/);

  const exportReader = readFileSync("lib/db/list-export.ts", "utf8");
  assert.match(exportReader, /isInvoiceStripFilter\(params\.filter\)/);
  assert.match(exportReader, /parseInvoiceLateFilter\(params\.filter\)/);
  assert.match(exportReader, /lateFilter \? invoiceLateCsvFileName\(lateFilter\) : `invoices-\$\{today\}\.csv`/);
  assert.match(exportReader, /dueFrom: lateWindow\?\.dueFrom/);
  assert.match(exportReader, /overdueBefore: lateWindow/);
  assert.match(exportReader, /\|\| lateFilter\s*\n\s*\? true/);
  assert.match(exportReader, /\n\s*: stripFilter === "overdue"\s*\n\s*\? today\s*\n\s*: undefined/,);
  assert.match(exportReader, /stripFilter === "paid-month"/);
  assert.match(exportReader, /sentWithBalance:/);

  const migration = readFileSync(
    "supabase/migrations/20261223360000_invoices_strip_summary.sql",
    "utf8",
  );
  assert.match(migration, /create or replace function public\.invoices_strip_summary/);
  assert.match(migration, /security invoker/);
  assert.match(migration, /i\.tenant_id = p_tenant/);
  assert.match(migration, /i\.state = 'sent'/);
  assert.match(migration, /i\.state = 'draft'/);
  assert.match(migration, /greatest\(i\.total_cents - coalesce\(paid\.paid_cents, 0\), 0\)/);
  assert.match(migration, /due_date < p_today/);
  assert.match(migration, /p\.paid_on >= p_month_start/);
  assert.match(migration, /p\.paid_on < p_next_month_start/);
  assert.match(migration, /drop function if exists public\.customer_invoices_sent_owed_page\(uuid, integer, integer, uuid\)/);
  assert.match(migration, /p_due_before date default null/);
  assert.match(migration, /and \(p_due_before is null or i\.due_date < p_due_before\)/);
  assert.match(migration, /grant execute on function public\.invoices_strip_summary/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
});

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP invoice strip database tests: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  let sequence = 0;

  async function makeTenant(label, timezone = TIME_ZONE, currency = "USD") {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Invoice strip QA ${label} ${stamp}`,
        slug: `invoice-strip-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone,
        currency_code: currency,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function addInvoice(tenantId, input) {
    sequence += 1;
    const state = input.state ?? "sent";
    const number = `INV-IS-${stamp}-${sequence}`;
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        issue_date: input.issueDate ?? "2026-12-01",
        due_date: input.dueDate ?? "2026-12-24",
        currency: input.currency ?? "USD",
        state,
        total_cents: input.totalCents,
        sent_at: state === "draft" ? null : "2026-12-01T02:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return { id: data.id, number };
  }

  async function addPayment(tenantId, invoiceId, amountCents, paidOn) {
    sequence += 1;
    const { error } = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantId,
      invoice_id: invoiceId,
      amount_cents: amountCents,
      paid_on: paidOn,
      method: "cash",
    });
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    const migration = readFileSync(
      "supabase/migrations/20261223360000_invoices_strip_summary.sql",
      "utf8",
    );
    await db.unsafe(migration);
    await db.unsafe(migration);
    await db.unsafe("notify pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }, 90_000);

  afterAll(async () => {
    for (const tenantId of tenants) {
      await db`delete from public.audit_log where tenant_id = ${tenantId}`;
      await service.from("tenants").delete().eq("id", tenantId);
    }
    await db.close();
  });

  test("totals, per-currency money, overdue boundary, filters and export match the database", async () => {
    const tenant = await makeTenant("totals");
    const other = await makeTenant("other", "UTC");

    const overdueUsd = await addInvoice(tenant, {
      totalCents: 10000,
      dueDate: "2026-12-23",
      currency: "USD",
    });
    await addPayment(tenant, overdueUsd.id, 2000, "2026-12-10");
    const dueTodayUsd = await addInvoice(tenant, {
      totalCents: 5000,
      dueDate: "2026-12-24",
      currency: "USD",
    });
    const overdueEur = await addInvoice(tenant, {
      totalCents: 7000,
      dueDate: "2026-12-20",
      currency: "EUR",
    });
    await addPayment(tenant, overdueEur.id, 1000, "2026-11-30");
    const paidEur = await addInvoice(tenant, {
      state: "paid",
      totalCents: 3000,
      dueDate: "2026-12-15",
      currency: "EUR",
    });
    await addPayment(tenant, paidEur.id, 3000, "2026-12-01");
    const paidUsd = await addInvoice(tenant, {
      state: "paid",
      totalCents: 15000,
      dueDate: "2026-12-18",
      currency: "USD",
    });
    await addPayment(tenant, paidUsd.id, 15000, "2026-12-15");
    const settledSent = await addInvoice(tenant, {
      totalCents: 2000,
      dueDate: "2026-12-01",
      currency: "USD",
    });
    await addPayment(tenant, settledSent.id, 2000, "2026-12-02");
    await addInvoice(tenant, {
      state: "draft",
      totalCents: 4000,
      dueDate: "2026-12-30",
      currency: "USD",
    });
    await addInvoice(tenant, {
      state: "draft",
      totalCents: 2500,
      dueDate: "2026-12-30",
      currency: "EUR",
    });
    await addInvoice(tenant, {
      state: "void",
      totalCents: 9000,
      dueDate: "2026-12-01",
      currency: "USD",
    });
    await addInvoice(other, {
      totalCents: 8000,
      dueDate: "2026-12-01",
      currency: "USD",
    });

    const summary = await getInvoicesStripSummary(service, tenant, {
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(summary.ok, true, summary.ok ? "" : summary.error.message);
    if (!summary.ok) return;
    assert.equal(summary.data.waitingCount, 3);
    assert.deepEqual(summary.data.waitingTotals, [
      { currency: "EUR", cents: 6000 },
      { currency: "USD", cents: 13000 },
    ]);
    assert.equal(summary.data.overdueCount, 2);
    assert.deepEqual(summary.data.overdueTotals, [
      { currency: "EUR", cents: 6000 },
      { currency: "USD", cents: 8000 },
    ]);
    assert.deepEqual(summary.data.paidMonthTotals, [
      { currency: "EUR", cents: 3000 },
      { currency: "USD", cents: 19000 },
    ]);
    assert.equal(summary.data.draftCount, 2);
    assert.deepEqual(summary.data.draftTotals, [
      { currency: "EUR", cents: 2500 },
      { currency: "USD", cents: 4000 },
    ]);

    const waiting = await listCustomerInvoices(service, tenant, TODAY, { sentWithBalance: true });
    assert.equal(waiting.ok, true, waiting.ok ? "" : waiting.error.message);
    if (waiting.ok) {
      assert.equal(waiting.data.total, 3);
      assert.deepEqual(waiting.data.rows.map((row) => row.id).sort(), [
        overdueUsd.id,
        dueTodayUsd.id,
        overdueEur.id,
      ].sort());
    }

    const overdue = await listCustomerInvoices(service, tenant, TODAY, {
      sentWithBalance: true,
      overdueBefore: TODAY,
    });
    assert.equal(overdue.ok, true, overdue.ok ? "" : overdue.error.message);
    if (overdue.ok) {
      assert.equal(overdue.data.total, 2, "an invoice due today is not overdue");
      assert.deepEqual(overdue.data.rows.map((row) => row.id).sort(), [overdueUsd.id, overdueEur.id].sort());
    }

    const nextDay = await listCustomerInvoices(service, tenant, TODAY, {
      sentWithBalance: true,
      overdueBefore: "2026-12-25",
    });
    assert.equal(nextDay.ok, true, nextDay.ok ? "" : nextDay.error.message);
    if (nextDay.ok) assert.equal(nextDay.data.total, 3, "the day after the due day makes it overdue");

    const paidMonth = await listCustomerInvoices(service, tenant, TODAY, {
      paymentRange: { from: "2026-12-01", to: "2026-12-31" },
    });
    assert.equal(paidMonth.ok, true, paidMonth.ok ? "" : paidMonth.error.message);
    if (paidMonth.ok) {
      assert.equal(paidMonth.data.total, 4);
      assert.deepEqual(paidMonth.data.rows.map((row) => row.id).sort(), [
        overdueUsd.id,
        paidEur.id,
        paidUsd.id,
        settledSent.id,
      ].sort());
    }

    const drafts = await listCustomerInvoices(service, tenant, TODAY, { state: "draft" });
    assert.equal(drafts.ok, true, drafts.ok ? "" : drafts.error.message);
    if (drafts.ok) assert.equal(drafts.data.total, 2);

    const visibleOverdue = await listCustomerInvoicesForExport(service, tenant, TODAY, {
      sentWithBalance: true,
      overdueBefore: TODAY,
    });
    assert.equal(visibleOverdue.ok, true, visibleOverdue.ok ? "" : visibleOverdue.error.message);
    const now = new Date("2026-12-24T04:00:00.000Z");
    const exportedOverdue = rowsOf(
      await readListExport(
        service,
        { id: tenant, timezone: TIME_ZONE, currency_code: "USD" },
        { kind: "invoices", filter: "overdue" },
        { now },
      ),
    );
    assert.equal(exportedOverdue.length - 1, visibleOverdue.ok ? visibleOverdue.data.length : -1);
    assert.deepEqual(exportedOverdue.slice(1).map((row) => row[0]).sort(), [
      overdueUsd.number,
      overdueEur.number,
    ].sort());
    assert.equal(exportedOverdue.some((row) => row[0] === dueTodayUsd.number), false);

    const exportedPaid = rowsOf(
      await readListExport(
        service,
        { id: tenant, timezone: TIME_ZONE, currency_code: "USD" },
        { kind: "invoices", filter: "paid-month" },
        { now },
      ),
    );
    assert.deepEqual(exportedPaid.slice(1).map((row) => row[0]).sort(), [
      overdueUsd.number,
      paidEur.number,
      paidUsd.number,
      settledSent.number,
    ].sort());

    const exportedWaiting = rowsOf(
      await readListExport(
        service,
        { id: tenant, timezone: TIME_ZONE, currency_code: "USD" },
        { kind: "invoices", filter: "waiting" },
        { now },
      ),
    );
    assert.deepEqual(exportedWaiting.slice(1).map((row) => row[0]).sort(), [
      overdueUsd.number,
      dueTodayUsd.number,
      overdueEur.number,
    ].sort());

    const exportedDrafts = rowsOf(
      await readListExport(
        service,
        { id: tenant, timezone: TIME_ZONE, currency_code: "USD" },
        { kind: "invoices", filter: "drafts" },
        { now },
      ),
    );
    assert.equal(exportedDrafts.length - 1, 2);

    const empty = await makeTenant("empty");
    const emptySummary = await getInvoicesStripSummary(service, empty, {
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(emptySummary.ok, true, emptySummary.ok ? "" : emptySummary.error.message);
    if (emptySummary.ok) {
      assert.equal(emptySummary.data.waitingCount, 0);
      assert.equal(emptySummary.data.overdueCount, 0);
      assert.equal(emptySummary.data.draftCount, 0);
      assert.deepEqual(emptySummary.data.waitingTotals, []);
      assert.deepEqual(emptySummary.data.overdueTotals, []);
      assert.deepEqual(emptySummary.data.paidMonthTotals, []);
      assert.deepEqual(emptySummary.data.draftTotals, []);
    }
  });

  test("the overdue and paid month boundaries follow the business time zone", async () => {
    const tenant = await makeTenant("tz");
    const manilaToday = new Intl.DateTimeFormat("en-CA", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date("2026-12-31T16:30:00.000Z"));
    assert.equal(manilaToday, "2027-01-01");

    const overdue = await addInvoice(tenant, {
      totalCents: 5000,
      issueDate: "2026-12-01",
      dueDate: "2026-12-31",
      currency: "USD",
    });
    await addPayment(tenant, overdue.id, 1000, "2026-12-31");
    const dueToday = await addInvoice(tenant, {
      totalCents: 7000,
      issueDate: "2027-01-01",
      dueDate: "2027-01-01",
      currency: "USD",
    });
    await addPayment(tenant, dueToday.id, 2000, "2027-01-01");

    const manila = await getInvoicesStripSummary(service, tenant, {
      today: manilaToday,
      timeZone: TIME_ZONE,
    });
    assert.equal(manila.ok, true, manila.ok ? "" : manila.error.message);
    if (!manila.ok) return;
    assert.equal(manila.data.waitingCount, 2);
    assert.deepEqual(manila.data.waitingTotals, [{ currency: "USD", cents: 9000 }]);
    assert.equal(manila.data.overdueCount, 1, "31 Dec is overdue on 1 Jan in Manila");
    assert.deepEqual(manila.data.overdueTotals, [{ currency: "USD", cents: 4000 }]);
    assert.deepEqual(manila.data.paidMonthTotals, [{ currency: "USD", cents: 2000 }]);

    const utc = await getInvoicesStripSummary(service, tenant, {
      today: "2026-12-31",
      timeZone: "UTC",
    });
    assert.equal(utc.ok, true, utc.ok ? "" : utc.error.message);
    if (!utc.ok) return;
    assert.equal(utc.data.overdueCount, 0, "31 Dec is not overdue on 31 Dec in UTC");
    assert.deepEqual(utc.data.overdueTotals, []);
    assert.deepEqual(utc.data.paidMonthTotals, [{ currency: "USD", cents: 1000 }]);
  });
}
