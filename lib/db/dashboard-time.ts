import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { mapDashboardWeek, type DashboardWeekData } from "@/lib/dashboard-time";
import type { Role } from "@/lib/db/types";
import { query, type Result } from "./result";

/** One RPC for the week: the function takes the business and person from the session. */
export async function getDashboardTimeWeek(
  supabase: SupabaseClient,
  options: { role: Role },
): Promise<Result<DashboardWeekData>> {
  const result = await query<unknown>(async () => {
    const { data, error } = await supabase.rpc("dashboard_time_week");
    return { data, error };
  });
  if (!result.ok) return result;
  return { ok: true, data: mapDashboardWeek(result.data, options.role) };
}
