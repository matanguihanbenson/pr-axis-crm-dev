import { invoiceLateCsvFileName, parseInvoiceLateFilter } from "./invoice-list";

export type ListExportNameKind =
  | "companies"
  | "contacts"
  | "deals"
  | "invoices"
  | "payments"
  | "refunds"
  | "projects"
  | "visits"
  | "quotes"
  | "services"
  | "expenses";

const VIEW_SLUG: Partial<Record<ListExportNameKind, Record<string, string>>> = {
  companies: {
    owes: "owes-you-money",
    quiet: "quiet",
    new: "added-this-month",
  },
  contacts: {
    owed: "owe-you-money",
    quiet: "quiet",
    new: "added-this-month",
    "no-tags": "no-tags",
  },
  projects: {
    owes: "owe-you-money",
    in_progress: "in-progress",
    done: "done",
  },
  payments: {
    "this-month": "this-month",
    "last-month": "last-month",
    "by-client": "by-client",
    overdue: "overdue",
    "biggest-first": "biggest-first",
  },
  quotes: {
    waiting: "waiting",
    sent: "sent",
    accepted: "accepted",
    declined: "declined",
    expired: "expired",
    nudge: "needs-a-nudge",
    "order-biggest": "biggest-first",
    "order-waiting": "waiting-longest",
  },
};

/**
 * `companies-owes-you-money.csv` for a filtered list, `companies-2026-12-26.csv`
 * for the unfiltered one. Two views of one list never share a name.
 */
export function listExportFilename(
  kind: ListExportNameKind,
  view: string | null | undefined,
  date: string,
): string {
  const key = typeof view === "string" ? view.trim() : "";
  if (!key || key === "all") return `${kind}-${date}.csv`;
  if (kind === "invoices") {
    const late = parseInvoiceLateFilter(key);
    return late ? invoiceLateCsvFileName(late) : `${kind}-${date}.csv`;
  }
  const slug = VIEW_SLUG[kind]?.[key];
  return slug ? `${kind}-${slug}.csv` : `${kind}-${date}.csv`;
}
