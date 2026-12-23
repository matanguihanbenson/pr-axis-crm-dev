import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { invoicePaidCents, handMarkedPaidAt } from "../lib/money-paid.ts";
import { projectMoneyTotals } from "../lib/projects.ts";
import { moneyMonthTotals } from "../lib/money-month.ts";
import { mapContactMoney } from "../lib/contact-money.ts";
import { buildReportClients } from "../lib/report-clients.ts";

/**
 * The same five invoices on every surface. Paid must read 9,000 everywhere:
 * the hand-marked 5,000 paid in full, the part-paid 1,000, the recorded 3,000,
 * and nothing from the draft or the void.
 */
const TODAY = "2026-12-23";

const fixtures = [
  { id: "hand", state: "paid", totalCents: 500000, paidCents: 0, paidAt: "2026-12-10", paidByPayments: false },
  { id: "part", state: "sent", totalCents: 300000, paidCents: 100000, paidAt: null, paidByPayments: false },
  { id: "full", state: "paid", totalCents: 300000, paidCents: 300000, paidAt: "2026-12-12", paidByPayments: true },
  { id: "draft", state: "draft", totalCents: 900000, paidCents: 0, paidAt: null, paidByPayments: false },
  { id: "void", state: "void", totalCents: 700000, paidCents: 0, paidAt: null, paidByPayments: false },
];

const EXPECTED_PAID = 900000;

test("the one rule reads the five invoices the same way", () => {
  const paid = fixtures.map((invoice) =>
    invoicePaidCents({ state: invoice.state, totalCents: invoice.totalCents, paidCents: invoice.paidCents }),
  );
  assert.deepEqual(paid, [500000, 100000, 300000, 0, 0]);
  assert.equal(paid.reduce((sum, value) => sum + value, 0), EXPECTED_PAID);
  assert.equal(
    handMarkedPaidAt({
      state: "paid",
      paidByPayments: false,
      totalCents: 500000,
      paidCents: 0,
      paidAt: "2026-12-10",
    }),
    "2026-12-10",
  );
  assert.equal(
    handMarkedPaidAt({
      state: "paid",
      paidByPayments: true,
      totalCents: 300000,
      paidCents: 300000,
      paidAt: "2026-12-12",
    }),
    null,
  );
});

test("the project Job profit block and the Money card agree", () => {
  const project = projectMoneyTotals(
    fixtures.map((invoice) => ({
      state: invoice.state,
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
      owedCents: invoice.state === "sent" ? invoice.totalCents - invoice.paidCents : 0,
      currency: "PHP",
      paidByPayments: invoice.paidByPayments,
    })),
  );
  assert.equal(project.totalPaidCents, EXPECTED_PAID);
  assert.equal(project.totalInvoicedCents, 500000 + 300000 + 300000);
});

test("the Dashboard Money this month card agrees", () => {
  const totals = moneyMonthTotals({
    today: TODAY,
    invoices: fixtures.map((invoice) => ({
      state: invoice.state,
      issueDate: "2026-12-02",
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
      paidByPayments: invoice.paidByPayments,
      paidAt: invoice.paidAt,
      currency: "PHP",
    })),
    payments: [
      { amountCents: 100000, paidOn: "2026-12-05" },
      { amountCents: 300000, paidOn: "2026-12-12" },
    ],
  });
  assert.equal(totals.paidCents, EXPECTED_PAID);
});

test("the contact Money block agrees", () => {
  const block = mapContactMoney(
    fixtures.map((invoice, index) => ({
      id: `00000000-0000-4000-8000-00000000000${index}`,
      number: `INV-000${index}`,
      state: invoice.state,
      total_cents: invoice.totalCents,
      currency: "PHP",
      issue_date: "2026-12-02",
      due_date: "2026-12-16",
      created_at: "2026-12-02T00:00:00.000Z",
      paid_at: invoice.paidAt,
      payments: invoice.paidCents > 0 ? [{ amount_cents: invoice.paidCents, paid_on: "2026-12-05" }] : [],
    })),
    { today: TODAY, currency: "PHP", page: 1 },
  );
  assert.equal(block.paidCents, EXPECTED_PAID);
});

test("the Reports Clients tab agrees", () => {
  const paidRows = [
    { contactId: "c1", amountCents: 100000 },
    { contactId: "c1", amountCents: 300000 },
    { contactId: "c1", amountCents: 500000 },
  ];
  const data = buildReportClients({
    paid: paidRows,
    owed: [],
    invoices: [{ contactId: "c1" }],
    names: new Map([["c1", "Kape Corner"]]),
  });
  assert.equal(data.paidTotalCents, EXPECTED_PAID);
});

test("no surface counts paid its own way", () => {
  const surfaces = [
    "lib/projects.ts",
    "lib/money-month.ts",
    "lib/contact-money.ts",
    "lib/db/reports.ts",
  ];
  for (const file of surfaces) {
    const text = readFileSync(file, "utf8");
    assert.ok(text.includes("@/lib/money-paid"), `${file} must use the shared paid rule`);
  }

  // Activity words only: this file picks the line "Invoice marked paid" for the
  // timeline. It adds no paid figure, so it is not a surface under the rule.
  const allowlisted = new Set([join("lib", "invoice-history.ts")]);

  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
      if (path === join("lib", "money-paid.ts")) continue;
      const text = readFileSync(path, "utf8");
      // A new surface that branches on how an invoice was paid is counting paid
      // its own way. Only the shared rule may do that.
      const branchesOnHowItWasPaid = /paidByPayments\s*\?|!\s*[\w.]*paidByPayments/.test(text);
      if (branchesOnHowItWasPaid && !text.includes("@/lib/money-paid") && !allowlisted.has(path)) {
        offenders.push(path);
      }
    }
  };
  walk("lib");
  assert.deepEqual(offenders, []);
});
