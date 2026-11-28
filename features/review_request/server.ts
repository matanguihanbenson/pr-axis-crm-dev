import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "@/lib/db/result";
import type { Contact } from "@/lib/db/types";

/** Contacts who have been asked for a review, newest request first. */
export async function listReviewRequests(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Contact[]>> {
  return query<Contact[]>(() =>
    supabase
      .from("contacts")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .not("review_link_sent_at", "is", null)
      .order("review_link_sent_at", { ascending: false })
      .limit(100),
  );
}
