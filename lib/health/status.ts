import type { TenantHealthRow } from "@/lib/db/health";

export type TenantHealthState = "healthy" | "degraded" | "down";

type HealthInput = Pick<
  TenantHealthRow,
  "open_errors" | "last_heartbeat" | "messages_failed_24h"
>;

export function tenantHealthState(row: HealthInput): TenantHealthState {
  if (row.open_errors > 0 || !row.last_heartbeat) return "down";
  if (row.messages_failed_24h > 0) return "degraded";
  return "healthy";
}
