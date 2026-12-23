import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  PROJECT_COST_PAGE_SIZE,
  PROJECT_PROFIT,
  jobProfit,
  leftPerHourCents,
  projectMoneyTotals,
} from "../lib/projects.ts";

const invoices = [
  { state: "sent", totalCents: 3000000, paidCents: 1000000, owedCents: 2000000, currency: "PHP", paidByPayments: true },
  { state: "draft", totalCents: 999900, paidCents: 0, owedCents: 0, currency: "PHP", paidByPayments: false },
  { state: "void", totalCents: 500000, paidCents: 0, owedCents: 0, currency: "PHP", paidByPayments: false },
];

const expenses = [
  { amountCents: 400000, currency: "PHP" },
  { amountCents: 50000, currency: "PHP" },
  { amountCents: 12000, currency: "USD" },
];

test("the four numbers keep drafts and void out, and add only the business currency", () => {
  const money = projectMoneyTotals(invoices);
  assert.equal(money.invoiceCount, 3);
  assert.equal(money.totalInvoicedCents, 3000000, "the draft and the void are not invoiced money");
  assert.equal(money.totalPaidCents, 1000000, "a part-paid invoice counts its recorded payment once");

  const profit = jobProfit(money, expenses, "PHP");
  assert.equal(profit.invoicedCents, 3000000);
  assert.equal(profit.paidCents, 1000000);
  assert.equal(profit.costsCents, 450000, "only the business currency is added");
  assert.equal(profit.leftCents, 550000);
  assert.deepEqual(profit.otherCosts, [{ currency: "USD", amountCents: 12000 }]);

  const empty = jobProfit(projectMoneyTotals([]), [], "PHP");
  assert.deepEqual(
    [empty.invoicedCents, empty.paidCents, empty.costsCents, empty.leftCents],
    [0, 0, 0, 0],
  );
  assert.deepEqual(empty.otherCosts, []);
});

test("a paid invoice marked by hand counts as fully paid", () => {
  const money = projectMoneyTotals([
    { state: "paid", totalCents: 2600000, paidCents: 0, owedCents: 0, currency: "PHP", paidByPayments: false },
  ]);
  assert.equal(money.totalPaidCents, 2600000);
  assert.equal(jobProfit(money, [{ amountCents: 400000, currency: "PHP" }], "PHP").leftCents, 2200000);
});

test("left over per hour is a plain division, and no hours means no figure", () => {
  assert.equal(leftPerHourCents(2600000, 2400), 65000);
  assert.equal(leftPerHourCents(2600000, 60), 2600000);
  assert.equal(leftPerHourCents(0, 90), 0);
  assert.equal(leftPerHourCents(100000, 0), null);
  assert.equal(leftPerHourCents(100000, Number.NaN), null);
});

test("the copy names both empty states and the switched-off line", () => {
  assert.equal(PROJECT_PROFIT.noInvoices, "No invoices on this project yet.");
  assert.equal(PROJECT_PROFIT.noCosts, "No costs on this project yet.");
  assert.ok(PROJECT_PROFIT.costsOff.includes("Costs are switched off for this business."));
  assert.equal(
    PROJECT_PROFIT.perHour("26,000", "40h", "650"),
    "26,000 left over 40h, 650 an hour.",
  );
  assert.equal(PROJECT_PROFIT.hoursLine("40h"), "40h logged on this project.");
  assert.ok(PROJECT_PROFIT.noHours.includes("No hours logged on this project yet"));
  assert.ok(PROJECT_PROFIT.beforeHours.includes("does not pay your own hours"));
  assert.equal(PROJECT_COST_PAGE_SIZE, 3);
});

test("the card shows the costs part only when the expenses module is on", () => {
  const card = readFileSync("components/client/projects/ProjectProfitCard.tsx", "utf8");
  assert.ok(card.includes("if (costsEnabled) {"));
  assert.ok(card.includes("PROJECT_PROFIT.costsOff"));
  assert.ok(card.includes("PROJECT_PROFIT.noCosts"));
  assert.ok(card.includes("PROJECT_PROFIT.noInvoices"));
  assert.ok(card.includes("leftPerHourCents(profit.leftCents, totalMinutes)"));
  const page = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
  assert.match(page, /const hasExpenses = enabledModuleIds\.includes\("expenses"\)/);
  assert.match(page, /\{hasQuotes \? \(\s*<ProjectProfitCard/);
  assert.ok(page.includes('listExpenses(supabase, tenant.id, {'));
  assert.ok(page.includes("projectId: project.id"));
});
