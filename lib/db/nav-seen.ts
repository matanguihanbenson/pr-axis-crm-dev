import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClientNavLink } from "./nav-badges";

/**
 * Best-effort: a failed marker write only means the badge clears on the next
 * visit, so the page still renders and no error reaches the client.
 */
export async function markNavLinkSeen(
  supabase: SupabaseClient,
  tenantId: string,
  link: ClientNavLink,
): Promise<void> {
  try {
    const now = new Date().toISOString();
    const { error } = await supabase.from("tenant_nav_seen").upsert(
      { tenant_id: tenantId, link, seen_at: now, updated_at: now },
      { onConflict: "tenant_id,link" },
    );
    if (error) console.error("nav seen marker not saved", error.message);
  } catch (cause) {
    console.error("nav seen marker not saved", cause);
  }
}
