import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { HealthWindow, TenantRunHealth } from "@/lib/modules/health";
import { bucketStarts } from "@/lib/health/buckets";
import { summarizeRuns, type RunRecord } from "@/lib/health/series";
import { query, type Result } from "./result";

export async function readTenantRunHealth(
  admin: SupabaseClient,
  tenantId: string,
  window: HealthWindow,
  now = new Date(),
): Promise<Result<TenantRunHealth>> {
  const starts = bucketStarts(window, now);
  const rangeStart = starts[0] ?? now;
  const runs = await query<RunRecord[]>(() =>
    admin
      .from("workflow_runs")
      .select("status, created_at, detail")
      .eq("tenant_id", tenantId)
      .gte("created_at", rangeStart.toISOString())
      .lte("created_at", now.toISOString())
      .limit(10_000)
      .returns<RunRecord[]>(),
  );
  if (!runs.ok) return runs;

  return {
    ok: true,
    data: {
      window,
      generatedAt: now.toISOString(),
      series: summarizeRuns(window, starts, runs.data),
    },
  };
}
