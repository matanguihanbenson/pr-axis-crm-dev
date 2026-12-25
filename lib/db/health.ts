import type { SupabaseClient } from "@supabase/supabase-js";
import type { HealthEvent } from "./types";
import { query, type Result } from "./result";

/**
 * Praxis admin staff read: the health screen lists every business, so no tenant
 * filter applies. RLS admits only a praxis_admin to health_events, and the
 * client detail passes a tenantId to narrow one business.
 */
export async function listHealthEvents(
  supabase: SupabaseClient,
  filters: { tenantId?: string; severity?: string; openOnly?: boolean } = {},
): Promise<Result<HealthEvent[]>> {
  return query<HealthEvent[]>(() => {
    let request = supabase
      .from("health_events")
      .select("*")
      .order("last_seen_at", { ascending: false })
      .limit(200);
    if (filters.tenantId) request = request.eq("tenant_id", filters.tenantId);
    if (filters.severity) request = request.eq("severity", filters.severity);
    if (filters.openOnly) request = request.is("resolved_at", null);
    return request;
  });
}

/**
 * Praxis admin staff action: one event id from the health screen. RLS admits
 * only a praxis_admin to health_events, so a client request updates nothing.
 */
export async function resolveHealthEvent(
  supabase: SupabaseClient,
  eventId: string,
  resolvedBy: string,
): Promise<Result<HealthEvent>> {
  return query<HealthEvent>(() =>
    supabase
      .from("health_events")
      .update({ resolved_at: new Date().toISOString(), resolved_by: resolvedBy })
      .eq("id", eventId)
      .select("*")
      .single<HealthEvent>(),
  );
}

/**
 * The timer lines from our own table, so the health screen never searches the
 * database log. An empty timer writes no row, so a quiet day is a short list.
 */
export async function listTimerRuns(
  supabase: SupabaseClient,
  limit = 20,
): Promise<Result<TimerRunRow[]>> {
  return query<TimerRunRow[]>(() =>
    supabase
      .from("timer_runs")
      .select("id, route, outcome, message, ran_at")
      .order("ran_at", { ascending: false })
      .limit(limit),
  );
}

export type TimerRunRow = {
  id: string;
  route: string;
  outcome: "ok" | "failed";
  message: string;
  ran_at: string;
};

export type TenantHealthRow = {
  tenant_id: string;
  business_name: string;
  status: string;
  plan: string;
  provider: string;
  a2p_status: string;
  last_heartbeat: string | null;
  messages_sent_24h: number;
  messages_failed_24h: number;
  open_errors: number;
};

/**
 * Admin health rows come from the tenant_health() metadata function, never from
 * business tables. The function itself rejects non-admin callers.
 */
export async function listTenantHealth(
  supabase: SupabaseClient,
): Promise<Result<TenantHealthRow[]>> {
  return query<TenantHealthRow[]>(() => supabase.rpc("tenant_health"));
}
