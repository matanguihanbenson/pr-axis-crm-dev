import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { getServicesPage } = await import("@/lib/db/services");
const {
  SERVICES_EMPTY,
  bestEarningWords,
  billedMoneyWords,
  oneYearAgoDay,
  serviceInvoiceWords,
  servicesEmptyLine,
} = await import("@/lib/services-words");

const NOW = new Date("2026-12-20T04:00:00Z");
const BUSINESS = { timezone: "UTC", currency_code: "USD" };

const SERVICES = [
  {
    id: "svc-unused",
    name: "Unused service",
    price_cents: 15000,
    length_minutes: 30,
    description: null,
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "svc-seo",
    name: "SEO",
    price_cents: 30000,
    length_minutes: 60,
    description: null,
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "svc-web",
    name: "Website care",
    price_cents: 20000,
    length_minutes: 45,
    description: "Monthly care.",
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
];

const INVOICE_LINES = [
  {
    description: "Website care",
    amount_cents: 30000,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-06-01", state: "sent" },
  },
  {
    description: "Website care",
    amount_cents: 12000,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-12-01", state: "paid" },
  },
  {
    description: "SEO",
    amount_cents: 30000,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-12-10", state: "sent" },
  },
  {
    description: "Consulting",
    amount_cents: 28000,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-08-01", state: "paid" },
  },
  {
    description: "Website care",
    amount_cents: 99900,
    invoice: { tenant_id: "tenant-a", issue_date: "2025-11-30", state: "sent" },
  },
  {
    description: "Website care",
    amount_cents: 88800,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-12-15", state: "draft" },
  },
  {
    description: "Website care",
    amount_cents: 77700,
    invoice: { tenant_id: "tenant-a", issue_date: "2026-12-15", state: "void" },
  },
  {
    description: "Website care",
    amount_cents: 70000,
    invoice: { tenant_id: "tenant-b", issue_date: "2026-12-15", state: "sent" },
  },
];

function fakeClient({ services, invoiceLines }) {
  const calls = { invoiceLines: 0, rpc: 0, queries: [] };

  function builder(table) {
    const call = { table, filters: [], orders: [], range: null, select: "", options: null };
    calls.queries.push(call);
    const chain = {
      select(columns, options) {
        call.select = columns;
        call.options = options ?? null;
        return chain;
      },
      eq(column, value) {
        call.filters.push(["eq", column, value]);
        return chain;
      },
      in(column, values) {
        call.filters.push(["in", column, values]);
        return chain;
      },
      gte(column, value) {
        call.filters.push(["gte", column, value]);
        return chain;
      },
      is(column, value) {
        call.filters.push(["is", column, value]);
        return chain;
      },
      or(...args) {
        call.filters.push(["or", ...args]);
        return chain;
      },
      order(column, options) {
        call.orders.push([column, options]);
        return chain;
      },
      range(from, to) {
        call.range = [from, to];
        return chain;
      },
      returns() {
        return Promise.resolve(resolve(call));
      },
      then(resolvePromise, rejectPromise) {
        return Promise.resolve(resolve(call)).then(resolvePromise, rejectPromise);
      },
    };
    return chain;
  }

  function resolve(call) {
    if (call.table === "services") {
      if (call.options?.head) {
        return { data: null, count: services.length, error: null };
      }
      const from = call.range?.[0] ?? 0;
      const to = call.range?.[1] ?? services.length - 1;
      return { data: services.slice(from, to + 1), count: services.length, error: null };
    }
    if (call.table === "customer_invoice_lines") {
      return { data: invoiceLines, error: null };
    }
    throw new Error(`unexpected table ${call.table}`);
  }

  return {
    calls,
    client: {
      from(table) {
        if (table === "customer_invoice_lines") calls.invoiceLines += 1;
        return builder(table);
      },
      async rpc(name) {
        assert.equal(name, "services_booking_money");
        calls.rpc += 1;
        return { data: [], error: null };
      },
    },
  };
}

async function readPage(tenantId, invoiceLines, services = SERVICES) {
  const fake = fakeClient({ services, invoiceLines });
  const page = await getServicesPage(fake.client, tenantId, NOW, {
    bookingsEnabled: true,
    business: BUSINESS,
  });
  return { page, calls: fake.calls };
}

test("each service row shows its invoice count and billed money in the last 12 months", async () => {
  const { page, calls } = await readPage("tenant-a", INVOICE_LINES);
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;

  assert.deepEqual(
    page.data.rows.map((row) => row.name),
    ["Unused service", "SEO", "Website care"],
    "the table keeps its current order and is not sorted by money",
  );

  const unused = page.data.rows.find((row) => row.name === "Unused service");
  const seo = page.data.rows.find((row) => row.name === "SEO");
  const website = page.data.rows.find((row) => row.name === "Website care");
  assert.ok(unused && seo && website);

  assert.equal(unused.invoiceCount, 0);
  assert.equal(unused.invoiceMoneyCents, 0);
  assert.equal(unused.invoiceMoneyWords, "$0.00");
  assert.equal(unused.invoiceWords, "0 times on invoices in the last 12 months, $0.00 billed");

  assert.equal(seo.invoiceCount, 1);
  assert.equal(seo.invoiceMoneyCents, 30000);
  assert.equal(seo.invoiceMoneyWords, "$300.00");
  assert.equal(seo.invoiceWords, "1 time on invoices in the last 12 months, $300.00 billed");

  assert.equal(website.invoiceCount, 2, "old, draft, void and other-business lines do not count");
  assert.equal(website.invoiceMoneyCents, 42000);
  assert.equal(website.invoiceMoneyWords, "$420.00");
  assert.equal(website.invoiceWords, "2 times on invoices in the last 12 months, $420.00 billed");

  assert.deepEqual(page.data.bestEarning, { name: "Website care", invoiceMoneyCents: 42000 });
  assert.equal(
    page.data.bestEarningLine,
    "Best earning service: Website care, 42% of billed money.",
  );
});

test("the earnings reads are one fixed tenant-scoped invoice-line query", async () => {
  const { page, calls } = await readPage("tenant-a", INVOICE_LINES);
  assert.equal(page.ok, true);
  assert.equal(calls.invoiceLines, 1, "one invoice-line read for the whole catalog");
  const invoiceQuery = calls.queries.find((call) => call.table === "customer_invoice_lines");
  assert.ok(invoiceQuery);
  assert.ok(invoiceQuery.select.includes("customer_invoice_lines") === false);
  assert.ok(invoiceQuery.select.includes("invoice:customer_invoices!inner"));
  assert.deepEqual(invoiceQuery.filters, [
    ["eq", "tenant_id", "tenant-a"],
    ["eq", "invoice.tenant_id", "tenant-a"],
    ["in", "invoice.state", ["sent", "paid"]],
    ["gte", "invoice.issue_date", "2025-12-20"],
  ]);

  const db = readFileSync("lib/db/services.ts", "utf8");
  assert.match(db, /from\("customer_invoice_lines"\)/);
  assert.match(db, /\.eq\("tenant_id", tenantId\)/);
  assert.match(db, /\.eq\("invoice\.tenant_id", tenantId\)/);
  assert.doesNotMatch(db, /\.order\("invoice/);
  assert.match(db, /\.order\("is_active", \{ ascending: false \}\)\s*\.order\("name"\)\.order\("id"\)/);
});

test("another business's invoice lines never enter a service's earnings", async () => {
  const { page } = await readPage("tenant-b", INVOICE_LINES);
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;
  const website = page.data.rows.find((row) => row.name === "Website care");
  const seo = page.data.rows.find((row) => row.name === "SEO");
  assert.ok(website && seo);
  assert.equal(website.invoiceCount, 1);
  assert.equal(website.invoiceMoneyCents, 70000);
  assert.equal(website.invoiceWords, "1 time on invoices in the last 12 months, $700.00 billed");
  assert.equal(seo.invoiceCount, 0);
  assert.equal(seo.invoiceMoneyCents, 0);
  assert.equal(
    page.data.bestEarningLine,
    "Best earning service: Website care, 100% of billed money.",
  );
});

test("plain zeros and No billed money yet. show when a service has no billed money", async () => {
  const { page } = await readPage("tenant-a", []);
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;
  for (const row of page.data.rows) {
    assert.equal(row.invoiceCount, 0);
    assert.equal(row.invoiceMoneyCents, 0);
    assert.equal(row.invoiceMoneyWords, "$0.00");
    assert.equal(row.invoiceWords, "0 times on invoices in the last 12 months, $0.00 billed");
  }
  assert.equal(page.data.bestEarning, null);
  assert.equal(page.data.bestEarningLine, "No billed money yet.");
  assert.equal(bestEarningWords(null, 0), "No billed money yet.");
  assert.equal(serviceInvoiceWords(0, 0, "USD"), "0 times on invoices in the last 12 months, $0.00 billed");
  assert.equal(billedMoneyWords(0, "USD"), "$0.00");
});

test("both empty lines show when there are no services and no billed money", async () => {
  assert.equal(
    SERVICES_EMPTY.page,
    "No service is set up yet. Add the first one and your booking page can offer it.",
  );
  assert.equal(SERVICES_EMPTY.noBilled, "No billed money yet.");
  assert.equal(servicesEmptyLine({ total: 0 }), SERVICES_EMPTY.page);

  const { page } = await readPage("tenant-a", INVOICE_LINES, []);
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;
  assert.deepEqual(page.data.rows, []);
  assert.equal(page.data.allTotal, 0);
  assert.equal(page.data.bestEarning, null);
  assert.equal(page.data.bestEarningLine, "No billed money yet.");
});

test("the service row and best earning line are rendered without changing the columns", () => {
  const content = readFileSync("components/client/services/ServicesContent.tsx", "utf8");
  const page = readFileSync("app/(client)/services/page.tsx", "utf8");
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "services"');
  const end = guides.indexOf('slug: "invoices"', start);
  const article = guides.slice(start, end);

  assert.match(content, /row\.invoiceWords/);
  assert.match(content, /bestEarningLine/);
  assert.match(content, /SERVICES_EMPTY\.noBilled/);
  assert.match(content, /<ServicesToolbar/);
  assert.doesNotMatch(content, /header: "Billed/);
  assert.match(page, /\{\.\.\.data\}/);
  assert.ok(article.includes("No billed money yet."));
  assert.ok(article.includes("Best earning service: Website care, 42% of billed money."));
  assert.ok(article.includes("If you rename a service, old invoice lines keep the old name"));
  assert.ok(article.includes("0 times on invoices in the last 12 months, $0.00 billed"));
});

test("the 12 month cutoff handles month lengths", () => {
  assert.equal(oneYearAgoDay("2026-12-20"), "2025-12-20");
  assert.equal(oneYearAgoDay("2028-02-29"), "2027-02-28");
  assert.equal(oneYearAgoDay("2026-03-31"), "2025-03-31");
});
