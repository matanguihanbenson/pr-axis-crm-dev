import "server-only";

import { AppError, databaseErrorDetail } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ok, type Result } from "./result";

/** The public booking budget: 10 attempts per address per tenant per hour. */
export const BOOKING_LIMIT = 10;
export const BOOKING_WINDOW_SECONDS = 60 * 60;

export type BookingAttempt = { allowed: boolean; count: number };

function storeFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_BOOKING_ATTEMPT_STORE_FAILED", {
    detail:
      cause === undefined
        ? { reason }
        : {
            reason,
            ...databaseErrorDetail(
              cause as { message: string; code?: string; details?: string; hint?: string },
            ),
          },
  });
}

/**
 * Counts one attempt and says whether it fits the budget. The insert and the
 * count are one transaction under a per-key lock, so two instances cannot both
 * take the last attempt. A caller must refuse the booking when this fails.
 */
export async function recordBookingAttempt(
  ip: string,
  tenantId: string,
): Promise<Result<BookingAttempt>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const { data, error } = await admin
    .rpc("record_booking_attempt", {
      p_ip: ip.trim() || "unknown",
      p_tenant_id: tenantId,
      p_window_seconds: BOOKING_WINDOW_SECONDS,
      p_limit: BOOKING_LIMIT,
    })
    .single<{ allowed: boolean; attempt_count: number }>();

  if (error) return { ok: false, error: storeFailure("record_failed", error) };

  return ok({ allowed: data.allowed, count: data.attempt_count });
}
