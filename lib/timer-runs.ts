/**
 * The one line a timer run may leave. A run that found nothing to do answers
 * null, so an idle timer writes no row and no log line. The message stays
 * short because the row already carries the route, the outcome and the time.
 */
export type TimerRunCounts = {
  /** Webhook deliveries that left the app. */
  sent?: number;
  /** Automation steps that finished or a visit reminder that was scheduled. */
  ok?: number;
  /** Work the run passed over, such as a paused automation or a spent budget. */
  skipped?: number;
  /** Work the run tried and could not finish. */
  failed?: number;
};

export type TimerRunLine = {
  route: string;
  outcome: "ok" | "failed";
  message: string;
};

function count(value: number | undefined): number {
  return Number.isFinite(value) && (value ?? 0) > 0 ? Math.trunc(value as number) : 0;
}

export function timerRunLine(
  route: string,
  counts: TimerRunCounts,
): TimerRunLine | null {
  const sent = count(counts.sent);
  const ok = count(counts.ok);
  const skipped = count(counts.skipped);
  const failed = count(counts.failed);

  if (sent + ok + skipped + failed === 0) return null;

  const parts: string[] = [];
  if (sent > 0) parts.push(`${sent} sent`);
  if (ok > 0) parts.push(`${ok} done`);
  if (skipped > 0) parts.push(`${skipped} skipped`);
  if (failed > 0) parts.push(`${failed} failed`);

  return {
    route,
    outcome: failed > 0 ? "failed" : "ok",
    message: parts.join(", "),
  };
}
