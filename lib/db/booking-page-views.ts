import "server-only";

import { AppError, databaseErrorDetail } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ok, type Result } from "./result";

/**
 * The public booking page budget: 30 page reads per address per slug per
 * minute. It is a read guard, not the booking write limit, so the budget is
 * larger and the window is short. The page is cached by the hosting layer when
 * one is configured, so a normal visit costs one read.
 */
export const BOOKING_PAGE_LIMIT = 30;
export const BOOKING_PAGE_WINDOW_SECONDS = 60;

export type BookingPageView = { allowed: boolean; count: number };

function storeFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_BOOKING_ATTEMPT_STORE_FAILED", {
    detail:
      cause === undefined
        ? { reason, scope: "booking_page" }
        : {
            reason,
            scope: "booking_page",
            ...databaseErrorDetail(
              cause as { message: string; code?: string; details?: string; hint?: string },
            ),
          },
  });
}

/**
 * Counts one page read and says whether it fits the budget. A caller must
 * refuse the page when this fails: a store that cannot count cannot tell a
 * visitor from a flood, and the page render is the expensive part.
 */
export async function recordBookingPageView(
  ip: string,
  slug: string,
): Promise<Result<BookingPageView>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const { data, error } = await admin
    .rpc("record_booking_page_view", {
      p_ip: ip.trim() || "unknown",
      p_slug: slug.trim() || "unknown",
      p_window_seconds: BOOKING_PAGE_WINDOW_SECONDS,
      p_limit: BOOKING_PAGE_LIMIT,
    })
    .single<{ allowed: boolean; view_count: number }>();

  if (error) return { ok: false, error: storeFailure("record_failed", error) };

  return ok({ allowed: data.allowed, count: data.view_count });
}
