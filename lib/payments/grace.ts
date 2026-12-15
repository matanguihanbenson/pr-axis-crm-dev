import type { TenantPlan } from "@/lib/db/types";

export type PaymentGraceState = "current" | "grace" | "dropped";

export type PaymentGraceInfo = {
  state: PaymentGraceState;
  plan: TenantPlan;
  failedAt: string | null;
  graceEndsAt: string | null;
  restorePlan: TenantPlan | null;
  daysLeft: number;
  readOnlyAt: string | null;
};

export type PaymentGraceBannerModel = {
  line: string;
  daysLeftLine: string;
  daysLeft: number;
  endsOn: string;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** The real calendar day of the grace end, as "24 December". */
export function graceDayLabel(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function paymentGraceBanner(info: PaymentGraceInfo | null | undefined): PaymentGraceBannerModel | null {
  if (!info || info.state !== "grace" || !info.graceEndsAt) return null;
  const day = graceDayLabel(info.graceEndsAt);
  if (!day) return null;
  const daysLeft = Math.max(1, Math.floor(info.daysLeft));
  return {
    line: `Your payment did not go through. Update your card before ${day}, or the plan drops to Starter.`,
    daysLeftLine: daysLeft === 1 ? "1 day left." : `${daysLeft} days left.`,
    daysLeft,
    endsOn: day,
  };
}
