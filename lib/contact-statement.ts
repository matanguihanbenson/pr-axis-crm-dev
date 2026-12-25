import { isClientToken, stillToPayCents } from "@/lib/client-page";
import {
  invoiceOverdueDaysFor,
  invoiceOverdueWords,
  invoiceTotalWords,
} from "@/lib/invoice-words";
import { invoicePaidCents } from "@/lib/money-paid";
import { dateWords } from "@/lib/quotes-words";

export const CONTACT_STATEMENT = {
  open: "Statement",
  title: "Statement",
  continued: "Statement (continued)",
  contactFallback: "Contact",
  publicTitle: "Your statement",
  description: "Sent invoices for this customer that still have money owed, oldest first.",
  forCustomer: (name: string | null) => `Statement for ${name ?? "this customer"}`,
  empty: "Nothing is owed for this customer.",
  totalOwed: "Total still owed",
  invoice: "Invoice",
  issueDate: "Issue date",
  dueDate: "Due date",
  total: "Total",
  paid: "Paid",
  stillOwed: "Still owed",
  download: "Download statement",
  copyLink: "Copy statement link",
  copyingLink: "Copying statement link...",
  copiedLink: "Statement link copied",
  copyFailed: "The statement link could not be copied. Select the link and copy it by hand.",
  linkFailed: "The statement link could not be made. Try again.",
  turnOffLink: "Turn off statement link",
  turnOffTitle: "Turn off statement link?",
  turnOffBody: "This link will stop working. The customer will no longer see this statement.",
  turnOffConfirm: "Turn off",
  turningOff: "Turning off statement link...",
  offDone: "The statement link is off.",
  offFailed: "The statement link could not be turned off.",
  unavailable: "This statement is not available.",
  sentBy: "This statement was sent by PR-AXIS CRM.",
} as const;

export const isStatementToken = isClientToken;

export function statementLink(token: string, origin?: string): string {
  const base = (origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/s/${token}`;
}

export type ContactStatementInvoiceInput = {
  id: string;
  number: string;
  state: string;
  issue_date: string;
  due_date: string;
  currency?: string | null;
  total_cents: number | string;
  token?: string | null;
  created_at?: string | null;
  payments?: ReadonlyArray<{ amount_cents: number | string }> | null;
};

export type ContactStatementRow = {
  id: string;
  number: string;
  issueDate: string;
  dueDate: string;
  issueDateWords: string;
  dueDateWords: string;
  currency: string | null;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  totalWords: string;
  paidWords: string;
  owedWords: string;
  overdueDays: number | null;
  overdueWords: string | null;
  href: string | null;
};

export type ContactStatement = {
  contactName: string | null;
  businessName: string;
  logoUrl: string | null;
  currency: string | null;
  rows: ContactStatementRow[];
  totalOwedCents: number;
  totalOwedWords: string;
  hasOpenInvoices: boolean;
};

export function buildContactStatement(options: {
  contactName: string | null;
  businessName: string;
  logoUrl: string | null;
  currency: string | null;
  today: string;
  publicView?: boolean;
  rows: ReadonlyArray<ContactStatementInvoiceInput>;
}): ContactStatement {
  const open: Array<{
    input: ContactStatementInvoiceInput;
    id: string;
    number: string;
    issueDate: string;
    dueDate: string;
    currency: string | null;
    totalCents: number;
    paidCents: number;
    owedCents: number;
    createdAt: string;
    token: string | null;
  }> = [];

  for (const input of options.rows) {
    if (!input || input.state !== "sent") continue;
    const id = typeof input.id === "string" ? input.id.trim() : "";
    const number = typeof input.number === "string" ? input.number.trim() : "";
    const issueDate = typeof input.issue_date === "string" ? input.issue_date.trim() : "";
    const dueDate = typeof input.due_date === "string" ? input.due_date.trim() : "";
    if (!id || !number || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      continue;
    }
    const totalCents = Math.max(0, Math.round(Number(input.total_cents) || 0));
    const recordedPaid = (input.payments ?? []).reduce((sum, payment) => {
      const amount = Number(payment?.amount_cents);
      return Number.isFinite(amount) && amount > 0 ? sum + Math.round(amount) : sum;
    }, 0);
    const paidCents = invoicePaidCents({ state: "sent", totalCents, paidCents: recordedPaid });
    const owedCents = Math.max(totalCents - paidCents, 0);
    if (owedCents <= 0) continue;

    const currency =
      typeof input.currency === "string" && input.currency.trim()
        ? input.currency.trim().toUpperCase()
        : null;
    const token = typeof input.token === "string" && input.token.trim() ? input.token.trim() : null;
    open.push({
      input,
      id,
      number,
      issueDate,
      dueDate,
      currency,
      totalCents,
      paidCents,
      owedCents,
      createdAt: typeof input.created_at === "string" ? input.created_at : "",
      token,
    });
  }

  open.sort(
    (left, right) =>
      left.issueDate.localeCompare(right.issueDate) ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );

  const currency =
    (typeof options.currency === "string" && options.currency.trim()
      ? options.currency.trim().toUpperCase()
      : null) ??
    open[0]?.currency ??
    null;

  const rows: ContactStatementRow[] = open.map((item) => {
    const rowCurrency = item.currency ?? currency;
    const overdueDays = invoiceOverdueDaysFor(
      "sent",
      item.dueDate,
      item.owedCents,
      options.today,
    );
    return {
      id: item.id,
      number: item.number,
      issueDate: item.issueDate,
      dueDate: item.dueDate,
      issueDateWords: dateWords(item.issueDate),
      dueDateWords: dateWords(item.dueDate),
      currency: rowCurrency,
      totalCents: item.totalCents,
      paidCents: item.paidCents,
      owedCents: item.owedCents,
      totalWords: invoiceTotalWords(item.totalCents, rowCurrency),
      paidWords: invoiceTotalWords(item.paidCents, rowCurrency),
      owedWords: invoiceTotalWords(item.owedCents, rowCurrency),
      overdueDays,
      overdueWords: overdueDays !== null ? invoiceOverdueWords(overdueDays) : null,
      href: options.publicView
        ? item.token
          ? `/i/${encodeURIComponent(item.token)}`
          : null
        : `/invoices/${encodeURIComponent(item.id)}`,
    };
  });

  const totalOwedCents = stillToPayCents(rows);
  return {
    contactName: options.contactName,
    businessName: options.businessName,
    logoUrl: options.logoUrl,
    currency,
    rows,
    totalOwedCents,
    totalOwedWords: invoiceTotalWords(totalOwedCents, currency),
    hasOpenInvoices: rows.length > 0,
  };
}
