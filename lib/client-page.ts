/**
 * The words and the pure arithmetic of a contact's read-only client page. No
 * database call lives here, so the page, the contact card and the tests share
 * one set of rules.
 */

import {
  INVOICE_STATE,
  INVOICE_STATE_TONE,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import {
  QUOTE_STATUS_TONE,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { formatMoney } from "@/lib/utils/money";

export const CLIENT_PAGE = {
  title: "Your page",
  unavailable: "This page is not available.",
  quotes: "Quotes",
  invoices: "Invoices",
  projects: "Projects",
  documentsTitle: "Quotes and invoices",
  documentsEmpty: "Nothing here yet.",
  showMore: "Show more",
  partPaid: "Part paid",
  noQuotes: "No quotes yet.",
  noInvoices: "No invoices yet.",
  noProjects: "No projects yet.",
  nothingToPay: "Nothing to pay right now.",
  stillToPay: "Still to pay",
  total: "Total",
  paid: "Paid",
  owed: "Still owed",
  openQuote: "Open quote",
  cardTitle: "Client page",
  cardBody: "One link shows this person their quotes, invoices and projects. They do not need to sign in.",
  makeLink: "Make client link",
  turningOff: "Turning the link off…",
  off: "Turn the link off",
  offTitle: "Turn the link off",
  offBody: "This link will stop working. Make a new one later if you need it.",
  offConfirm: "Turn off",
  offDone: "The link is off.",
  offFailed: "The link could not be turned off.",
  linkFailed: "The link could not be made.",
  noLink: "No client page yet.",
} as const;

/** The only token shape the page reads, checked before any database call. */
export const CLIENT_TOKEN_LENGTH = 48;
const CLIENT_TOKEN_PATTERN = new RegExp(`^[0-9a-f]{${CLIENT_TOKEN_LENGTH}}$`, "i");

export function isClientToken(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  if (value.length !== CLIENT_TOKEN_LENGTH) return false;
  return CLIENT_TOKEN_PATTERN.test(value);
}

export function clientPageLink(token: string, origin?: string): string {
  const base = (origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/c/${token}`;
}

/** The page link a quote or invoice already has, or none when it has no token. */
export function documentHref(kind: "q" | "i", token: string | null): string | null {
  return token ? `/${kind}/${token}` : null;
}

export function stillToPayCents(invoices: ReadonlyArray<{ owedCents: number }>): number {
  return invoices.reduce((sum, invoice) => sum + Math.max(invoice.owedCents, 0), 0);
}

/** The one plain money line at the top of the page. */
export function stillToPayLine(cents: number, currency: string | null): string {
  if (cents <= 0) return CLIENT_PAGE.nothingToPay;
  return `${CLIENT_PAGE.stillToPay}: ${formatMoney(cents / 100, currency)}`;
}

/** A plain day, in the business's own time zone, or nothing for no date. */
export function formatDay(value: string | null, timeZone: string): string {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return value.slice(0, 10);
  }
}

export type ClientQuote = {
  id: string;
  number: string;
  date: string | null;
  totalCents: number;
  href: string | null;
};

export type ClientInvoice = {
  id: string;
  number: string;
  date: string | null;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  href: string | null;
};

export type ClientProject = {
  id: string;
  name: string;
  stageWords: string;
  date: string | null;
};

export type ClientDocumentTone = "neutral" | "ok" | "warn" | "danger";

export type ClientDocument = {
  id: string;
  kind: "quote" | "invoice";
  number: string;
  date: string | null;
  dateWords: string;
  amountCents: number;
  stateWords: string;
  tone: ClientDocumentTone;
  href: string | null;
};

export type ClientDocumentsView = {
  rows: ClientDocument[];
  page: number;
  total: number;
  hasMore: boolean;
  nextHref: string | null;
};

/** A quote or invoice row as the page reader already holds it, with no database call. */
export type ClientQuoteDocumentSource = {
  id: string;
  number: string;
  status: string;
  valid_until: string | null;
  sent_at: string | null;
  answer_source: string | null;
  created_at: string;
  token: string | null;
  lines: ReadonlyArray<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

export type ClientInvoiceDocumentSource = {
  id: string;
  number: string;
  state: string;
  issue_date: string;
  total_cents: number | string;
  token: string | null;
  payments: ReadonlyArray<{ amount_cents: number | string }> | null;
};

export type ClientPageView = {
  personName: string | null;
  businessName: string;
  logoUrl: string | null;
  currency: string | null;
  timeZone: string;
  quotes: ClientQuote[];
  invoices: ClientInvoice[];
  projects: ClientProject[];
  documents: ClientDocumentsView;
  stillToPayCents: number;
};

/** The first page of the combined list; Show more adds the next page from the server. */
export const CLIENT_DOCUMENTS_PAGE_SIZE = 5;
export const CLIENT_DOCUMENTS_MAX_PAGE = 100;
export const CLIENT_DOCUMENTS_ANCHOR = "quotes-and-invoices";

export function clientDocumentsPage(value: string | number | null | undefined): number {
  const parsed =
    typeof value === "number" ? Math.trunc(value) : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(Math.trunc(parsed), CLIENT_DOCUMENTS_MAX_PAGE);
}

export function clientDocumentsHref(token: string, page: number): string {
  const safePage = clientDocumentsPage(page);
  return `/c/${encodeURIComponent(token)}?page=${safePage}#${CLIENT_DOCUMENTS_ANCHOR}`;
}

const QUOTE_STATUSES: readonly QuoteStatus[] = [
  "draft",
  "sent",
  "accepted",
  "declined",
  "expired",
];

const INVOICE_STATES: readonly CustomerInvoiceState[] = ["draft", "sent", "paid", "void"];

function quoteStatusOf(value: string): QuoteStatus | null {
  return (QUOTE_STATUSES as readonly string[]).includes(value) ? (value as QuoteStatus) : null;
}

function invoiceStateOf(value: string): CustomerInvoiceState | null {
  return (INVOICE_STATES as readonly string[]).includes(value)
    ? (value as CustomerInvoiceState)
    : null;
}

function answerSourceOf(value: string | null): QuoteAnswerSource | null {
  return value === "owner" || value === "customer" ? value : null;
}

function quoteAmountCents(
  lines: ReadonlyArray<{ quantity: number | string; unit_price_cents: number | string }> | null,
): number {
  return (lines ?? []).reduce(
    (sum, line) => sum + Math.round(Number(line.quantity) * Number(line.unit_price_cents)),
    0,
  );
}

/**
 * The customer's quotes and invoices in one newest-first list. Drafts never
 * enter it, and every included quote and invoice carries its plain app state
 * word and its public page link.
 * Paging is a slice of the already-read rows: no query per row or per page.
 */
export function buildClientDocuments({
  quotes,
  invoices,
  today,
  timeZone,
  token,
  page = 1,
}: {
  quotes: ReadonlyArray<ClientQuoteDocumentSource>;
  invoices: ReadonlyArray<ClientInvoiceDocumentSource>;
  today: string;
  timeZone: string;
  token: string;
  page?: string | number | null;
}): ClientDocumentsView {
  type RankedDocument = ClientDocument & { sortDate: string; tie: string };
  const ranked: RankedDocument[] = [];

  for (const quote of quotes) {
    const status = quoteStatusOf(quote.status);
    // A draft has not been sent, so it is never listed and its amount never shows.
    if (!status || status === "draft") continue;
    const view = quoteView(status, quote.valid_until, today, answerSourceOf(quote.answer_source));
    const date = quote.created_at;
    ranked.push({
      id: quote.id,
      kind: "quote",
      number: quote.number,
      date,
      dateWords: formatDay(date, timeZone),
      amountCents: quoteAmountCents(quote.lines),
      stateWords: view.statusWords,
      tone: QUOTE_STATUS_TONE[view.status],
      href: documentHref("q", quote.token),
      sortDate: date.slice(0, 10),
      tie: date,
    });
  }

  for (const invoice of invoices) {
    const state = invoiceStateOf(invoice.state);
    // An invoice created and never sent stays hidden; sent, paid and void show.
    if (!state || state === "draft") continue;
    const totalCents = Number(invoice.total_cents) || 0;
    const paidCents = (invoice.payments ?? []).reduce(
      (sum, payment) => sum + (Number(payment.amount_cents) || 0),
      0,
    );
    const owedCents =
      state === "paid" || state === "void" ? 0 : Math.max(totalCents - paidCents, 0);
    const partPaid = state === "sent" && paidCents > 0 && owedCents > 0;
    const date = invoice.issue_date;
    ranked.push({
      id: invoice.id,
      kind: "invoice",
      number: invoice.number,
      date,
      dateWords: formatDay(date, timeZone),
      amountCents: totalCents,
      stateWords: partPaid ? CLIENT_PAGE.partPaid : INVOICE_STATE[state],
      tone: partPaid ? "warn" : INVOICE_STATE_TONE[state],
      href: documentHref("i", invoice.token),
      sortDate: date.slice(0, 10),
      tie: date,
    });
  }

  ranked.sort(
    (a, b) =>
      b.sortDate.localeCompare(a.sortDate) ||
      b.tie.localeCompare(a.tie) ||
      a.number.localeCompare(b.number),
  );

  const total = ranked.length;
  const maxPage = Math.max(1, Math.ceil(total / CLIENT_DOCUMENTS_PAGE_SIZE));
  const safePage = Math.min(clientDocumentsPage(page), maxPage);
  const rows = ranked
    .slice(0, safePage * CLIENT_DOCUMENTS_PAGE_SIZE)
    .map(({ sortDate: _sortDate, tie: _tie, ...document }) => document);
  const hasMore = rows.length < total;

  return {
    rows,
    page: safePage,
    total,
    hasMore,
    nextHref: hasMore ? clientDocumentsHref(token, safePage + 1) : null,
  };
}
