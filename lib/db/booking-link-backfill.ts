import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { bookingPageLink } from "@/lib/onboarding";

export type BookingLinkBackfill = {
  updated: number;
  skipped: number;
};

/**
 * Fills the booking link for tenants that have none. A stored value is never
 * replaced, so a custom external link survives, and a second run changes
 * nothing.
 */
export async function backfillBookingLinks(
  admin: SupabaseClient,
  origin: string,
  pageSize = 100,
): Promise<BookingLinkBackfill> {
  let updated = 0;
  let skipped = 0;

  // Service role: an operator backfill must find every business with an empty
  // booking link, so no tenant filter can select the work list.
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin
      .from("tenants")
      .select("id, slug, booking_link")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new AppError("CRM_BOOKING_LINK_BACKFILL_FAILED", {
      detail: { stage: "read", cause: error.message },
    });
    if (!data || data.length === 0) break;

    for (const tenant of data as Array<{ id: string; slug: string; booking_link: string | null }>) {
      if (tenant.booking_link !== null && tenant.booking_link.trim() !== "") {
        skipped += 1;
        continue;
      }

      const write = admin
        .from("tenants")
        .update({ booking_link: bookingPageLink(tenant.slug, origin), updated_at: new Date().toISOString() })
        .eq("id", tenant.id);
      // The empty check repeats on the write, so a link saved since the read
      // is not replaced.
      const { error: writeError } =
        tenant.booking_link === null
          ? await write.is("booking_link", null)
          : await write.eq("booking_link", "");
      if (writeError) {
        throw new AppError("CRM_BOOKING_LINK_BACKFILL_FAILED", {
          detail: { stage: "write", tenantId: tenant.id, cause: writeError.message },
        });
      }
      updated += 1;
    }
  }

  return { updated, skipped };
}
