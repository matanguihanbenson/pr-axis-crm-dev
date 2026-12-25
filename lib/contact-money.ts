import { stillToPayCents } from "@/lib/client-page";
import type { ContactActivityEvent } from "@/lib/contact-activity";
import { contactStoryLines } from "@/lib/contact-story";
import {
  INVOICE_STATES,
  INVOICE_STATE,
  INVOICE_STATE_TONE,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { businessDayIn, dashboardDueDayWords, dashboardDueWords } from "@/lib/money-month";
import { invoicePaidCents } from "@/lib/money-paid";
import { formatDate } from "@/lib/utils/format";

export const CONTACT_MONEY_PAGE_SIZE = 3;
export const CONTACT_MONEY_MAX_PAGE = 100;

export const CONTACT_MONEY_COPY = {
  title: "Money",
  description: "What this customer has been billed, paid and still owes.",
  invoiced: "Total billed",
  paid: "Paid",
  stillOwed: "Still owed",
  invoices: "Invoices",
  empty: "No invoices for this customer yet.",
  openInvoices: "Open invoices",
  showMore: "Show more",
  added: "Added",
  firstInvoiced: "First invoiced",
  lastPayment: "Last payment",
  noPayment: "No payment recorded yet.",
  partPaid: "Part paid",
  infoTitle: "Money",
  infoBody:
    "Total billed adds sent and paid invoices. Paid adds the payments you recorded, so a part payment counts once, and an invoice you marked paid by hand adds its full total on the day you marked it. Still owed is what sent invoices still have a balance today, the same rule as the Statement page. Draft and void invoices are not billed money.",
} as const;

export function contactMoneyInvoiceCount(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  return `${safe} ${safe === 1 ? "invoice" : "invoices"}`;
}

export type ContactMoneyTone = "neutral" | "ok" | "warn" | "danger";

export type ContactMoneyInvoice = {
  id: string;
  number: string;
  amountCents: number;
  stateWords: string;
  tone: ContactMoneyTone;
  dueWords: string;
  href: string;
};

export type ContactMoneyData = {
  invoicedCents: number;
  paidCents: number;
  owedCents: number;
  hasInvoices: boolean;
  currency: string | null;
  addedOn: string | null;
  firstInvoicedOn: string | null;
  lastPaymentOn: string | null;
  rows: ContactMoneyInvoice[];
  page: number;
  hasMore: boolean;
  totalInvoices: number;
  /** Invoice and payment rows from this same read, for Recent money activity. */
  activity: ContactActivityEvent[];
};

export type ContactMoneyOptions = {
  today: string;
  timeZone?: string;
  currency?: string | null;
  page?: number | string;
  addedOn?: string | null;
};

export function contactMoneyPage(raw: string | number | undefined | null): number {
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseInt(raw, 10)
        : Number.NaN;
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(CONTACT_MONEY_MAX_PAGE, Math.trunc(value));
}

export function contactMoneyHref(contactId: string, page: number): string {
  const safe = Math.min(CONTACT_MONEY_MAX_PAGE, Math.max(2, Math.trunc(page)));
  return `/contacts/${contactId}?moneyPage=${safe}#contact-money`;
}

export function contactMoneyDayWords(value: string | null): string {
  if (!value) return "";
  const parsed = Date.parse(`${value}T12:00:00.000Z`);
  if (!Number.isFinite(parsed)) return value;
  return formatDate(`${value}T12:00:00.000Z`, "UTC");
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text || null;
}

function dayText(value: unknown): string | null {
  const text = optionalText(value);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return Number.isFinite(Date.parse(`${text}T12:00:00.000Z`)) ? text : null;
}

type RawContactMoneyInvoice = {
  id?: unknown;
  number?: unknown;
  state?: unknown;
  total_cents?: unknown;
  currency?: unknown;
  issue_date?: unknown;
  due_date?: unknown;
  created_at?: unknown;
  paid_at?: unknown;
  payments?: unknown;
};

type RawContactMoneyPayment = {
  amount_cents?: unknown;
  paid_on?: unknown;
};

type ParsedPayment = {
  amountCents: number;
  paidOn: string | null;
};

type ParsedInvoice = {
  id: string;
  number: string;
  state: CustomerInvoiceState;
  totalCents: number;
  currency: string | null;
  issueDate: string;
  dueDate: string;
  createdAt: string;
  paidAt: string | null;
  payments: ParsedPayment[];
};

function parsePayments(value: unknown): ParsedPayment[] {
  const items = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
  return items.flatMap((item) => {
    const row = record(item) as RawContactMoneyPayment | null;
    if (!row) return [];
    const amountCents = whole(row.amount_cents);
    if (amountCents === 0) return [];
    return [{ amountCents, paidOn: dayText(row.paid_on) }];
  });
}

/**
 * Turn the one contact invoice read into the Money block numbers, the newest
 * invoices and the first/last days. The rules match the Dashboard Money this
 * month card: sent and paid invoices add to Invoiced, Paid follows the one rule
 * in lib/money-paid.ts, and only sent invoices with a balance add to Still owed.
 */
export function mapContactMoney(raw: unknown, options: ContactMoneyOptions): ContactMoneyData {
  const today = dayText(options.today) ?? new Date().toISOString().slice(0, 10);
  const timeZone = options.timeZone ?? "Asia/Manila";
  const list = Array.isArray(raw) ? raw : [];
  const parsed: ParsedInvoice[] = [];

  for (const item of list) {
    const row = record(item) as RawContactMoneyInvoice | null;
    if (!row) continue;
    const id = optionalText(row.id);
    const number = optionalText(row.number);
    const stateText = optionalText(row.state);
    const issueDate = dayText(row.issue_date);
    const dueDate = dayText(row.due_date);
    if (
      !id ||
      !number ||
      !stateText ||
      !(INVOICE_STATES as readonly string[]).includes(stateText) ||
      !issueDate ||
      !dueDate
    ) {
      continue;
    }
    parsed.push({
      id,
      number,
      state: stateText as CustomerInvoiceState,
      totalCents: whole(row.total_cents),
      currency: optionalText(row.currency),
      issueDate,
      dueDate,
      createdAt: optionalText(row.created_at) ?? "",
      // paid_at is a timestamp; the Money rules need the business's own day.
      paidAt: businessDayIn(optionalText(row.paid_at), timeZone),
      payments: parsePayments(row.payments),
    });
  }

  parsed.sort(
    (left, right) =>
      right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
  );

  let invoicedCents = 0;
  let paidCents = 0;
  let firstInvoicedOn: string | null = null;
  let lastPaymentOn: string | null = null;
  const owedRows: Array<{ owedCents: number }> = [];
  const activity: ContactActivityEvent[] = [];
  const businessCurrency = optionalText(options.currency);

  for (const invoice of parsed) {
    const paidAllCents = invoice.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
    const recordedToDateCents = invoice.payments.reduce(
      (sum, payment) =>
        payment.paidOn && payment.paidOn <= today ? sum + payment.amountCents : sum,
      0,
    );
    const handMarked = invoice.state === "paid" && paidAllCents < invoice.totalCents;
    // A recorded part payment counts its own amount; a hand-marked paid invoice
    // adds only the rest of its total, on the day it was marked.
    const paidToDateCents = handMarked
      ? invoice.paidAt && invoice.paidAt <= today
        ? recordedToDateCents +
          (invoicePaidCents({
            state: invoice.state,
            totalCents: invoice.totalCents,
            paidCents: paidAllCents,
          }) -
            paidAllCents)
        : recordedToDateCents
      : recordedToDateCents;
    // The same open-balance rule as the Statement page: only a sent invoice
    // keeps its unpaid balance, through invoicePaidCents and stillToPayCents.
    const rowOwedCents =
      invoice.state === "sent"
        ? Math.max(
            invoice.totalCents -
              invoicePaidCents({
                state: "sent",
                totalCents: invoice.totalCents,
                paidCents: paidAllCents,
              }),
            0,
          )
        : 0;
    owedRows.push({ owedCents: rowOwedCents });

    if (invoice.state === "sent" || invoice.state === "paid") {
      invoicedCents += invoice.totalCents;
    }
    paidCents += paidToDateCents;
    if (!firstInvoicedOn || invoice.issueDate < firstInvoicedOn) {
      firstInvoicedOn = invoice.issueDate;
    }
    const invoiceAt = invoice.createdAt || `${invoice.issueDate}T12:00:00.000Z`;
    const invoiceDate =
      businessDayIn(invoiceAt, timeZone) ?? invoice.issueDate;
    const rowCurrency = businessCurrency ?? invoice.currency;
    activity.push({
      key: `invoice:${invoice.id}`,
      kind: "invoice",
      at: invoiceAt,
      date: invoiceDate,
      line: contactStoryLines.invoiceCreated(invoice.number),
      amountCents: invoice.totalCents,
      currency: rowCurrency,
      href: `/invoices/${invoice.id}`,
    });
    invoice.payments.forEach((payment, index) => {
      if (payment.paidOn && payment.paidOn <= today && payment.paidOn > (lastPaymentOn ?? "")) {
        lastPaymentOn = payment.paidOn;
      }
      const paymentAt = payment.paidOn ? `${payment.paidOn}T12:00:00.000Z` : invoiceAt;
      activity.push({
        key: `payment:${invoice.id}:${index}`,
        kind: "payment",
        at: paymentAt,
        date: payment.paidOn ?? invoiceDate,
        line: contactStoryLines.payment(invoice.number),
        amountCents: payment.amountCents,
        currency: rowCurrency,
        href: `/invoices/${invoice.id}`,
      });
    });
    if (handMarked && invoice.paidAt && invoice.paidAt <= today && invoice.paidAt > (lastPaymentOn ?? "")) {
      lastPaymentOn = invoice.paidAt;
    }
  }
  const owedCents = stillToPayCents(owedRows);

  const page = contactMoneyPage(options.page);
  const visible = parsed.slice(0, page * CONTACT_MONEY_PAGE_SIZE);
  const fallbackCurrency = parsed.find((invoice) => invoice.currency)?.currency ?? null;
  const rows: ContactMoneyInvoice[] = visible.map((invoice) => {
    const paidAllCents = invoice.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
    const paidToDateCents = invoice.payments.reduce(
      (sum, payment) =>
        payment.paidOn && payment.paidOn <= today ? sum + payment.amountCents : sum,
      0,
    );
    const rowOwedCents =
      invoice.state === "sent"
        ? Math.max(
            invoice.totalCents -
              invoicePaidCents({
                state: "sent",
                totalCents: invoice.totalCents,
                paidCents: paidAllCents,
              }),
            0,
          )
        : 0;
    const partPaid = invoice.state === "sent" && paidToDateCents > 0 && rowOwedCents > 0;
    return {
      id: invoice.id,
      number: invoice.number,
      amountCents: invoice.totalCents,
      stateWords: partPaid ? CONTACT_MONEY_COPY.partPaid : INVOICE_STATE[invoice.state],
      tone: partPaid ? "warn" : INVOICE_STATE_TONE[invoice.state],
      dueWords:
        invoice.state === "sent" && rowOwedCents > 0
          ? dashboardDueWords(today, invoice.dueDate)
          : dashboardDueDayWords(invoice.dueDate),
      href: `/invoices/${invoice.id}`,
    };
  });

  return {
    invoicedCents,
    paidCents,
    owedCents,
    hasInvoices: parsed.length > 0,
    currency: businessCurrency ?? fallbackCurrency,
    addedOn: businessDayIn(optionalText(options.addedOn), timeZone),
    firstInvoicedOn,
    lastPaymentOn,
    rows,
    page,
    hasMore: parsed.length > visible.length,
    totalInvoices: parsed.length,
    activity,
  };
}
