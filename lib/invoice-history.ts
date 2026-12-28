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
  recordedByName?: string | null;
};

export type InvoiceHistoryReminder = {
  id: string;
  stage: "manual" | "auto_3_days";
  sentAt: string;
  toEmail?: string | null;
  actorName?: string | null;
};

export type InvoiceHistoryReceipt = {
  id: string;
  at: string;
  actorName?: string | null;
};

export type InvoiceHistorySource = {
  state: CustomerInvoiceState;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  currency: string | null;
  payments: InvoiceHistoryPayment[];
  reminders: InvoiceHistoryReminder[];
  receipts?: InvoiceHistoryReceipt[];
  createdAt?: string | null;
  totalCents?: number;
  paidByPayments?: boolean;
  creatorName?: string | null;
  senderName?: string | null;
  paidByName?: string | null;
  voidedByName?: string | null;
};

function actorWords(name: string | null | undefined): string {
  return `By ${name?.trim() || "Team member"}`;
}

/**
 * The invoice history uses stored dates and server data: created, sent, paid,
 * part payments, reminders and a cancelled invoice. There is no viewed date
 * on an invoice, so no viewed row is made. Older callers without the detailed
 * fields keep the shorter titles and details.
 */
export function buildInvoiceHistory(
  source: InvoiceHistorySource,
  limit = INVOICE_HISTORY_LIMIT,
): InvoiceHistoryEntry[] {
  const entries: InvoiceHistoryEntry[] = [];
  const detailed =
    source.createdAt !== undefined ||
    source.totalCents !== undefined ||
    source.creatorName !== undefined ||
    source.senderName !== undefined ||
    source.paidByName !== undefined ||
    source.voidedByName !== undefined;

  if (source.createdAt) {
    entries.push({
      key: "created",
      at: source.createdAt,
      title: "Invoice created",
      detail: detailed ? actorWords(source.creatorName) : null,
      tone: "neutral",
    });
  }
  if (source.sentAt) {
    entries.push({
      key: "sent",
      at: source.sentAt,
      title: "Invoice sent",
      detail: detailed ? actorWords(source.senderName) : null,
      tone: "neutral",
    });
  }

  const totalPaid = source.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
  const paidInFullByPayments =
    source.totalCents !== undefined && source.totalCents > 0 && totalPaid >= source.totalCents;
  const paidByPayments = source.paidByPayments ?? paidInFullByPayments;

  if (source.paidAt && !(paidByPayments && paidInFullByPayments)) {
    entries.push({
      key: "paid",
      at: source.paidAt,
      title: detailed ? "Invoice paid" : "Invoice marked paid",
      detail: detailed ? actorWords(source.paidByName) : null,
      tone: "ok",
    });
  }
  if (source.voidedAt) {
    entries.push({
      key: "voided",
      at: source.voidedAt,
      title: detailed ? "Invoice cancelled" : "Invoice voided",
      detail: detailed ? actorWords(source.voidedByName) : null,
      tone: "danger",
    });
  }

  let paidSoFar = 0;
  const paymentOrder = source.payments
    .slice()
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  for (const payment of paymentOrder) {
    paidSoFar += payment.amountCents;
    let title = "Payment recorded";
    if (source.totalCents !== undefined && source.totalCents > 0) {
      title = paidSoFar >= source.totalCents ? "Invoice paid" : "Part payment recorded";
    }
    const detail = [
      invoiceMoneyWords(payment.amountCents, source.currency),
      payment.methodWords,
      ...(detailed ? [`Recorded by ${payment.recordedByName?.trim() || "Team member"}`] : []),
    ].join(" · ");
    entries.push({
      key: `payment-${payment.id}`,
      at: payment.createdAt,
      title,
      detail,
      tone: "ok",
    });
  }

  for (const receipt of source.receipts ?? []) {
    entries.push({
      key: `receipt-${receipt.id}`,
      at: receipt.at,
      title: "Receipt sent",
      detail: receipt.actorName?.trim() ? actorWords(receipt.actorName) : null,
      tone: "neutral",
    });
  }

  for (const reminder of source.reminders) {
    const parts: string[] = [];
    if (reminder.actorName) {
      parts.push(
        reminder.actorName === "Automatic" ? "Automatic reminder" : actorWords(reminder.actorName),
      );
    }
    if (reminder.toEmail) parts.push(`Sent to ${reminder.toEmail}`);
    entries.push({
      key: `reminder-${reminder.id}`,
      at: reminder.sentAt,
      title: "Reminder sent",
      detail: parts.length > 0 ? parts.join(" · ") : null,
      tone: "neutral",
    });
  }

  return sortHistoryEntries(entries, limit);
}
