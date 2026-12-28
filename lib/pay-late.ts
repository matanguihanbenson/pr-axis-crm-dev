import { invoiceOverdueDays } from "@/lib/invoice-words";
import type { RangePayment } from "@/lib/range-payments";

export const PAY_LATE_ROWS = 10;

export const PAY_LATE = {
  title: "Who pays late",
  description: "Each client who paid in this range, slowest first.",
  columns: {
    client: "Client",
    paid: "Invoices paid",
    late: "Paid late",
    average: "Average days",
    word: "How late",
  },
  note: "From invoices paid in this range.",
  empty: "No invoices paid in this range.",
  more: (count: number) => `And ${count.toLocaleString("en-US")} more ${count === 1 ? "client" : "clients"}.`,
  noClient: "No client",
  words: {
    onTime: "On time",
    aLittleLate: "A little late",
    late: "Late",
  },
  onlyOne: "Only one invoice.",
  onlyTwo: "Only two invoices.",
} as const;

/** A payment only needs its client and its two days to be timed. */
export type PaymentTiming = Pick<
  RangePayment,
  "contactId" | "clientName" | "paidOn" | "dueDate"
>;

export type PayLateRow = {
  key: string;
  name: string;
  paidCount: number;
  lateCount: number;
  averageDays: number;
  word: string;
  /** "Only one invoice." or "Only two invoices." when the average rests on a few. */
  thinWord: string | null;
};

function dayOf(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = Date.parse(`${value}T12:00:00.000Z`);
  return Number.isFinite(at) ? at : null;
}

/** Days between the due day and the day the money arrived, never below zero. */
export function payLateDays(paidOn: string, dueDate: string): number | null {
  if (!dayOf(paidOn) || !dayOf(dueDate)) return null;
  const late = invoiceOverdueDays(paidOn, dueDate);
  return Math.max(0, late);
}

/** On time, a little late up to seven days, late past that. */
export function payLateWord(averageDays: number): string {
  if (averageDays <= 0) return PAY_LATE.words.onTime;
  if (averageDays <= 7) return PAY_LATE.words.aLittleLate;
  return PAY_LATE.words.late;
}

/**
 * One row per client who paid in the range, slowest average first. A refunded
 * payment never reaches this function, because the read leaves it out.
 */
export function buildPayLate(
  payments: ReadonlyArray<PaymentTiming>,
): { rows: PayLateRow[]; more: number; empty: boolean } {
  const byClient = new Map<
    string,
    { name: string; paidCount: number; lateCount: number; days: number }
  >();

  for (const payment of payments) {
    const days = payLateDays(payment.paidOn, payment.dueDate);
    if (days === null) continue;
    const name = (payment.clientName ?? "").trim();
    const key = payment.contactId ?? `none:${name.toLowerCase()}`;
    const seen = byClient.get(key) ?? {
      name: name || PAY_LATE.noClient,
      paidCount: 0,
      lateCount: 0,
      days: 0,
    };
    seen.paidCount += 1;
    if (days > 0) seen.lateCount += 1;
    seen.days += days;
    byClient.set(key, seen);
  }

  const rows: PayLateRow[] = [...byClient.entries()]
    .map(([key, entry]) => {
      const averageDays = Math.round(entry.days / entry.paidCount);
      return {
        key,
        name: entry.name,
        paidCount: entry.paidCount,
        lateCount: entry.lateCount,
        averageDays,
        word: payLateWord(averageDays),
        thinWord:
          entry.paidCount === 1
            ? PAY_LATE.onlyOne
            : entry.paidCount === 2
              ? PAY_LATE.onlyTwo
              : null,
      };
    })
    .sort(
      (left, right) =>
        right.averageDays - left.averageDays ||
        right.lateCount - left.lateCount ||
        left.name.localeCompare(right.name),
    );

  return {
    rows: rows.slice(0, PAY_LATE_ROWS),
    more: Math.max(0, rows.length - PAY_LATE_ROWS),
    empty: rows.length === 0,
  };
}
