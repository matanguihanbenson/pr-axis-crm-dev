import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { lastTouchWords, type LeadsPage } from "@/lib/db/leads-content";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * The newest activity row per lead, read for this business only. The activity
 * log names its contact by label, so the rows are matched on that label. This
 * uses the service role because the log is owner-readable; the tenant id is
 * always applied to the read.
 */
export async function withLastTouch(
  supabase: SupabaseClient,
  tenantId: string,
  data: LeadsPage,
  timeZone: string,
  now = new Date(),
): Promise<LeadsPage> {
  const names = [...new Set(data.groups.flatMap((group) => group.rows.map((row) => row.name)))];
  if (names.length === 0) return data;

  const read = getAdminSupabase() ?? supabase;
  const { data: rows, error } = await read
    .from("activity_log")
    .select("target_label, created_at")
    .eq("tenant_id", tenantId)
    .eq("target_type", "contact")
    .in("target_label", names)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error || !rows) return data;

  const newest = new Map<string, string>();
  for (const row of rows as Array<{ target_label: string; created_at: string }>) {
    if (!newest.has(row.target_label)) newest.set(row.target_label, row.created_at);
  }

  return {
    ...data,
    groups: data.groups.map((group) => ({
      ...group,
      rows: group.rows.map((row) => {
        const touch = newest.get(row.name);
        return touch ? { ...row, lastTouchWords: lastTouchWords(touch, timeZone, now) } : row;
      }),
    })),
  };
}
