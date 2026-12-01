import { bucketIndex, bucketLabels } from "./buckets";
import {
  SLOW_RUN_MS,
  type HealthWindow,
  type ModuleRunBucket,
  type RunSeries,
} from "@/lib/modules/health";

export type RunRecord = {
  status: "ok" | "skipped" | "failed";
  created_at: string;
  detail: Record<string, unknown> | null;
};

function durationMs(detail: Record<string, unknown> | null): number | null {
  const value = detail?.durationMs;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function summarizeRuns(
  window: HealthWindow,
  starts: readonly Date[],
  runs: readonly RunRecord[],
): RunSeries {
  const buckets: ModuleRunBucket[] = starts.map((start) => ({
    startsAt: start.toISOString(),
    ...bucketLabels(start, window),
    successful: 0,
    failed: 0,
    slow: 0,
  }));

  for (const run of runs) {
    const index = bucketIndex(new Date(run.created_at).getTime(), starts);
    const bucket = buckets[index];
    if (!bucket) continue;
    if (run.status === "failed") {
      bucket.failed += 1;
    } else if (run.status === "ok") {
      const duration = durationMs(run.detail);
      if (duration !== null && duration >= SLOW_RUN_MS) bucket.slow += 1;
      else bucket.successful += 1;
    }
  }

  return {
    buckets,
    successful: buckets.reduce((total, bucket) => total + bucket.successful, 0),
    failed: buckets.reduce((total, bucket) => total + bucket.failed, 0),
    slow: buckets.reduce((total, bucket) => total + bucket.slow, 0),
    total: buckets.reduce(
      (total, bucket) => total + bucket.successful + bucket.failed + bucket.slow,
      0,
    ),
  };
}
