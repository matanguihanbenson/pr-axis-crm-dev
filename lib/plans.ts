import type { TenantPlan } from "@/lib/db/types";

export const PLAN_LABEL: Record<TenantPlan, string> = {
  crm_system: "CRM System",
  full_automate: "Full Automate",
};

export const PLANS: Array<{ value: TenantPlan; label: string }> = [
  { value: "crm_system", label: PLAN_LABEL.crm_system },
  { value: "full_automate", label: PLAN_LABEL.full_automate },
];
