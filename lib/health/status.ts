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

export type ModuleHealthState = TenantHealthState | "idle" | "off";

export function moduleHealthState(input: {
  platformEnabled: boolean;
  openErrors: number;
  warnings: number;
  failedRuns: number;
  totalRuns: number;
}): ModuleHealthState {
  if (!input.platformEnabled) return "off";
  if (input.openErrors > 0) return "down";
  if (input.warnings > 0 || input.failedRuns > 0) return "degraded";
  if (input.totalRuns > 0) return "healthy";
  return "idle";
}
