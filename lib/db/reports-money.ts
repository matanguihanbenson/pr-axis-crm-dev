import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { buildReportMoney, type ReportMoneyTotals } from "@/lib/report-money";
import { query, type Result } from "./result";

type RawSummary = { rows?: unknown };

/**
 * One read for the Reports money block: money in and money out for the range,
 * per currency, summed by the database. It never runs one query per currency.
 */
export async function getReportMoney(
  supabase: SupabaseClient,
  tenantId: string,
  options: { from: string; to: string; currency: string | null },
): Promise<Result<ReportMoneyTotals[]>> {
  const result = await query<RawSummary>(() =>
    supabase
      .rpc("reports_money_summary", {
        p_tenant: tenantId,
        p_from: options.from,
        p_to: options.to,
      })
      .single<RawSummary>(),
  );
  if (!result.ok) return result;
  if (!result.data || typeof result.data !== "object") {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", { detail: { stage: "reports-money-summary" } }),
    };
  }
  return { ok: true, data: buildReportMoney(result.data.rows, options.currency) };
}
