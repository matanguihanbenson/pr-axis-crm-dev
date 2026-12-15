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
