import { formatMoney } from "@/lib/utils/money";

/**
 * Why a total moved. A refund counts in the period of the day the money went
 * back, never the day the payment arrived, so a payment received in October
 * and refunded in November is a November refund.
 */
export function refundDay(at: string | null | undefined): string | null {
  if (!at) return null;
  const day = at.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function refundInPeriod(
  at: string | null | undefined,
  from: string,
  to: string,
): boolean {
  const day = refundDay(at);
  if (!day) return false;
  return day >= from && day <= to;
}

/**
 * One quiet line under the received total, or nothing when no money came back.
 * `when` is plain words such as "this month" or "in this range".
 */
export function refundedLineWords(
  cents: number | null | undefined,
  currency: string | null,
  when: string,
): string | null {
  const amount = Number(cents ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return `${formatMoney(Math.round(amount) / 100, currency)} refunded ${when}.`;
}
