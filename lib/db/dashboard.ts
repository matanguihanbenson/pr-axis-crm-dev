import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact } from "./types";
import { query, type Result } from "./result";

export type DashboardSnapshot = {
  totalContacts: number;
  newLeadsToday: number;
  repliesWaiting: number;
  bookingsToday: number;
  jobsDoneThisWeek: number;
  leadsBySource: Array<{ source: string; count: number }>;
  needsAttention: Array<Pick<Contact, "id" | "name" | "stage" | "last_activity_at">>;
};

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Every dashboard number is a real count from this tenant's rows. No cached
 * tenant data, no sample figures.
 */
export async function getDashboardSnapshot(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
): Promise<Result<DashboardSnapshot>> {
  return query<DashboardSnapshot>(async () => {
    const today = startOfToday();
    const todayIso = today.toISOString();
    const weekAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000).toISOString();

    // A disabled module's numbers are not counted at all, so its card can be
    // hidden and its query cannot fail the rest of the dashboard.
    const appointmentOn = enabledModuleIds.includes("appointment");
    const instantReplyOn = enabledModuleIds.includes("instant_reply");

    const [
      total,
      newLeads,
      waiting,
      bookings,
      jobsDone,
      bySource,
      attention,
    ] = await Promise.all([
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null),
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .gte("created_at", todayIso),
      instantReplyOn
        ? supabase
            .from("contacts")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .eq("replied", false)
            .gte("created_at", weekAgo)
        : Promise.resolve(null),
      appointmentOn
        ? supabase
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .gte("starts_at", todayIso)
            .lt("starts_at", tomorrow)
            .neq("status", "cancelled")
        : Promise.resolve(null),
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("job_done", true)
        .gte("updated_at", weekAgo),
      supabase
        .from("contacts")
        .select("source")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .gte("created_at", weekAgo),
      supabase
        .from("contacts")
        .select("id, name, stage, last_activity_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .or(`replied.eq.false,last_activity_at.lt.${weekAgo}`)
        .order("last_activity_at", { ascending: true, nullsFirst: true })
        .limit(6),
    ]);

    const firstError =
      total.error ??
      newLeads.error ??
      waiting?.error ??
      bookings?.error ??
      jobsDone.error ??
      bySource.error ??
      attention.error;
    if (firstError) return { data: null, error: firstError };

    const counts = new Map<string, number>();
    for (const row of bySource.data ?? []) {
      const source = (row as { source: string }).source;
      counts.set(source, (counts.get(source) ?? 0) + 1);
    }

    return {
      data: {
        totalContacts: total.count ?? 0,
        newLeadsToday: newLeads.count ?? 0,
        repliesWaiting: waiting?.count ?? 0,
        bookingsToday: bookings?.count ?? 0,
        jobsDoneThisWeek: jobsDone.count ?? 0,
        leadsBySource: [...counts.entries()].map(([source, count]) => ({ source, count })),
        needsAttention: (attention.data ?? []) as DashboardSnapshot["needsAttention"],
      },
      error: null,
    };
  });
}
