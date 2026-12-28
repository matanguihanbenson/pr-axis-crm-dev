import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  YEAR_PAGE,
  buildYearPageFacts,
  parseYearPageYear,
  yearPageClientLines,
  yearPageFilename,
  yearPageLines,
  yearPageYears,
} = await import("@/lib/year-page");
const { buildYearPagePdf, buildMonthPagePdf } = await import("@/lib/invoice-pdf");

const TODAY = "2026-12-28";

function facts(overrides = {}) {
  return buildYearPageFacts({
    businessName: "Ana Studio",
    yearLabel: "2026",
    currency: "USD",
    payments: [],
    expenses: [],
    owedCents: 0,
    leads: [],
    taxPercent: null,
    madeOn: TODAY,
    categoryLabel: (key) => key,
    ...overrides,
  });
}

test("this year and last year, and a bad year falls back to this one", () => {
  const years = yearPageYears(TODAY);
  assert.deepEqual(
    years.map((year) => year.key),
    ["2026", "2025"],
  );
  assert.equal(years[0].from, "2026-01-01");
  assert.equal(years[0].to, "2026-12-31");
  assert.equal(parseYearPageYear("2025", TODAY).key, "2025");
  assert.equal(parseYearPageYear("1999", TODAY).key, "2026");
  assert.equal(parseYearPageYear(null, TODAY).key, "2026");
});

test("money in, money spent and what is left, in the business currency", () => {
  const year = facts({
    payments: [
      { paidOn: "2026-03-10", amountCents: 300000, currency: "USD", state: "sent", contactId: "a", contactName: "Ana Cruz" },
      { paidOn: "2026-03-20", amountCents: 200000, currency: "USD", state: "paid", contactId: "a", contactName: "Ana Cruz" },
      { paidOn: "2026-07-01", amountCents: 100000, currency: "USD", state: "sent", contactId: "b", contactName: "Ben Reyes" },
      { paidOn: "2026-08-01", amountCents: 90000, currency: "USD", state: "sent", contactId: "c", contactName: "Cara Lim" },
      { paidOn: "2026-09-01", amountCents: 80000, currency: "USD", state: "sent", contactId: "d", contactName: "Dan Lim" },
      { paidOn: "2026-10-01", amountCents: 999999, currency: "EUR", state: "sent", contactId: "e", contactName: "Euro Co" },
      { paidOn: "2026-11-01", amountCents: 50000, currency: "USD", state: "draft", contactId: "f", contactName: "Draft Co" },
    ],
    expenses: [
      { spentOn: "2026-02-01", amountCents: 120000, currency: "USD", category: "software" },
      { spentOn: "2026-02-05", amountCents: 80000, currency: "USD", category: "software" },
      { spentOn: "2026-05-05", amountCents: 40000, currency: "USD", category: "travel" },
    ],
    owedCents: 70000,
    taxPercent: 12,
  });
  assert.equal(year.receivedCents, 770000, "another currency and a draft invoice stay out");
  assert.equal(year.spentCents, 240000);
  assert.equal(year.leftCents, 530000);
  assert.equal(year.taxCents, 92400);
  assert.equal(year.owedCents, 70000);
});

test("the busiest month is the one that took the most money", () => {
  const year = facts({
    payments: [
      { paidOn: "2026-03-10", amountCents: 300000, currency: "USD", state: "sent", contactId: "a", contactName: "A" },
      { paidOn: "2026-03-20", amountCents: 200000, currency: "USD", state: "sent", contactId: "a", contactName: "A" },
      { paidOn: "2026-07-01", amountCents: 400000, currency: "USD", state: "sent", contactId: "b", contactName: "B" },
    ],
  });
  assert.deepEqual(year.busiest, { month: "March", cents: 500000 });
  const lines = yearPageLines(year);
  assert.ok(lines.some((line) => line.value.startsWith("March,")));
});

test("the three biggest paying clients, biggest first", () => {
  const payments = [
    { paidOn: "2026-03-10", amountCents: 100000, currency: "USD", state: "sent", contactId: "a", contactName: "Ana" },
    { paidOn: "2026-03-11", amountCents: 400000, currency: "USD", state: "sent", contactId: "b", contactName: "Ben" },
    { paidOn: "2026-03-12", amountCents: 300000, currency: "USD", state: "sent", contactId: "c", contactName: "Cara" },
    { paidOn: "2026-03-13", amountCents: 200000, currency: "USD", state: "sent", contactId: "d", contactName: "Dan" },
  ];
  const year = facts({ payments });
  assert.deepEqual(
    year.clients.map((client) => client.name),
    ["Ben", "Cara", "Dan"],
  );
  assert.equal(year.clients.length, 3);
  assert.deepEqual(
    yearPageClientLines(year).map((row) => row.value),
    ["$4,000.00", "$3,000.00", "$2,000.00"],
  );
});

test("the biggest expense category for the year", () => {
  const year = facts({
    expenses: [
      { spentOn: "2026-02-01", amountCents: 100000, currency: "USD", category: "software" },
      { spentOn: "2026-02-02", amountCents: 80000, currency: "USD", category: "software" },
      { spentOn: "2026-03-02", amountCents: 110000, currency: "USD", category: "travel" },
    ],
  });
  assert.deepEqual(year.biggestCategory, { label: "software", cents: 180000 });
});

test("a year with nothing still reads plain lines", () => {
  const year = facts();
  assert.equal(year.receivedCents, 0);
  assert.equal(year.busiest, null);
  assert.equal(year.biggestCategory, null);
  assert.equal(year.clients.length, 0);
  const values = Object.fromEntries(yearPageLines(year).map((line) => [line.label, line.value]));
  assert.equal(values[YEAR_PAGE.received], "No money received in 2026.");
  assert.equal(values[YEAR_PAGE.spent], "No money spent in 2026.");
  assert.equal(values[YEAR_PAGE.left], "$0.00");
  assert.equal(values[YEAR_PAGE.busiest], YEAR_PAGE.noBusiest);
  assert.equal(values[YEAR_PAGE.category], YEAR_PAGE.noCategory);
  assert.equal(values[YEAR_PAGE.owed], "$0.00");
  assert.equal(values[YEAR_PAGE.leadsWon], YEAR_PAGE.noLeads);
  assert.equal(yearPageLines(year).some((line) => line.label.includes("Set aside")), false);
  assert.deepEqual(yearPageClientLines(year), [
    { label: YEAR_PAGE.noClients, value: "$0.00" },
  ]);
  assert.equal(yearPageFilename("Ana Studio", "2026"), "ana-studio-2026.pdf");
});

test("the tax line shows once a share is set", () => {
  const year = facts({ taxPercent: 12, payments: [{ paidOn: "2026-03-10", amountCents: 100000, currency: "USD", state: "sent", contactId: "a", contactName: "A" }] });
  const tax = yearPageLines(year).find((line) => line.label.startsWith(YEAR_PAGE.tax));
  assert.ok(tax);
  assert.equal(tax.value, "$120.00");
  assert.ok(tax.label.includes("12%"));
});

test("the year page is one A4 PDF, built through the same layout as the month", async () => {
  const year = facts({
    payments: [{ paidOn: "2026-03-10", amountCents: 100000, currency: "USD", state: "sent", contactId: "a", contactName: "Ana Cruz" }],
    expenses: [{ spentOn: "2026-02-01", amountCents: 40000, currency: "USD", category: "software" }],
    owedCents: 20000,
    taxPercent: 12,
  });
  const bytes = await buildYearPagePdf(year, { theme: null, mode: null, logo: null });
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const text = bytes.toString("latin1");
  assert.equal((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1, "one page only");

  const monthBytes = await buildMonthPagePdf(
    {
      businessName: "Ana Studio",
      monthLabel: "December 2026",
      currency: "USD",
      invoicedCents: 0,
      receivedCents: 0,
      owedCents: 0,
      expensesCents: 0,
      minutes: 0,
      timeValueCents: 0,
      taxPercent: null,
      taxCents: null,
      clients: [],
      madeOn: TODAY,
    },
    { theme: null, mode: null, logo: null },
    TODAY,
  );
  assert.equal(monthBytes.subarray(0, 5).toString(), "%PDF-", "the month page still builds");
});

test("Reports shows the year card to money roles only, and the route reuses the page code", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("<YearPageCard today={today} canDownload={canSeeMoney(role)} />"));
  assert.equal((page.match(/<YearPageCard/g) ?? []).length, 1);

  const route = readFileSync("app/(client)/reports/year/pdf/route.ts", "utf8");
  assert.ok(route.includes("getYearPageFacts(supabase, tenant, year, today)"));
  assert.ok(route.includes("buildYearPagePdfForBusiness"));
  assert.ok(route.includes("requireModuleEnabled(tenant.id"));

  const card = readFileSync("components/client/reports/YearPageCard.tsx", "utf8");
  assert.ok(card.includes("/reports/year/pdf?year="));
  assert.ok(card.includes("TOAST_COPY.yearPageBuilding()"));
  assert.ok(card.includes("TOAST_COPY.yearPageReady("));

  const toast = readFileSync("lib/toast.ts", "utf8");
  assert.ok(toast.includes('"Building the year..."'));
  assert.ok(toast.includes('"Year downloaded"'));

  const pdf = readFileSync("lib/invoice-pdf.ts", "utf8");
  assert.equal((pdf.match(/function buildPeriodPagePdf/g) ?? []).length, 1, "one shared layout");
  assert.equal((pdf.match(/function drawHairline/g) ?? []).length, 1, "no second line helper");
});
