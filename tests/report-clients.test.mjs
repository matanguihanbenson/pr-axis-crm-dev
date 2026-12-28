import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  buildReportClients,
  clientCapLine,
  clientShareLine,
  REPORT_CLIENT_EMPTY,
  REPORT_CLIENT_LIMIT,
  REPORT_CLIENT_TOP,
} = await import("@/lib/report-clients");

const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
const reader = readFileSync("lib/db/reports.ts", "utf8");

/**
 * Every database read that sits inside a loop body, which would be one read per
 * client. The Clients tab must read once and group in memory instead.
 */
function readsInsideLoops(source) {
  const hits = [];
  let depth = 0;
  let loopDepth = null;
  for (const line of source.split("\n")) {
    // A loop with a braced body; a one-line loop reads nothing to check.
    if (loopDepth === null && /^\s*for\s*\(/.test(line) && line.includes("{")) {
      loopDepth = depth;
    }
    if (loopDepth !== null && /\.from\(/.test(line)) hits.push(line.trim());
    for (const char of line) {
      if (char === "{") depth += 1;
      if (char === "}") {
        depth -= 1;
        if (loopDepth !== null && depth <= loopDepth) loopDepth = null;
      }
    }
  }
  return hits;
}

const names = new Map(
  Array.from({ length: 40 }, (_, index) => [
    `contact-${index + 1}`,
    `Client ${String(index + 1).padStart(2, "0")}`,
  ]),
);

test("clients sort by money paid, highest first, and stop at ten rows", () => {
  assert.equal(REPORT_CLIENT_LIMIT, 10);

  const data = buildReportClients({
    paid: Array.from({ length: 40 }, (_, index) => ({
      contactId: `contact-${index + 1}`,
      amountCents: (40 - index) * 100,
    })),
    owed: [],
    invoices: [],
    names,
  });

  assert.equal(data.rows.length, 10);
  assert.equal(data.clientCount, 40);
  assert.deepEqual(
    data.rows.map((row) => row.paidCents),
    [4000, 3900, 3800, 3700, 3600, 3500, 3400, 3300, 3200, 3100],
  );
  assert.equal(clientCapLine(data.rows.length, data.clientCount), "Showing the top 10 of 40 clients.");
  assert.equal(clientCapLine(10, 10), null);
  assert.equal(clientCapLine(3, 3), null);
  assert.match(page, /clientCapLine\(data\.rows\.length, data\.clientCount\)/);
});

test("the top five line reports the share of paid money", () => {
  assert.equal(REPORT_CLIENT_TOP, 5);
  const data = buildReportClients({
    paid: [620, 400, 300, 200, 100, ...Array(10).fill(98)].map((amountCents, index) => ({
      contactId: `paid-${index}`,
      amountCents,
    })),
    owed: [],
    invoices: [],
    names: new Map(
      Array.from({ length: 15 }, (_, index) => [`paid-${index}`, `Payer ${index}`]),
    ),
  });
  assert.equal(clientShareLine(data), "The top 5 clients bring in 62% of your paid money.");
  assert.equal(clientShareLine({ ...data, paidTotalCents: 0, topFiveSharePercent: null }), "No paid invoices yet.");
  assert.equal(REPORT_CLIENT_EMPTY.paid, "No paid invoices yet.");
  assert.match(page, /clientShareLine\(data\)/);
});

test("clients who owe money with nothing paid stay in their own list", () => {
  const data = buildReportClients({
    paid: [{ contactId: "paid", amountCents: 5000 }],
    owed: [
      { contactId: "new", owedCents: 2500 },
      { contactId: "small", owedCents: 900 },
      { contactId: "paid", owedCents: 1000 },
      { contactId: "settled", owedCents: 0 },
    ],
    invoices: [
      { contactId: "new" },
      { contactId: "small" },
      { contactId: "paid" },
      { contactId: "settled" },
    ],
    names: new Map([
      ["paid", "Paid Co"],
      ["new", "New Co"],
      ["small", "Small Co"],
      ["settled", "Settled Co"],
    ]),
  });

  assert.deepEqual(
    data.owing.map((row) => [row.name, row.owedCents]),
    [
      ["New Co", 2500],
      ["Small Co", 900],
    ],
  );
  assert.equal(data.owing.some((row) => row.id === "paid"), false);
  assert.equal(data.owing.some((row) => row.id === "settled"), false);
  assert.match(page, /title="Owing money, with nothing paid yet"/);
});

test("counts and names come from the same rows, and a deleted contact never appears", () => {
  const data = buildReportClients({
    paid: [{ contactId: "gone", amountCents: 4000 }],
    owed: [{ contactId: "gone", owedCents: 4000 }],
    invoices: [{ contactId: "gone" }, { contactId: "kept" }, { contactId: "kept" }],
    names: new Map([["kept", "Kept Co"]]),
  });
  assert.deepEqual(
    data.rows.map((row) => [row.name, row.invoiceCount, row.href]),
    [["Kept Co", 2, "/contacts/kept"]],
  );
  assert.equal(data.rows.some((row) => row.id === "gone"), false);
  assert.equal(clientShareLine(data), "No paid invoices yet.");
  assert.equal(REPORT_CLIENT_EMPTY.table, "No clients with invoices yet.");
  assert.match(page, /REPORT_CLIENT_EMPTY\.table/);
});

test("the tab keeps tenant scope and a small fixed number of reads", () => {
  assert.match(page, /label: "Clients"/);
  assert.match(page, /view === "clients"/);
  assert.match(page, /getReportClients\(supabase, tenant\.id/);
  assert.match(page, /title="Clients"/);
  assert.match(page, /Paid in the last 12 months/);
  assert.match(page, /Still owed/);
  assert.match(page, /Invoices/);

  assert.match(reader, /export async function getReportClients/);
  assert.equal((reader.match(/\.eq\("tenant_id", tenantId\)/g) ?? []).length >= 6, true);
  assert.match(reader, /\.eq\("invoice\.tenant_id", tenantId\)/);
  assert.match(reader, /\.is\("deleted_at", null\)/);
  assert.match(reader, /\.gte\("paid_on", from\)/);
  assert.match(reader, /\.lte\("paid_on", options\.today\)/);
  assert.deepEqual(readsInsideLoops(reader), [], "no database read inside a loop");
  assert.equal(reader.includes("map(async"), false);
});
