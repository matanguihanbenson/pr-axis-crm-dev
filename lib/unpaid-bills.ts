import { formatMoney } from "@/lib/utils/money";
import { paymentDayWords } from "@/lib/contact-money-with";

export const UNPAID_BILL = {
  title: "Not paid yet",
  description: "Bills you entered for a later day. They join your spending on the day you pay them.",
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

/** A bill dated after today has not been paid yet. */
export function isUnpaidBill(spentOn: string, today: string): boolean {
  return spentOn > today;
}

/** The bill's plain name: the note when it has one, else who it is paid to. */
export function unpaidBillName(bill: { note: string | null; paidTo: string }): string {
  return bill.note?.trim() || bill.paidTo.trim() || UNPAID_BILL.noName;
}

/** "Rent · ₱15,000.00 · 1 January" */
export function unpaidBillLine(
  bill: { name: string; cents: number; currency: string; day: string },
  currency: string | null,
): string {
  return `${bill.name} · ${formatMoney(bill.cents / 100, currency ?? bill.currency)} · ${paymentDayWords(bill.day)}`;
}
