import type { SupabaseClient } from "@supabase/supabase-js";
import type { HealthEvent } from "./types";
import { query, type Result } from "./result";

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
