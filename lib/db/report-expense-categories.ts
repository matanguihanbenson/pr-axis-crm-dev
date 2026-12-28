import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildExpenseCategorySummary,
  expenseCategoryTotals,
  type ExpenseCategorySummary,
  type ExpenseCategoryTotal,
} from "@/lib/report-expense-categories";
import { query, type Result } from "./result";

type ExpenseRow = {
  spent_on: string;
  category: string | null;
  currency: string | null;
  amount_cents: number | string;
};

/**
 * One bounded read of the window's expenses, grouped in one place. The range
 * is the business's own calendar days, so the caller passes those days.
 */
type ExpenseInput = {
  spentOn: string;
  category: string | null;
  currency: string | null;
  amountCents: number | string;
};

async function readExpenseRows(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
): Promise<Result<ExpenseInput[]>> {
  const rows = await query<ExpenseRow[]>(() =>
    supabase
      .from("expenses")
      .select("spent_on, category, currency, amount_cents")
      .eq("tenant_id", tenantId)
      .gte("spent_on", window.from)
      .lte("spent_on", window.to),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      spentOn: row.spent_on,
      category: row.category,
      currency: row.currency,
      amountCents: row.amount_cents,
    })),
  };
}

export async function getExpenseCategories(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  currency: string | null,
): Promise<Result<ExpenseCategorySummary>> {
  const rows = await readExpenseRows(supabase, tenantId, window);
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: buildExpenseCategorySummary(rows.data, {
      from: window.from,
      to: window.to,
      currency,
    }),
  };
}

/** Every category of the window, for the tax pack. Same read, no row cap. */
export async function getExpenseCategoryTotals(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  currency: string | null,
): Promise<Result<ExpenseCategoryTotal>> {
  const rows = await readExpenseRows(supabase, tenantId, window);
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: expenseCategoryTotals(rows.data, { from: window.from, to: window.to, currency }),
  };
}
