import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { readOrNull } from "./result";

/** The client links a seen marker is written for. Every other link has no badge. */
export type ClientNavLink = "contacts" | "booking";

export type ClientNavBadges = {
  contacts: number;
  messages: number;
  booking: number;
};

export const EMPTY_CLIENT_NAV_BADGES: ClientNavBadges = {
  contacts: 0,
  messages: 0,
  booking: 0,
};

/**
 * One count per client link that has a badge. Counts are per tenant, not per
 * user, and a module that is off counts nothing: its link is not in the nav.
 */
export async function getClientNavBadges(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
): Promise<ClientNavBadges> {
  const markers = await readOrNull<Array<{ link: string; seen_at: string }>>(
    "nav seen markers unreadable",
    () => supabase.from("tenant_nav_seen").select("link, seen_at").eq("tenant_id", tenantId),
  );

  // A marker that cannot be read must not read as "never seen" and count the
  // whole history, so the two marker-based counts stay at zero instead.
  const seenAt = new Map((markers?.data ?? []).map((row) => [row.link, row.seen_at]));
  const markersReadable = markers !== null;

  const contactsSince = seenAt.get("contacts");
  const bookingSince = seenAt.get("booking");

  const [contacts, messages, booking] = await Promise.all([
    enabledModuleIds.includes("core_crm") && markersReadable
      ? readOrNull<Array<{ id: string }>>("nav badge count failed", () => {
          let request = supabase
            .from("contacts")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .is("deleted_at", null);
          if (contactsSince) request = request.gt("created_at", contactsSince);
          return request;
        })
      : null,
    enabledModuleIds.includes("instant_reply")
      ? readOrNull<Array<{ id: string }>>("nav badge count failed", () =>
          supabase.from("inbox_messages").select("id",{count:"exact",head:true}).eq("tenant_id",tenantId).eq("unread",true),
        )
      : null,
    enabledModuleIds.includes("booking_page") && markersReadable
      ? readOrNull<Array<{ id: string }>>("nav badge count failed", () => {
          let request = supabase
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .eq("is_test", false)
            .neq("status", "cancelled");
          if (bookingSince) request = request.gt("created_at", bookingSince);
          return request;
        })
      : null,
  ]);

  return {
    contacts: contacts?.count ?? 0,
    messages: messages?.count ?? 0,
    booking: booking?.count ?? 0,
  };
}
