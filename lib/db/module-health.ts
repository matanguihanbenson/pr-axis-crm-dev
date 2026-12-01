import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { HealthWindow, ModuleRunHealth, ModuleRunSeries } from "@/lib/modules/health";
import { bucketStarts } from "@/lib/health/buckets";
import { summarizeRuns, type RunRecord } from "@/lib/health/series";
import { MODULES } from "@/lib/modules";
import { query, type Result } from "./result";

type WorkflowRunRow = RunRecord & {
  workflow: string;
};

export async function readModuleRunHealth(
  admin: SupabaseClient,
  window: HealthWindow,
  now = new Date(),
): Promise<Result<ModuleRunHealth>> {
  const starts = bucketStarts(window, now);
  const rangeStart = starts[0] ?? now;
  const runs = await query<WorkflowRunRow[]>(() =>
    admin
      .from("workflow_runs")
      .select("workflow, status, created_at, detail")
      .gte("created_at", rangeStart.toISOString())
      .lte("created_at", now.toISOString())
      .limit(10_000)
      .returns<WorkflowRunRow[]>(),
  );
  if (!runs.ok) return runs;

  const moduleSeries: ModuleRunSeries[] = MODULES.map((module) => ({
    moduleId: module.id,
    ...summarizeRuns(
      window,
      starts,
      runs.data.filter((run) => module.workflows.includes(run.workflow)),
    ),
  }));

  return {
    ok: true,
    data: {
      window,
      generatedAt: now.toISOString(),
      modules: moduleSeries,
    },
  };
}
