import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  MONTH_PAGE,
  MONTH_PAGE_MONTHS,
  monthPageFilename,
  monthPageHoursWords,
  monthPageLines,
  monthPageMoney,
  monthPageMonths,
  monthPageTaxCents,
  parseMonthPageMonth,
} = await import("@/lib/month-page");
const { buildMonthPagePdf } = await import("@/lib/invoice-pdf");

const TODAY = "2026-12-28";

function facts(overrides = {}) {
  return {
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
    ...overrides,
  };
}

test("the picker holds this month and the eleven before it, newest first", () => {
  const months = monthPageMonths(TODAY);
  assert.equal(months.length, MONTH_PAGE_MONTHS);
  assert.equal(MONTH_PAGE_MONTHS, 12);
  assert.equal(months[0].key, "2026-12");
  assert.equal(months[0].label, "December 2026");
  assert.equal(months[0].from, "2026-12-01");
  assert.equal(months[0].to, "2026-12-31");
  assert.equal(months[11].key, "2026-01");
  assert.equal(months[11].label, "January 2026");
  assert.equal(months[1].to, "2026-11-30");

  const february = monthPageMonths("2026-02-15")[0];
  assert.equal(february.to, "2026-02-28", "a short month ends on its own last day");

  assert.equal(parseMonthPageMonth("2026-03", TODAY).key, "2026-03");
  assert.equal(parseMonthPageMonth("nonsense", TODAY).key, "2026-12", "a bad month falls back to this month");
  assert.equal(parseMonthPageMonth(null, TODAY).key, "2026-12");
});

test("a month with nothing reads $0.00 on every money line and still prints hours", () => {
  const lines = monthPageLines(facts());
  assert.deepEqual(
    lines.map((line) => line.label),
    [
      MONTH_PAGE.invoiced,
      MONTH_PAGE.received,
      MONTH_PAGE.owed,
      MONTH_PAGE.expenses,
      MONTH_PAGE.hours,
      MONTH_PAGE.timeValue,
    ],
    "no tax line without a share",
  );
  const values = Object.fromEntries(lines.map((line) => [line.label, line.value]));
  assert.equal(values[MONTH_PAGE.invoiced], "$0.00");
  assert.equal(values[MONTH_PAGE.received], "$0.00");
  assert.equal(values[MONTH_PAGE.owed], "$0.00");
  assert.equal(values[MONTH_PAGE.expenses], "$0.00");
  assert.equal(values[MONTH_PAGE.timeValue], "$0.00");
  assert.equal(values[MONTH_PAGE.hours], "0 hours");

  assert.equal(monthPageMoney(420000, "USD"), "$4,200.00");
  assert.equal(monthPageMoney(150050, "USD"), "$1,500.50");
  assert.equal(monthPageHoursWords(90), "1.5 hours");
  assert.equal(monthPageHoursWords(60), "1 hour");
});

test("the tax line shows only when the share is set, and follows the share", () => {
  assert.equal(monthPageTaxCents(420000, null), null);
  assert.equal(monthPageTaxCents(420000, 12), 50400);
  const lines = monthPageLines(facts({ receivedCents: 420000, taxPercent: 12, taxCents: 50400 }));
  const tax = lines.find((line) => line.label.startsWith(MONTH_PAGE.tax));
  assert.ok(tax, "the tax line is there with a share");
  assert.equal(tax.value, "$504.00");
  assert.ok(tax.label.includes("12%"));
});

test("the file name is the business and the month", () => {
  assert.equal(monthPageFilename("Ana Studio", "2026-12"), "ana-studio-2026-12.pdf");
  assert.equal(monthPageFilename("  ", "2026-01"), "business-2026-01.pdf");
});

test("the page is one A4 PDF with the month, the figures and the top clients", async () => {
  const bytes = await buildMonthPagePdf(
    facts({
      invoicedCents: 500000,
      receivedCents: 420000,
      owedCents: 80000,
      expensesCents: 90000,
      minutes: 750,
      timeValueCents: 225000,
      taxPercent: 12,
      taxCents: 50400,
      clients: [
        { name: "Ana Cruz", cents: 300000 },
        { name: "Ben Reyes", cents: 120000 },
        { name: "", cents: 0 },
      ],
    }),
    { theme: null, mode: null, logo: null },
  );
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.byteLength > 1000, "the page has content");
  const text = bytes.toString("latin1");
  assert.equal((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1, "one page only");
});

test("Reports holds the card, and the route reads the month once and fails plainly", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("<MonthPageCard today={today} canDownload={canSeeMoney(role)} />"));
  assert.equal((page.match(/<MonthPageCard/g) ?? []).length, 1, "one card, not two");

  const route = readFileSync("app/(client)/reports/month/pdf/route.ts", "utf8");
  assert.ok(route.includes("getMonthPageFacts(supabase, tenant, month, today)"));
  assert.ok(route.includes('"The page could not be made."'));
  assert.ok(route.includes("PDF_ATTACHMENT_TYPE"));
  assert.ok(route.includes("requireModuleEnabled(tenant.id"));

  const card = readFileSync("components/client/reports/MonthPageCard.tsx", "utf8");
  assert.ok(card.includes("/reports/month/pdf?month="));
  assert.ok(card.includes("TOAST_COPY.monthPageBuilding()"));
  assert.ok(card.includes("MONTH_PAGE.failed"));

  const reader = readFileSync("lib/db/month-page.ts", "utf8");
  for (const table of ["customer_invoices", "customer_invoice_payments", "expenses"]) {
    assert.equal((reader.match(new RegExp(`from\\("${table}"\\)`, "g")) ?? []).length, 1, `${table} once`);
  }
  assert.ok(reader.includes("getTimeByClient("), "hours and time value share one read");
  assert.ok(reader.includes("readTaxPercent("), "the share comes from the existing setting");

  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.ok(pkg.dependencies.pdfkit, "pdfkit is the existing package");
});

test("what you kept is that month's money received minus that month's spending", () => {
  const rich = Object.fromEntries(
    monthPageLines(facts({ receivedCents: 12000000, expensesCents: 3000000 })).map((line) => [
      line.label,
      line.value,
    ]),
  );
  assert.equal(rich[MONTH_PAGE.kept], "$90,000.00");

  const tight = Object.fromEntries(
    monthPageLines(facts({ receivedCents: 100000, expensesCents: 300000 })).map((line) => [
      line.label,
      line.value,
    ]),
  );
  assert.equal(tight[MONTH_PAGE.kept], "-$2,000.00", "spending past the money in shows a minus");
});

test("a month with only spending still shows what you kept", () => {
  const values = Object.fromEntries(
    monthPageLines(facts({ expensesCents: 500000 })).map((line) => [line.label, line.value]),
  );
  assert.equal(values[MONTH_PAGE.kept], "-$5,000.00");
});
