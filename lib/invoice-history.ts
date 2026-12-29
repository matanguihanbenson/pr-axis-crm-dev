import { INVOICE_TIMELINE } from "@/lib/invoice-words";

export type InvoiceHistoryEntry = {
  key: string;
  at: string;
  title: string;
  detail: string | null;
  tone: "neutral" | "ok" | "warn" | "danger";
};

export type InvoiceHistoryPayment = {
  id: string;
  amountCents: number;
  methodWords: string;
  createdAt: string;
  recordedBy?: string | null;
  recordedByName?: string | null;
  refundedOn?: string | null;
  refundReason?: string | null;
};

export type InvoiceHistoryReminder = {
  id: string;
  stage: "manual" | "auto_3_days";
  sentAt: string;
  toEmail?: string | null;
  actorName?: string | null;
};

export type InvoiceHistorySource = {
  state: "draft" | "sent" | "paid" | "void";
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  dueDate?: string;
  currency: string | null;
  payments: InvoiceHistoryPayment[];
  reminders: InvoiceHistoryReminder[];
  totalCents?: number;
  paidByPayments?: boolean;
  senderName?: string | null;
  paidByName?: string | null;
  voidedByName?: string | null;
  currentUserId?: string | null;
};

function actorWords(
  userId: string | null | undefined,
  name: string | null | undefined,
  currentUserId: string | null | undefined,
): string | null {
  if (userId && currentUserId && userId === currentUserId) return INVOICE_TIMELINE.byYou;
  const clean = name?.trim();
  return clean ? INVOICE_TIMELINE.by(clean) : null;
}

function join(parts: Array<string | null | undefined>): string | null {
  const kept = parts.filter((part): part is string => Boolean(part && part.trim()));
  return kept.length > 0 ? kept.join(" · ") : null;
}

/**
 * The invoice's own events from stored rows only: its send day, its payment
 * rows, its refund marks and its reminder rows. A source with no record adds
 * no line. Money words stay in the invoice currency, and an actor says "by you"
 * only when the stored user id is the reader's.
 */
export function buildInvoiceHistory(
  source: InvoiceHistorySource,
  limit = Number.POSITIVE_INFINITY,
): InvoiceHistoryEntry[] {
  const entries: InvoiceHistoryEntry[] = [];
  const dueDay = source.dueDate
    ? new Intl.DateTimeFormat("en-US", {
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${source.dueDate}T00:00:00.000Z`))
    : null;

  if (source.sentAt) {
    entries.push({
      key: "sent",
      at: source.sentAt,
      title: INVOICE_TIMELINE.sent,
      detail: actorWords(null, source.senderName, source.currentUserId),
      tone: "neutral",
    });
  }

  for (const reminder of source.reminders) {
    entries.push({
      key: `reminder-${reminder.id}`,
      at: reminder.sentAt,
      title: INVOICE_TIMELINE.reminder,
      detail: dueDay ? INVOICE_TIMELINE.dueDay(dueDay) : null,
      tone: "neutral",
    });
  }

  const received = source.payments.filter(
    (payment) => !payment.refundedOn && Number.isFinite(payment.amountCents),
  );
  const receivedCents = received.reduce((sum, payment) => sum + payment.amountCents, 0);
  const paidByPayments = source.paidByPayments ?? receivedCents > 0;

  if (source.paidAt && !paidByPayments) {
    entries.push({
      key: "paid-hand",
      at: source.paidAt,
      title: INVOICE_TIMELINE.paid,
      detail: join([
        source.totalCents !== undefined
          ? moneyWords(source.totalCents, source.currency)
          : null,
        actorWords(null, source.paidByName, source.currentUserId),
      ]),
      tone: "ok",
    });
  }

  const ordered = source.payments
    .slice()
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  let paidSoFar = 0;
  for (const payment of ordered) {
    if (!payment.refundedOn) paidSoFar += payment.amountCents;
    const full =
      source.totalCents !== undefined && source.totalCents > 0 && paidSoFar >= source.totalCents;
    entries.push({
      key: `payment-${payment.id}`,
      at: payment.createdAt,
      title: full ? INVOICE_TIMELINE.paid : INVOICE_TIMELINE.partPaid,
      detail: join([
        moneyWords(payment.amountCents, source.currency),
        actorWords(payment.recordedBy, payment.recordedByName, source.currentUserId),
      ]),
      tone: "ok",
    });
    if (payment.refundedOn) {
      const reason = payment.refundReason?.trim();
      entries.push({
        key: `refund-${payment.id}`,
        at: payment.refundedOn,
        title: INVOICE_TIMELINE.refunded,
        detail: join([moneyWords(payment.amountCents, source.currency), reason || null]),
        tone: "danger",
      });
    }
  }

  if (source.voidedAt) {
    entries.push({
      key: "voided",
      at: source.voidedAt,
      title: INVOICE_TIMELINE.cancelled,
      detail: actorWords(null, source.voidedByName, source.currentUserId),
      tone: "danger",
    });
  }

  return entries
    .sort((left, right) => right.at.localeCompare(left.at) || left.key.localeCompare(right.key))
    .slice(0, Math.max(0, Math.trunc(limit)));
}

function moneyWords(cents: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  const whole = cents % 100 === 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}
