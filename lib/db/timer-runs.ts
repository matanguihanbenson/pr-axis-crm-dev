import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { timerRunLine, type TimerRunCounts } from "@/lib/timer-runs";

/**
 * Writes the run's one line, or nothing when the run found nothing to do. A
 * failed write is reported on the server and never fails the run that did the
 * work.
 */
export async function recordTimerRun(
  admin: SupabaseClient,
  route: string,
  counts: TimerRunCounts,
  now = new Date(),
): Promise<void> {
  const line = timerRunLine(route, counts);
  if (!line) return;

  try {
    const { error } = await admin
      .from("timer_runs")
      .insert({ ...line, ran_at: now.toISOString() });
    if (error) console.error("[timer_run_write_failed]", line.route, error.message);
  } catch (cause) {
    console.error(
      "[timer_run_write_failed]",
      line.route,
      cause instanceof Error ? cause.message : String(cause),
    );
  }
}
