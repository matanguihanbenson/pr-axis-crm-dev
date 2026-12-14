import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, dateInZone, zonedTimeToUtc } from "@/lib/booking";
import type { Contact, LeadSource } from "./types";
import { query, type Result } from "./result";

export type DashboardStats = {
  totalContacts: number;
  newLeadsToday: number;
  repliesWaiting: number;
  bookingsToday: number;
  jobsDoneThisWeek: number;
};

export type AttentionContact = Pick<Contact, "id" | "name" | "last_activity_at">;

/**
 * One promise per section, so a failed query paints its own inline error and
 * the sections that loaded still render.
 */
export type DashboardSnapshot = {
  stats: Promise<Result<DashboardStats>>;
  leadsBySource: Promise<Result<Array<{ source: string; count: number }>>>;
  needsAttention: Promise<Result<AttentionContact[]>>;
};

const LEAD_SOURCES: LeadSource[] = ["form", "webchat", "missed_call", "email", "manual", "import"];

export function dashboardWindow(now: Date, timeZone: string) {
  const today = dateInZone(now, timeZone);
  const midnight = (offset: number) => zonedTimeToUtc(addDays(today, offset), "00:00", timeZone);
  return { dayStart: midnight(0), dayEnd: midnight(1), weekStart: midnight(-6) };
}

/**
 * New contacts from the last week that nobody has replied to yet and that have
 * at least one message, so this count cannot disagree with the Messages inbox
 * it labels. A contact with no messages has no thread there.
 */
function countRepliesWaiting(supabase: SupabaseClient, tenantId: string, weekAgo: string) {
  return supabase
    .from("contacts")
    .select("id, messages!inner(id)", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .eq("replied", false)
    .gte("created_at", weekAgo);
}

/**
 * Every dashboard number is a real count from this tenant's rows. No cached
 * tenant data, no sample figures.
 */
export function getDashboardSnapshot(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  now = new Date(),
): DashboardSnapshot {
  const { dayStart, dayEnd, weekStart } = dashboardWindow(now, timeZone);
  const todayIso = dayStart.toISOString();
  const weekAgo = weekStart.toISOString();
  const tomorrow = dayEnd.toISOString();

  // A disabled module's numbers are neither counted nor painted, so its query
  // cannot fail a section that the module does not own.
  const appointmentOn = enabledModuleIds.includes("appointment");
  const instantReplyOn = enabledModuleIds.includes("instant_reply");
  const reportingOn = enabledModuleIds.includes("reporting");
  const nurtureOn = enabledModuleIds.includes("nurture");

  const stats = query<DashboardStats>(async () => {
    const [total, newLeads, waiting, bookings, jobsDone] = await Promise.all([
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
      instantReplyOn ? countRepliesWaiting(supabase, tenantId, weekAgo) : Promise.resolve(null),
      appointmentOn
        ? supabase
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .eq("is_test", false)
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
    ]);

    const error =
      total.error ?? newLeads.error ?? waiting?.error ?? bookings?.error ?? jobsDone.error;
    if (error) return { data: null, error };

    return {
      data: {
        totalContacts: total.count ?? 0,
        newLeadsToday: newLeads.count ?? 0,
        repliesWaiting: waiting?.count ?? 0,
        bookingsToday: bookings?.count ?? 0,
        jobsDoneThisWeek: jobsDone.count ?? 0,
      },
      error: null,
    };
  });

  const leadsBySource = query<Array<{ source: string; count: number }>>(async () => {
    if (!reportingOn) return { data: [], error: null };

    const counts = await Promise.all(
      LEAD_SOURCES.map((source) =>
        supabase
          .from("contacts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .eq("source", source)
          .gte("created_at", weekAgo),
      ),
    );

    const error = counts.find((row) => row.error)?.error;
    if (error) return { data: null, error };

    return {
      data: LEAD_SOURCES.map((source, index) => ({
        source,
        count: counts[index]?.count ?? 0,
      })).filter((row) => row.count > 0),
      error: null,
    };
  });

  const needsAttention = query<AttentionContact[]>(async () => {
    // The reply branch belongs to instant replies and the quiet branch to
    // follow-up, so a tenant with neither is asked nothing.
    if (!instantReplyOn && !nurtureOn) return { data: [], error: null };

    let request = supabase
      .from("contacts")
      .select("id, name, last_activity_at")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);

    if (instantReplyOn && nurtureOn) {
      request = request.or(`replied.eq.false,last_activity_at.lt.${weekAgo}`);
    } else if (instantReplyOn) {
      request = request.eq("replied", false);
    } else {
      request = request.lt("last_activity_at", weekAgo);
    }

    const { data, error } = await request
      .order("last_activity_at", { ascending: true, nullsFirst: true })
      .limit(6);
    if (error) return { data: null, error };
    return { data: (data ?? []) as AttentionContact[], error: null };
  });

  return { stats, leadsBySource, needsAttention };
}
