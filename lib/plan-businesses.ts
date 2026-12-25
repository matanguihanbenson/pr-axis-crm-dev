import type { Business } from "@/lib/db/membership";
import type { TenantPlan } from "@/lib/db/types";
import { PLAN_LABEL } from "@/lib/plans";

export const PLAN_BUSINESS_COPY = {
  sectionLabel: "Your businesses",
  rule: "Each business has its own plan and its own business count, and the bill adds them up.",
  current: "you are in this business now",
  switchTo: "switch to it",
} as const;

export type PlanBusinessRow = {
  tenantId: string;
  businessName: string;
  planLabel: string;
  isActive: boolean;
  logoUrl?: string | null;
};

export type PlanBusinessContext = {
  heading: string;
  rows: PlanBusinessRow[];
  rule: string;
};

function isTenantPlan(value: unknown): value is TenantPlan {
  return value === "starter" || value === "crm_system" || value === "full_automate";
}

/**
 * The owner's business context on the plan screen. It is absent for staff and
 * for anyone with one business, so their screen stays as it was.
 */
export function buildPlanBusinessContext(input: {
  role: string | null | undefined;
  activeTenantId: string;
  activeBusinessName: string;
  currentPlan: TenantPlan;
  businesses: ReadonlyArray<
    Pick<Business, "tenantId" | "businessName" | "role" | "isActive" | "logoUrl">
  >;
  plans: Record<string, string | null | undefined>;
}): PlanBusinessContext | null {
  if (input.role !== "client_admin") return null;

  const owned = input.businesses.filter((business) => business.role === "client_admin");
  if (owned.length <= 1) return null;

  const sorted = [...owned].sort((left, right) => {
    const activeOrder =
      Number(right.tenantId === input.activeTenantId) -
      Number(left.tenantId === input.activeTenantId);
    return activeOrder || left.businessName.localeCompare(right.businessName);
  });

  const activeBusiness = sorted.find((business) => business.tenantId === input.activeTenantId);
  const headingName = activeBusiness?.businessName ?? input.activeBusinessName;
  const rows = sorted.map((business): PlanBusinessRow => {
    const isActive = business.tenantId === input.activeTenantId || business.isActive;
    const storedPlan = input.plans[business.tenantId];
    const plan: TenantPlan | null = isActive
      ? input.currentPlan
      : isTenantPlan(storedPlan)
        ? storedPlan
        : null;
    return {
      tenantId: business.tenantId,
      businessName: business.businessName,
      planLabel: plan ? PLAN_LABEL[plan] : "Plan not known",
      isActive,
      logoUrl: business.logoUrl ?? null,
    };
  });

  return {
    heading: `${PLAN_LABEL[input.currentPlan]} for ${headingName}`,
    rows,
    rule: PLAN_BUSINESS_COPY.rule,
  };
}
