import type { TenantPlan } from "@/lib/db/types";

export type PaymentPlanCode = TenantPlan;

/** Existing paid plan codes stay: crm_system is Growth, full_automate is Agency. */
export const PLAN_LABEL: Record<TenantPlan, string> = {
  starter: "Starter",
  crm_system: "Growth",
  full_automate: "Agency",
};

export const PAYMENT_PLAN_LABEL: Record<PaymentPlanCode, string> = PLAN_LABEL;

export const PAYMENT_PLAN_ORDER: readonly PaymentPlanCode[] = [
  "starter",
  "crm_system",
  "full_automate",
];

export const PLAN_AUDIENCE: Record<PaymentPlanCode, string> = {
  starter: "For a single business getting started.",
  crm_system: "For a growing team that runs more than one business.",
  full_automate: "For a larger team that manages many businesses.",
};

export const PLANS: Array<{ value: TenantPlan; label: string }> = [
  { value: "starter", label: PLAN_LABEL.starter },
  { value: "crm_system", label: PLAN_LABEL.crm_system },
  { value: "full_automate", label: PLAN_LABEL.full_automate },
];

export type PlanPanel = {
  label: string;
  scheduled: string | null;
};

function isPlan(value: unknown): value is TenantPlan {
  return value === "starter" || value === "crm_system" || value === "full_automate";
}

/** Quiet account plan label, plus a pending scheduled change when one is set. */
export function planPanelLabel(
  plan: unknown,
  scheduledPlan?: unknown,
  scheduledPlanAt?: string | null,
  timeZone = "Asia/Manila",
): PlanPanel | null {
  if (!isPlan(plan)) return null;
  let scheduled: string | null = null;
  if (isPlan(scheduledPlan) && scheduledPlan !== plan && scheduledPlanAt) {
    const when = new Date(scheduledPlanAt);
    if (!Number.isNaN(when.getTime())) {
      try {
        const date = new Intl.DateTimeFormat("en-GB", {
          day: "numeric",
          month: "long",
          timeZone,
        }).format(when);
        scheduled = `${PLAN_LABEL[scheduledPlan]} from ${date}`;
      } catch {
        scheduled = null;
      }
    }
  }
  return { label: `${PLAN_LABEL[plan]} plan`, scheduled };
}

/** One-line plan subtext: the pending change when set, otherwise the current plan. */
export function planCompactLabel(
  plan: { label: string; scheduled?: string | null } | null | undefined,
): string | null {
  if (!plan) return null;
  return plan.scheduled ?? plan.label;
}
