import { formatMoney } from "@/lib/utils/money";
import { invoiceOverdueDays } from "@/lib/invoice-words";

export const MONEY_WITH = {
  title: (name: string) => `Money with ${name}`,
  description: "What this client brought in and what they still owe.",
  receivedYear: "received this year",
  owedNow: "owed now",
  oldest: (days: number) =>
    days === 1 ? "Oldest: 1 day late" : `Oldest: ${days} days late`,
  lastPayment: (amount: string, day: string) => `Last payment: ${amount} on ${day}`,
  paidOnTime: (name: string) => `${name} has paid on time every time.`,
  lateOnOne: (name: string, days: number) => `${name} is ${days} days late on one invoice.`,
  /** The day belongs to the oldest invoice alone, so the count leads. */
  lateOnMany: (name: string, days: number, count: number) =>
    `${name} has ${count} invoices late, the oldest ${days === 1 ? "1 day" : `${days} days`}.`,
  neverInvoiced: (name: string) => `${name} has not been invoiced yet.`,
  invoicesLink: "See their invoices",
  paymentsLink: "See their payments",
} as const;

export type MoneyWithInvoice = {
  state: string;
  dueDate: string;
  totalCents: number;
  payments: ReadonlyArray<{
    amountCents: number;
    paidOn: string;
    refundedAt: string | null;
  }>;
};

export type MoneyWithFacts = {
  receivedThisYearCents: number;
  owedCents: number;
  oldestDaysLate: number | null;
  lateCount: number;
  paidInvoiceCount: number;
  hasInvoices: boolean;
  lastPayment: { amountCents: number; paidOn: string } | null;
};

function arrived(invoice: MoneyWithInvoice) {
  return invoice.payments.filter((payment) => !payment.refundedAt);
}

/**
 * The money between one client and the business: money that arrived this year,
 * the balance still owed today, the oldest late day, and the last payment that
 * actually arrived. A refunded payment is never received money.
 */
export function buildMoneyWith(
  invoices: ReadonlyArray<MoneyWithInvoice>,
  options: { today: string; receivedThisYearCents: number },
): MoneyWithFacts {
  let owedCents = 0;
  let oldestDaysLate: number | null = null;
  let lateCount = 0;
  let paidInvoiceCount = 0;
  let lastPayment: { amountCents: number; paidOn: string } | null = null;

  for (const invoice of invoices) {
    const payments = arrived(invoice);
    if (invoice.state === "paid") paidInvoiceCount += 1;
    for (const payment of payments) {
      if (payment.paidOn > options.today) continue;
      if (!lastPayment || payment.paidOn > lastPayment.paidOn) {
        lastPayment = { amountCents: payment.amountCents, paidOn: payment.paidOn };
      }
    }
    if (invoice.state !== "sent") continue;
    const paid = payments.reduce((sum, payment) => sum + Math.max(0, payment.amountCents), 0);
    const owed = Math.max(invoice.totalCents - paid, 0);
    owedCents += owed;
    if (owed <= 0) continue;
    const days = invoiceOverdueDays(options.today, invoice.dueDate);
    if (days > 0) {
      lateCount += 1;
      oldestDaysLate = oldestDaysLate === null ? days : Math.max(oldestDaysLate, days);
    }
  }

  return {
    receivedThisYearCents: Math.max(0, options.receivedThisYearCents),
    owedCents,
    oldestDaysLate,
    lateCount,
    paidInvoiceCount,
    hasInvoices: invoices.length > 0,
    lastPayment,
  };
}

/** The one sentence that reads the relationship, from the facts alone. */
export function moneyWithSentence(name: string, facts: MoneyWithFacts): string {
  if (!facts.hasInvoices) return MONEY_WITH.neverInvoiced(name);
  if (facts.lateCount === 1 && facts.oldestDaysLate !== null) {
    return MONEY_WITH.lateOnOne(name, facts.oldestDaysLate);
  }
  if (facts.lateCount > 1 && facts.oldestDaysLate !== null) {
    return MONEY_WITH.lateOnMany(name, facts.oldestDaysLate, facts.lateCount);
  }
  if (facts.paidInvoiceCount > 0) return MONEY_WITH.paidOnTime(name);
  return MONEY_WITH.neverInvoiced(name);
}

const MONTH_NAMES = [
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

/** "19 December" from a `YYYY-MM-DD` day, with no year. */
export function paymentDayWords(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const month = Number(day.slice(5, 7));
  const name = MONTH_NAMES[month - 1];
  if (!name) return day;
  return `${Number(day.slice(8, 10))} ${name}`;
}

export function moneyWithAmounts(facts: MoneyWithFacts, currency: string | null): {
  received: string;
  owed: string;
  lastPayment: string | null;
} {
  return {
    received: formatMoney(facts.receivedThisYearCents / 100, currency),
    owed: formatMoney(facts.owedCents / 100, currency),
    lastPayment: facts.lastPayment
      ? MONEY_WITH.lastPayment(
          formatMoney(facts.lastPayment.amountCents / 100, currency),
          paymentDayWords(facts.lastPayment.paidOn),
        )
      : null,
  };
}
