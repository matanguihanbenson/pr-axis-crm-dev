import { dollarsFromCents } from "@/lib/business-words";
import type { TenantPlan } from "@/lib/db/types";
import { PAYMENT_PLAN_ORDER, PLAN_LABEL } from "@/lib/plans";

export type PaymentCurrency = "USD" | "PHP";

export type PaymentPlanChangeDirection = "up" | "down";

export type PaymentPlanChangePreview = {
  direction: PaymentPlanChangeDirection;
  currentPlan: TenantPlan;
  targetPlan: TenantPlan;
  currentLabel: string;
  targetLabel: string;
  amountCents: number;
  amountWords: string;
  currency: PaymentCurrency;
  nextAmountCents: number;
  nextAmountWords: string;
  effectiveDateIso: string;
  periodEndIso: string;
  periodEndWords: string;
  confirmation: string;
};

export type PaymentPlanChangeCopyInput = {
  direction: PaymentPlanChangeDirection;
  currentLabel: string;
  targetLabel: string;
  amountWords: string;
  nextAmountWords: string;
  periodEndWords: string;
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
];

export function planRank(plan: string | null | undefined): number {
  return PAYMENT_PLAN_ORDER.indexOf(plan as TenantPlan);
}

export function paymentMoneyWords(cents: number, currency: PaymentCurrency | string): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  if (String(currency).toUpperCase() === "PHP") {
    const whole = Math.floor(safe / 100);
    const rest = safe % 100;
    const amount = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: rest === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(whole + rest / 100);
    return `\u20b1${amount}`;
  }
  return dollarsFromCents(safe);
}

export function paymentMoneyWithCurrency(cents: number, currency: string): string {
  const code = String(currency).trim().toUpperCase() || "USD";
  return `${paymentMoneyWords(cents, code)} ${code}`;
}

function datePartsInZone(
  iso: string | Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
    return { year: get("year"), month: get("month"), day: get("day") };
  } catch {
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
}

export function dayMonthWords(iso: string, timeZone: string): string {
  const { month, day } = datePartsInZone(iso, timeZone);
  return `${day} ${MONTHS[Math.max(0, Math.min(11, month - 1))]}`;
}

export function addOneMonthWords(now: Date, timeZone: string): string {
  const { year, month, day } = datePartsInZone(now, timeZone);
  let nextYear = year;
  let nextMonth = month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const nextDay = Math.min(day, lastDay);
  return `${nextDay} ${MONTHS[nextMonth - 1]}`;
}

export function paymentPlanChangeCopy(input: PaymentPlanChangeCopyInput): string {
  if (input.direction === "up") {
    return `Move to ${input.targetLabel} now? ${input.targetLabel} starts today. The difference for the rest of this month is charged today; if that difference is zero, nothing extra is charged today. The days you already paid on ${input.currentLabel} are not returned. Your next bill is ${input.amountWords} on ${input.periodEndWords}.`;
  }
  return `Move to ${input.targetLabel} at the end of your paid month? You keep ${input.currentLabel} until ${input.periodEndWords}. On ${input.periodEndWords} the account becomes ${input.targetLabel} and the next charge is ${input.nextAmountWords}. Nothing changes today.`;
}

export function planLabelFor(plan: TenantPlan): string {
  return PLAN_LABEL[plan];
}
