import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildExpenseCategorySummary,
  type ExpenseCategorySummary,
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
export async function getExpenseCategories(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  currency: string | null,
): Promise<Result<ExpenseCategorySummary>> {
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
    data: buildExpenseCategorySummary(
      rows.data.map((row) => ({
        spentOn: row.spent_on,
        category: row.category,
        currency: row.currency,
        amountCents: row.amount_cents,
      })),
      { from: window.from, to: window.to, currency },
    ),
  };
}
