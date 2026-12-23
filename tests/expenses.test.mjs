import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  EXPENSE,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_PAGE_SIZE,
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

test("the page asks for its module and reads one summary", () => {
  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  assert.match(page, /requireFeatureEnabled\(tenant\.id, "expenses", "expenses"\)/);
  assert.match(page, /listExpensesForSummary\(supabase, tenant\.id\)/);
  const modules = readFileSync("lib/modules.ts", "utf8");
  assert.ok(modules.includes('id: "expenses",'));
  assert.ok(modules.includes('{ href: "/expenses", label: "Expenses", icon: "payments", featureId: "expenses" }'));
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  for (const action of ["expense.added", "expense.updated", "expense.deleted"]) {
    assert.ok(actions.includes(`action: "${action}"`), action);
  }
});
