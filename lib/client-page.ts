/**
 * The words and the pure arithmetic of a contact's read-only client page. No
 * database call lives here, so the page, the contact card and the tests share
 * one set of rules.
 */

import { formatMoney } from "@/lib/utils/money";

export const CLIENT_PAGE = {
  title: "Your page",
  unavailable: "This page is not available.",
  quotes: "Quotes",
  invoices: "Invoices",
  projects: "Projects",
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

export type ClientPageView = {
  personName: string | null;
  businessName: string;
  logoUrl: string | null;
  currency: string | null;
  timeZone: string;
  quotes: ClientQuote[];
  invoices: ClientInvoice[];
  projects: ClientProject[];
  stillToPayCents: number;
};
