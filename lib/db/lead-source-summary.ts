import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildLeadSourceSummary,
  leadSourceWindow,
  type LeadSourcePeriod,
  type LeadSourceRawSummary,
  type LeadSourceSummary,
} from "@/lib/lead-source-summary";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

/** One grouped read for the Leads source strip, held to one business. */
export async function getLeadSourceSummary(
  supabase: SupabaseClient,
  tenantId: string,
  period: LeadSourcePeriod,
  today: string,
  timeZone: string,
): Promise<Result<LeadSourceSummary>> {
  const window = leadSourceWindow(period, today, timeZone);
  const result = await query<LeadSourceRawSummary>(() =>
    supabase
      .rpc("lead_source_summary", {
        p_tenant: tenantId,
        p_start: window.startIso,
        p_end: window.endIso,
        p_previous_start: window.previousStartIso,
        p_previous_end: window.previousEndIso,
      })
      .single<LeadSourceRawSummary>(),
  );
  if (!result.ok) return result;
  if (!result.data || typeof result.data !== "object") {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { stage: "lead-source-summary" } }) };
  }
  return {
    ok: true,
    data: buildLeadSourceSummary(period, window, result.data),
  };
}
