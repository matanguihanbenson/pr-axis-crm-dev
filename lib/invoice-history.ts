import { invoiceMoneyWords, type CustomerInvoiceState } from "@/lib/invoice-words";
import {
  HISTORY_LIMIT,
  sortHistoryEntries,
  type HistoryEntry,
  type HistoryTone,
} from "@/lib/record-history";

export const INVOICE_HISTORY_LIMIT = HISTORY_LIMIT;

export type InvoiceHistoryTone = HistoryTone;

export type InvoiceHistoryEntry = HistoryEntry;

export type InvoiceHistoryPayment = {
  id: string;
  amountCents: number;
  methodWords: string;
  createdAt: string;
};

export type InvoiceHistoryReminder = {
  id: string;
  stage: "manual" | "auto_3_days";
  sentAt: string;
};

export type InvoiceHistorySource = {
  state: CustomerInvoiceState;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  currency: string | null;
  payments: InvoiceHistoryPayment[];
  reminders: InvoiceHistoryReminder[];
};

/**
 * The invoice history uses only stored dates: sent, paid, voided, payments and
 * reminders. There is no viewed date on an invoice, so no viewed row is made.
 */
export function buildInvoiceHistory(
  source: InvoiceHistorySource,
  limit = INVOICE_HISTORY_LIMIT,
): InvoiceHistoryEntry[] {
  const entries: InvoiceHistoryEntry[] = [];

  if (source.sentAt) {
    entries.push({
      key: "sent",
      at: source.sentAt,
      title: "Invoice sent",
      detail: null,
      tone: "neutral",
    });
  }
  if (source.paidAt) {
    entries.push({
      key: "paid",
      at: source.paidAt,
      title: "Invoice marked paid",
      detail: null,
      tone: "ok",
    });
  }
  if (source.voidedAt) {
    entries.push({
      key: "voided",
      at: source.voidedAt,
      title: "Invoice voided",
      detail: null,
      tone: "danger",
    });
  }

  for (const payment of source.payments) {
    entries.push({
      key: `payment-${payment.id}`,
      at: payment.createdAt,
      title: "Payment recorded",
      detail: `${invoiceMoneyWords(payment.amountCents, source.currency)} · ${payment.methodWords}`,
      tone: "ok",
    });
  }

  for (const reminder of source.reminders) {
    entries.push({
      key: `reminder-${reminder.id}`,
      at: reminder.sentAt,
      title: "Reminder sent",
      detail: null,
      tone: "neutral",
    });
  }

  return sortHistoryEntries(entries, limit);
}
