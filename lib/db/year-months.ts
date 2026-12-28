import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { YearMonthSource } from "@/lib/year-months";
import { getReportMoney } from "./reports-money";
import type { Result } from "./result";

function monthBounds(key: string): { from: string; to: string } {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${key}-01`, to: `${key}-${String(lastDay).padStart(2, "0")}` };
}

/**
 * The year month by month, from the same read the money block above uses, run
 * once for each month so the rows and the year totals cannot disagree.
 */
export async function getYearMonths(
  supabase: SupabaseClient,
  tenantId: string,
  months: ReadonlyArray<{ key: string; label: string }>,
  currency: string | null,
): Promise<Result<Array<{ currency: string; months: YearMonthSource[] }>>> {
  const results = await Promise.all(
    months.map((month) => {
      const bounds = monthBounds(month.key);
      return getReportMoney(supabase, tenantId, { ...bounds, currency });
    }),
  );
  const failed = results.find((result) => !result.ok);
  if (failed && !failed.ok) return failed;

  const byCurrency = new Map<string, YearMonthSource[]>();
  months.forEach((month, index) => {
    const result = results[index];
    if (!result || !result.ok) return;
    for (const row of result.data) {
      const list = byCurrency.get(row.currency) ?? [];
      list.push({
        key: month.key,
        label: month.label,
        inCents: row.inCents,
        outCents: row.outCents,
      });
      byCurrency.set(row.currency, list);
    }
  });
  return {
    ok: true,
    data: [...byCurrency.entries()].map(([code, list]) => ({ currency: code, months: list })),
  };
}
