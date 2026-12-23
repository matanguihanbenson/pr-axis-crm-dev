import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { zonedTimeToUtc } from "@/lib/booking";
import { query, type Result } from "./result";

/**
 * Claim one chase for a sent, unanswered, in-date quote. The update itself is
 * the guard: a quote already chased today, answered, expired, or otherwise
 * changed writes no row, so a second press or a racing answer sends no mail.
 */
export async function claimQuoteChase(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    quoteId: string;
    today: string;
    timeZone: string;
    now: Date;
  },
): Promise<Result<boolean>> {
  const claimedAt = input.now.toISOString();
  const dayStart = zonedTimeToUtc(input.today, "00:00", input.timeZone).toISOString();
  const claimOr = [
    "and(valid_until.is.null,last_chased_at.is.null)",
    `and(valid_until.is.null,last_chased_at.lt.${dayStart})`,
    `and(valid_until.gte.${input.today},last_chased_at.is.null)`,
    `and(valid_until.gte.${input.today},last_chased_at.lt.${dayStart})`,
  ].join(",");
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("quotes")
      .update({ last_chased_at: claimedAt })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.quoteId)
      .eq("status", "sent")
      .is("token_used_at", null)
      .or(claimOr)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data ?? []).length === 1, error: null };
  });
}

/** A failed chase puts back the last chased time it claimed. */
export async function restoreQuoteAfterChase(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    quoteId: string;
    previousLastChasedAt: string | null;
    claimedAt: string;
  },
): Promise<void> {
  await admin
    .from("quotes")
    .update({ last_chased_at: input.previousLastChasedAt })
    .eq("tenant_id", input.tenantId)
    .eq("id", input.quoteId)
    .eq("status", "sent")
    .eq("last_chased_at", input.claimedAt);
}
