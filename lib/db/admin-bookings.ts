import "server-only";

import type { AppointmentStatus } from "./types";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type TenantWeekVisits = {
  total: number;
  byStatus: Record<AppointmentStatus, number>;
};

const STATUSES: AppointmentStatus[] = ["booked", "confirmed", "completed", "no_show", "cancelled"];

/**
 * D-312. The staff Bookings tab answers "is this week full, and how many visits
 * do we bill?" from counts alone. It reads no title, no contact and no time, so
 * the reader cannot carry a customer to a staff screen even by accident.
 */
export async function countTenantWeekVisits(
  tenantId: string,
  range: { from: string; to: string },
): Promise<Result<TenantWeekVisits>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const counts = await Promise.all(
    STATUSES.map((status) =>
      admin
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("status", status)
        .is("deleted_at", null)
        .gte("starts_at", range.from)
        .lte("starts_at", range.to),
    ),
  );

  const failed = counts.find((row) => row.error);
  if (failed?.error) {
    return {
      ok: false,
      error: new AppError("CRM_APPOINTMENT_READ_FAILED", {
        detail: { message: failed.error.message },
      }),
    };
  }

  const byStatus = Object.fromEntries(
    STATUSES.map((status, index) => [status, counts[index]?.count ?? 0]),
  ) as Record<AppointmentStatus, number>;

  return {
    ok: true,
    data: {
      total: STATUSES.reduce((sum, status) => sum + byStatus[status], 0),
      byStatus,
    },
  };
}
