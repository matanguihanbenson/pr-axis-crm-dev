import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  REPORT_TIME_MAX_ROWS,
  REPORT_TIME_PAGE_SIZE,
  mapReportTime,
  type ReportTimeData,
  type ReportTimeRange,
} from "@/lib/report-time";
import { query, type Result } from "./result";

type RawReportTime = {
  totalMinutes?: unknown;
  peopleCount?: unknown;
  projectsCount?: unknown;
  projects?: unknown;
  people?: unknown;
};

function limitFor(value: number | undefined): number {
  const requested = value ?? REPORT_TIME_PAGE_SIZE;
  if (!Number.isFinite(requested) || requested <= REPORT_TIME_PAGE_SIZE) {
    return REPORT_TIME_PAGE_SIZE;
  }
  return Math.min(
    REPORT_TIME_MAX_ROWS,
    Math.max(
      REPORT_TIME_PAGE_SIZE,
      Math.ceil(requested / REPORT_TIME_PAGE_SIZE) * REPORT_TIME_PAGE_SIZE,
    ),
  );
}

/**
 * The Time report in one call. `reports_time` takes the business from the
 * session, filters logged entries with minutes present, and returns totals and
 * the first page of 25 rows in each group.
 */
export async function getReportTime(
  supabase: SupabaseClient,
  options: {
    range: ReportTimeRange;
    projectLimit?: number;
    personLimit?: number;
  },
): Promise<Result<ReportTimeData>> {
  const projectLimit = limitFor(options.projectLimit);
  const personLimit = limitFor(options.personLimit);
  const result = await query<RawReportTime>(() =>
    supabase
      .rpc("reports_time", {
        p_from: options.range.from,
        p_to: options.range.to,
        p_project_limit: projectLimit,
        p_person_limit: personLimit,
      })
      .single<RawReportTime>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: mapReportTime(result.data, options.range) };
}
