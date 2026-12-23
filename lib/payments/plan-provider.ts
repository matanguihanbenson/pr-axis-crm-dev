import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { readPolarSubscription } from "./polar";
import type { PaymentProviderId } from "./types";

export type PlanProviderState = {
  /** The provider the live answer names, or null when no plan is live. */
  provider: PaymentProviderId | null;
  periodEnd: string | null;
  /** False when the provider could not be reached, so the stored answer stands. */
  checked: boolean;
};

/**
 * The live provider answer for the plan card. The page paints the stored plan
 * first and swaps in this answer when it returns; a failed read never fails the
 * page, and nothing here writes the health log.
 */
export async function readPlanProviderState(
  admin: SupabaseClient | null,
  stored: { provider: PaymentProviderId | null; periodEnd: string | null },
  subscriptionId: string | null,
): Promise<PlanProviderState> {
  if (!subscriptionId) {
    return { provider: stored.provider, periodEnd: stored.periodEnd, checked: true };
  }
  const live = await readPolarSubscription(subscriptionId);
  if (!live.ok) {
    return { provider: stored.provider, periodEnd: stored.periodEnd, checked: false };
  }
  const liveStatus = live.data.status === "active" || live.data.status === "trialing";
  return {
    provider: liveStatus ? "polar" : null,
    periodEnd: live.data.currentPeriodEnd ?? stored.periodEnd,
    checked: true,
  };
}
