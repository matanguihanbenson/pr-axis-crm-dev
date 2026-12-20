import type { QuoteStatus } from "@/lib/quotes-words";
import { escapeOrValue } from "@/lib/utils/postgrest";
import { formatDate } from "@/lib/utils/format";

export const QUOTE_LIST_EMPTY = {
  search: "No quotes match that search.",
  contact: "No quotes for this contact.",
  none: "No quotes yet.",
} as const;

export type QuoteListTotals = {
  quoteCount: number;
  waitingCount: number;
  waitingCents: number;
  acceptedCents: number;
};

export function quoteListSummary(
  rows: ReadonlyArray<{ status: QuoteStatus; totalCents: number }>,
): QuoteListTotals {
  let waitingCount = 0;
  let waitingCents = 0;
  let acceptedCents = 0;
  for (const row of rows) {
    if (row.status === "sent") {
      waitingCount += 1;
      waitingCents += row.totalCents;
    } else if (row.status === "accepted") {
      acceptedCents += row.totalCents;
    }
  }
  return { quoteCount: rows.length, waitingCount, waitingCents, acceptedCents };
}

/** One or() string for the quote list search on its own columns. */
export function quoteSearchOrFilter(search: string, contactIds: readonly string[]): string {
  const pattern = `%${escapeOrValue(search.trim())}%`;
  const filters = [`number.ilike.${pattern}`, `title.ilike.${pattern}`];
  if (contactIds.length > 0) filters.push(`contact_id.in.(${contactIds.join(",")})`);
  return filters.join(",");
}

export function quoteListHref({
  query,
  status,
  companyId,
  contactId,
  page,
}: {
  query?: string;
  status?: string;
  companyId?: string;
  contactId?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (query?.trim()) params.set("q", query.trim());
  if (companyId) params.set("company", companyId);
  if (contactId) params.set("contact", contactId);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/quotes?${text}` : "/quotes";
}

export function quoteListDateLabel(
  quote: { validUntil: string | null; sentAt: string | null },
  timeZone: string,
): string {
  if (quote.validUntil) return `Valid until ${formatDate(quote.validUntil, "UTC")}`;
  if (quote.sentAt) return `Sent ${formatDate(quote.sentAt, timeZone)}`;
  return "No end date";
}
