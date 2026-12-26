import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  EXPENSE,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_CSV_HEADERS,
  EXPENSE_PAGE_SIZE,
  EXPENSE_PICKER_LIMIT,
  expenseCsvRows,
  receiptFileName,
  expenseListTotalCents,
  expenseMonthTotalCents,
  expenseTopCategories,
  isExpenseCategory,
  previousMonth,
} from "../lib/expenses.ts";

const rows = [
  { spentOn: "2026-12-02", amountCents: 400000, currency: "PHP", category: "hosting" },
  { spentOn: "2026-12-09", amountCents: 120000, currency: "PHP", category: "stock" },
  { spentOn: "2026-12-21", amountCents: 60000, currency: "PHP", category: "hosting" },
  { spentOn: "2026-12-22", amountCents: 90000, currency: "PHP", category: "software" },
  { spentOn: "2026-11-30", amountCents: 500000, currency: "PHP", category: "ads" },
  { spentOn: "2026-12-05", amountCents: 9999, currency: "USD", category: "ads" },
];

test("the month totals count one month and one currency", () => {
  assert.equal(expenseMonthTotalCents(rows, "2026-12", "PHP"), 670000);
  assert.equal(expenseMonthTotalCents(rows, "2026-11", "PHP"), 500000);
  assert.equal(expenseMonthTotalCents(rows, "2027-01", "PHP"), 0);
  assert.equal(expenseMonthTotalCents(rows, "2026-12", "USD"), 9999);
});

test("the top three categories are biggest first, then by name", () => {
  const top = expenseTopCategories(rows, "2026-12", "PHP");
  assert.deepEqual(top, [
    { category: "hosting", totalCents: 460000 },
    { category: "stock", totalCents: 120000 },
    { category: "software", totalCents: 90000 },
  ]);
  assert.equal(top.length, 3);
  const tie = expenseTopCategories(
    [
      { spentOn: "2026-12-01", amountCents: 100, currency: "PHP", category: "travel" },
      { spentOn: "2026-12-02", amountCents: 100, currency: "PHP", category: "office" },
    ],
    "2026-12",
    "PHP",
  );
  assert.deepEqual(
    tie.map((row) => row.category),
    ["office", "travel"],
  );
  assert.equal(expenseTopCategories(rows, "2026-12", "PHP", 2).length, 2);
});

test("the list total and the previous month are simple and right", () => {
  assert.equal(expenseListTotalCents(rows, "PHP"), 1170000);
  assert.equal(expenseListTotalCents([], "PHP"), 0);
  assert.equal(previousMonth("2026-01"), "2025-12");
  assert.equal(previousMonth("2026-12"), "2026-11");
  assert.equal(EXPENSE_PAGE_SIZE, 25);
});

test("the categories are the short fixed list with plain names", () => {
  assert.deepEqual([...EXPENSE_CATEGORIES], [
    "software",
    "hosting",
    "ads",
    "subcontractor",
    "stock",
    "hardware",
    "office",
    "travel",
    "other",
  ]);
  for (const category of EXPENSE_CATEGORIES) {
    assert.ok(EXPENSE_CATEGORY_LABEL[category].length > 0, category);
    assert.equal(isExpenseCategory(category), true);
  }
  assert.equal(isExpenseCategory("payroll"), false);
  assert.ok(EXPENSE.add.length > 0);
});

test("the new table is tenant scoped and money matches an invoice", () => {
  const sql = readFileSync("supabase/migrations/20261223160000_expenses.sql", "utf8");
  assert.ok(sql.includes("tenant_id uuid not null references public.tenants (id) on delete cascade"));
  assert.ok(sql.includes("amount_cents bigint not null check (amount_cents > 0)"));
  assert.ok(sql.includes("currency text not null check (currency ~ '^[A-Z]{3}$')"));
  assert.ok(sql.includes("alter table public.expenses enable row level security"));
  assert.ok(sql.includes("using (tenant_id = public.app_current_tenant_id())"));
  assert.ok(sql.includes("revoke all on public.expenses from public, anon, authenticated"));
});

test("the CSV has the named columns and one row per expense", () => {
  assert.deepEqual([...EXPENSE_CSV_HEADERS], [
    "Date",
    "Paid to",
    "Category",
    "Project",
    "Customer",
    "Amount",
    "Currency",
    "Note",
    "Receipt file name",
  ]);
  const rows = expenseCsvRows([
    {
      spentOn: "2026-12-23",
      paidTo: "Host, Inc",
      category: "hosting",
      projectName: "Site build",
      contactName: "Ada Cruz",
      amountCents: 250050,
      currency: "PHP",
      note: "3 months",
      receiptName: "inv-88.pdf",
    },
    {
      spentOn: "2026-12-01",
      paidTo: "Font shop",
      category: "stock",
      projectName: null,
      contactName: null,
      amountCents: 9900,
      currency: "USD",
      note: null,
      receiptName: null,
    },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], [
    "2026-12-23",
    "Host, Inc",
    EXPENSE_CATEGORY_LABEL.hosting,
    "Site build",
    "Ada Cruz",
    "2500.50",
    "PHP",
    "3 months",
    "inv-88.pdf",
  ]);
  assert.deepEqual(rows[1].slice(3, 8), ["", "", "99.00", "USD", ""]);
  assert.equal(rows[1][8], "");
});

test("a receipt link says the file is gone when storage has no file", () => {
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  assert.ok(actions.includes("const found = await tenantFileExists(tenantId, receiptKey);"));
  assert.match(actions, /if \(!found\.data\.exists\) return \{ error: EXPENSE\.receiptGone \};/);
  assert.ok(actions.includes("createSignedTenantFileUrl(tenantId, receiptKey)"));
  assert.ok(actions.includes("isClientRole(role) || !can(role, \"settings.write\")"));
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.ok(panel.includes("expenseReceiptLinkAction(expense.id)"));
  assert.ok(panel.includes("EXPENSE.receiptGone"));
  assert.ok(panel.includes('window.open(link.url, "_blank", "noopener,noreferrer")'));
  assert.ok(panel.includes("anchor.download = link.fileName"));
  assert.ok(panel.includes('<DownloadCsvButton kind="expenses" />'));
});

test("a receipt download name is plain", () => {
  assert.equal(receiptFileName("2026-12-23", "hosting", "Invoice 88.PDF"), "receipt-2026-12-23-hosting.pdf");
  assert.equal(receiptFileName("2026-12-23", "stock", null), "receipt-2026-12-23-stock.pdf");
  assert.equal(receiptFileName("2026-12-23", "ads", "shot.jpeg"), "receipt-2026-12-23-ads.jpeg");
});

test("the page asks for its module and reads one summary", () => {
  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  assert.match(page, /requireFeatureEnabled\(tenant\.id, "expenses", "expenses"\)/);
  assert.match(page, /listExpenseMonthTotals\(supabase, tenant\.id\)/);
  assert.match(page, /listExpenseTotals\(supabase, tenant\.id\)/);
  const modules = readFileSync("lib/modules.ts", "utf8");
  assert.ok(modules.includes('id: "expenses",'));
  assert.ok(modules.includes('{ href: "/expenses", label: "Expenses", icon: "payments", featureId: "expenses" }'));
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  for (const action of ["expense.added", "expense.updated", "expense.deleted"]) {
    assert.ok(actions.includes(`action: "${action}"`), action);
  }
});

test("a failed receipt keeps the saved expense and says so plainly", () => {
  assert.match(EXPENSE.savedNoReceipt, /Saved, but the receipt did not upload/);
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  assert.match(actions, /if \(!uploaded\.ok\) receiptFailed = true;/);
  assert.equal(
    actions.includes("return { error: uploaded.error"),
    false,
    "a saved expense is never reported as not saved",
  );
  assert.match(actions, /return { error: null, id: made\.data\.id, receiptFailed };/);
  assert.match(actions, /return { error: null, receiptFailed };/);
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.match(panel, /if \(result\.receiptFailed\)/);
  assert.match(panel, /EXPENSE\.savedNoReceipt/);
});

test("a long project or customer list says it is cut short, and the export pages through", () => {
  assert.equal(EXPENSE_PICKER_LIMIT, 200);
  assert.match(EXPENSE.projectsCut(240), /first 200 of 240 projects/);
  assert.match(EXPENSE.contactsCut(240), /first 200 of 240 customers/);
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.match(panel, /projectsTotal > projects\.length/);
  assert.match(panel, /contactsTotal > contacts\.length/);
  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  assert.match(page, /select\("id, name", \{ count: "exact" \}\)/);
  const reader = readFileSync("lib/db/expenses.ts", "utf8");
  assert.match(reader, /export async function listAllExpenses/);
  assert.match(reader, /project:projects\(name\)/, "the project join names the real column");
  assert.match(reader, /if \(page\.data\.length < size\) return \{ ok: true, data: rows \};/);
  const exporter = readFileSync("lib/db/list-export.ts", "utf8");
  assert.match(exporter, /await listAllExpenses\(supabase, tenant\.id\)/);
  assert.equal(exporter.includes("listExpensesForSummary"), false, "the export no longer reads a capped set");
});

test("a monthly copy shows no repeat switch", () => {
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.match(panel, /\{editing\?\.repeatSourceId \? \(/);
  assert.match(panel, /setRepeatRule\(expense\.repeatSourceId \? "none" : expense\.repeatRule\)/);
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  assert.match(
    actions,
    /const repeatRule: ExpenseRepeatRule = existing\.data\.repeatSourceId\s*\? "none"\s*: parsed\.data\.repeatRule;/,
  );
});

test("the expense shape groups categories by amount in one currency", async () => {
  const { expenseShape, expenseShapeMonth, expenseShapeWords, categoryLabel } = await import(
    "@/lib/expense-shape"
  );
  assert.equal(expenseShapeMonth("2026-12-26", "this_month"), "2026-12");
  assert.equal(expenseShapeMonth("2026-12-26", "last_month"), "2026-11");
  assert.equal(expenseShapeMonth("2026-01-05", "last_month"), "2025-12");
  const rows = [
    { spentOn: "2026-12-02", category: "hosting", currency: "USD", amountCents: 42000 },
    { spentOn: "2026-12-03", category: " HOSTING ", currency: "USD", amountCents: 2000 },
    { spentOn: "2026-12-04", category: "ads", currency: "USD", amountCents: 30000 },
    { spentOn: "2026-12-05", category: "software", currency: "USD", amountCents: 20000 },
    { spentOn: "2026-12-06", category: "stock", currency: "USD", amountCents: 10000 },
    { spentOn: "2026-12-07", category: "subcontractor", currency: "USD", amountCents: 5000 },
    { spentOn: "2026-12-08", category: "hardware", currency: "USD", amountCents: 4000 },
    { spentOn: "2026-12-09", category: "other", currency: "EUR", amountCents: 99900 },
    { spentOn: "2026-11-09", category: "ads", currency: "USD", amountCents: 11100 },
  ];
  const shape = expenseShape(rows, { month: "2026-12", currency: "USD" });
  assert.equal(shape.totalCents, 113000, "the euro row is never added");
  assert.deepEqual(shape.otherCurrencies, ["EUR"]);
  assert.equal(shape.rows.length, 5);
  assert.equal(shape.rows[0].key, "hosting");
  assert.equal(shape.rows[0].amountCents, 44000);
  assert.equal(shape.rows[0].sharePercent, 39);
  assert.equal(shape.rows[0].label, "Hosting and domains");
  assert.equal(shape.othersCount, 1);
  assert.equal(shape.othersCents, 4000);
  assert.equal(expenseShapeWords(shape.rows[0], "$440"), "Hosting and domains, $440, 39%");
  assert.equal(categoryLabel(""), "No category");
  assert.deepEqual(expenseShape(rows, { month: "2026-12", currency: null }), {
    totalCents: 0,
    rows: [],
    othersCents: 0,
    othersCount: 0,
    otherCurrencies: ["EUR", "USD"],
  });

  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  assert.match(page, /<ExpenseShapeCard shape={shape}/);
  assert.match(page, /expenseShape\(summary\.data, \{ month: shapeMonth, currency: tenant\.currency_code \?\? null \}\)/);
  assert.match(page, /keptCompareWords\(shape\.totalCents, lastMonthShape\.totalCents/);
  const card = readFileSync("components/client/expenses/ExpenseShapeCard.tsx", "utf8");
  assert.match(card, /EXPENSE_SHAPE\.title/);
  assert.match(card, /EXPENSE_SHAPE\.everyoneElse/);
  assert.doesNotMatch(card, /shadow-/);
});
