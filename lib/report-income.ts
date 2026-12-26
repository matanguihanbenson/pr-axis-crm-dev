import { invoiceMoneyWords } from "@/lib/invoice-words";

/**
 * The one statement of how money received is counted. The Reports income block
 * and the Payments month strip both follow it: a recorded payment counts on the
 * day it arrived, in the business time zone, in the business currency, and only
 * on a sent or paid invoice.
 */
export const MONEY_RECEIVED_RULE = {
  states: ["sent", "paid"] as const,
  words:
    "A payment counts on the day it arrived, in your business time zone. Only payments in your business currency on sent or paid invoices count.",
} as const;

export function isMoneyReceivedState(state: string): boolean {
  return (MONEY_RECEIVED_RULE.states as readonly string[]).includes(state);
}

export const REPORT_INCOME = {
  title: "Who your money comes from",
  description: `The five clients who paid the most in this range, with their invoices and share. ${MONEY_RECEIVED_RULE.words}`,
  empty: "No money came in during this range.",
  everyoneElse: "Everyone else",
} as const;

export const REPORT_INCOME_TOP = 5;

export type ReportClient = {
  kind: "contact" | "company";
  id: string;
  name: string;
  href: string;
  amountCents: number;
  invoiceCount: number;
  sharePercent: number;
};

/** The rest of the range after the top five, in the business currency. */
export type ReportIncomeTotals = {
  totalCents: number;
  clientCount: number;
  othersPaidCents: number;
  othersClientCount: number;
};

export function incomeInvoiceWords(count: number): string {
  return count === 1 ? "1 invoice" : `${count.toLocaleString("en-US")} invoices`;
}

/** The share of the range's income this client brought in, rounded down. */
export function incomeSharePercent(paidCents: number, totalCents: number): number {
  if (totalCents <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((paidCents / totalCents) * 100)));
}

export function incomeShareWords(paidCents: number, totalCents: number): string {
  return `${incomeSharePercent(paidCents, totalCents)}% of income`;
}

/** "Everyone else: $3,100 from 9 clients" for the row after the top five. */
export function incomeOthersWords(
  paidCents: number,
  clientCount: number,
  currency: string | null,
): string {
  const clients = clientCount === 1 ? "1 client" : `${clientCount.toLocaleString("en-US")} clients`;
  return `${REPORT_INCOME.everyoneElse}: ${invoiceMoneyWords(paidCents, currency)} from ${clients}`;
}
