import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantPlan } from "@/lib/db/types";
import { readPolarSubscription, resolvePolarProduct } from "./polar";
import type { PaymentProviderId } from "./types";

export type PlanProviderState = {
  /** The provider the live answer names, or null when no plan is live. */
  provider: PaymentProviderId | null;
  periodEnd: string | null;
  /**
   * The plan Polar holds for the next cycle, mapped from the product on its
   * pending update. It is here because Polar can hold a change this app never
   * recorded, such as one made on the Polar dashboard.
   */
  pendingPlan: TenantPlan | null;
  pendingAt: string | null;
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
    return {
      provider: stored.provider,
      periodEnd: stored.periodEnd,
      pendingPlan: null,
      pendingAt: null,
      checked: true,
    };
  }
  const live = await readPolarSubscription(subscriptionId);
  if (!live.ok) {
    return {
      provider: stored.provider,
      periodEnd: stored.periodEnd,
      pendingPlan: null,
      pendingAt: null,
      checked: false,
    };
  }
  const liveStatus = live.data.status === "active" || live.data.status === "trialing";
  const pending = live.data.pendingUpdate;
  let pendingPlan: TenantPlan | null = null;
  if (pending?.productId) {
    const mapping = await resolvePolarProduct(pending.productId);
    if (mapping?.kind === "plan_upgrade") pendingPlan = mapping.plan;
  }
  return {
    provider: liveStatus ? "polar" : null,
    periodEnd: live.data.currentPeriodEnd ?? stored.periodEnd,
    pendingPlan,
    pendingAt: pending?.appliesAt ?? null,
    checked: true,
  };
}
