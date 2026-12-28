import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildLeadSourceSummary,
  leadSourceBucketKey,
  leadSourceWindow,
  type LeadSourcePeriod,
  type LeadSourceRawRow,
  type LeadSourceRawSummary,
  type LeadSourceSummary,
} from "@/lib/lead-source-summary";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

type WonDealRow = {
  value_amount: number | string | null;
  contact: { source: string | null } | Array<{ source: string | null }> | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Won deal money by source bucket, in cents. One bounded read for the window. */
async function readWonMoneyByBucket(
  supabase: SupabaseClient,
  tenantId: string,
  window: { startIso: string; endIso: string },
): Promise<Result<Map<string, number>>> {
  const rows = await query<WonDealRow[]>(() =>
    supabase
      .from("opportunities")
      .select("value_amount, contact:contacts!inner(source), stage:pipeline_stages!inner(is_won)")
      .eq("tenant_id", tenantId)
      .eq("stage.is_won", true)
      .gte("closed_at", window.startIso)
      .lt("closed_at", window.endIso),
  );
  if (!rows.ok) return rows;
  const byBucket = new Map<string, number>();
  for (const row of rows.data) {
    const contact = one(row.contact);
    const bucket = leadSourceBucketKey(contact?.source ?? null);
    const cents = Math.round(Number(row.value_amount ?? 0) * 100);
    if (!Number.isFinite(cents) || cents <= 0) continue;
    byBucket.set(bucket, (byBucket.get(bucket) ?? 0) + cents);
  }
  return { ok: true, data: byBucket };
}

/**
 * The grouped lead counts, plus the money won on the deals those leads became.
 * The grouped function does not return money, so the deals take one bounded
 * read of their own: no read per row, and no migration in this job.
 */
export async function getLeadSourceSummary(
  supabase: SupabaseClient,
  tenantId: string,
  period: LeadSourcePeriod,
  today: string,
  timeZone: string,
): Promise<Result<LeadSourceSummary>> {
  const window = leadSourceWindow(period, today, timeZone);
  const [counts, money] = await Promise.all([
    query<LeadSourceRawSummary>(() =>
      supabase
        .rpc("lead_source_summary", {
          p_tenant: tenantId,
          p_start: window.startIso,
          p_end: window.endIso,
          p_previous_start: window.previousStartIso,
          p_previous_end: window.previousEndIso,
        })
        .single<LeadSourceRawSummary>(),
    ),
    readWonMoneyByBucket(supabase, tenantId, window),
  ]);
  if (!counts.ok) return counts;
  if (!money.ok) return money;
  if (!counts.data || typeof counts.data !== "object") {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { stage: "lead-source-summary" } }) };
  }

  const sources: LeadSourceRawRow[] = (counts.data.sources ?? []).map((row) => ({
    ...row,
    wonCents: money.data.get(leadSourceBucketKey(row.source ?? null)) ?? 0,
  }));
  // A bucket with money but no lead row in this period still earns a row.
  for (const [bucket, cents] of money.data) {
    if (sources.some((row) => leadSourceBucketKey(row.source ?? null) === bucket)) continue;
    sources.push({ source: bucket === "hand" ? "manual" : bucket, leads: 0, won: 0, wonCents: cents });
  }

  return {
    ok: true,
    data: buildLeadSourceSummary(period, window, { ...counts.data, sources }),
  };
}
