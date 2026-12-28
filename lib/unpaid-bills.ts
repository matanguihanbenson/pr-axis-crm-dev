import { formatMoney } from "@/lib/utils/money";
import { paymentDayWords } from "@/lib/contact-money-with";
import { invoiceOverdueDays } from "@/lib/invoice-words";

export const UNPAID_BILL = {
  title: "Not paid yet",
  description: "Bills with no paid day. They join your spending on the day you pay them.",
  action: "Mark as paid",
  marking: "Marking it paid...",
  marked: "Marked as paid",
  failed: "It did not save.",
  noName: "Bill",
} as const;

export type UnpaidBill = {
  id: string;
  name: string;
  cents: number;
  currency: string;
  day: string;
};

/** A bill is unpaid while it has no paid day, whatever its due day says. */
export function isUnpaidBill(bill: { paidOn: string | null }): boolean {
  return bill.paidOn === null;
}

/** Days past the due day, in words, or null while the day has not passed. */
export function unpaidBillLateWords(day: string, today: string): string | null {
  const days = invoiceOverdueDays(today, day);
  if (days <= 0) return null;
  return days === 1 ? "1 day late" : `${days} days late`;
}

/** The bill's plain name: the note when it has one, else who it is paid to. */
export function unpaidBillName(bill: { note: string | null; paidTo: string }): string {
  return bill.note?.trim() || bill.paidTo.trim() || UNPAID_BILL.noName;
}

/** "Rent · ₱15,000.00 · 1 January", then " · 3 days late" after the day passes. */
export function unpaidBillLine(
  bill: { name: string; cents: number; currency: string; day: string },
  currency: string | null,
  today?: string,
): string {
  const head = `${bill.name} · ${formatMoney(bill.cents / 100, currency ?? bill.currency)} · ${paymentDayWords(bill.day)}`;
  const late = today ? unpaidBillLateWords(bill.day, today) : null;
  return late ? `${head} · ${late}` : head;
}
