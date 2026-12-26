import { zonedTimeToUtc } from "@/lib/booking";
import type { QuoteStatus } from "@/lib/quotes-words";
import { escapeOrValue } from "@/lib/utils/postgrest";
import { formatDate } from "@/lib/utils/format";

export const QUOTE_LIST_EMPTY = {
  search: "No quotes match that search.",
  contact: "No quotes for this contact.",
  none: "No quotes yet.",
  waiting: "No quotes are waiting for an answer.",
  "accepted-month": "No quotes were accepted this month.",
  "declined-expired-month": "No quotes were declined or expired this month.",
  drafts: "No draft quotes.",
} as const;

export const QUOTE_STRIP = [
  { key: "waiting", label: "Waiting for an answer" },
  { key: "accepted-month", label: "Accepted this month" },
  { key: "declined-expired-month", label: "Declined or expired this month" },
  { key: "drafts", label: "Drafts" },
] as const;

export type QuoteStripFilter = (typeof QUOTE_STRIP)[number]["key"];

export const QUOTE_STRIP_FILTERS = [
  "waiting",
  "accepted-month",
  "declined-expired-month",
  "drafts",
] as const;

export function quoteStripLabel(filter: QuoteStripFilter): string {
  return QUOTE_STRIP.find((entry) => entry.key === filter)?.label ?? "";
}

export function quoteStripEmptyLine(filter: QuoteStripFilter): string {
  return QUOTE_LIST_EMPTY[filter];
}

/** The month and its UTC bounds in the business's own time zone. */
export function quoteListMonthRange(today: string, timeZone: string): {
  month: string;
  monthStart: string;
  monthEnd: string;
  startIso: string;
  endIso: string;
} {
  const year = Number(today.slice(0, 4));
  const monthNumber = Number(today.slice(5, 7));
  const month = today.slice(0, 7);
  const nextMonth =
    monthNumber === 12
      ? `${year + 1}-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
  return {
    month,
    monthStart: `${month}-01`,
    monthEnd: `${nextMonth}-01`,
    startIso: zonedTimeToUtc(`${month}-01`, "00:00", timeZone).toISOString(),
    endIso: zonedTimeToUtc(`${nextMonth}-01`, "00:00", timeZone).toISOString(),
  };
}

export type QuoteListSummaryRow = {
  status: QuoteStatus;
  totalCents: number;
  validUntil?: string | null;
  answeredAt?: string | null;
};

export type QuoteListTotals = {
  quoteCount: number;
  waitingCount: number;
  waitingCents: number;
  acceptedMonthCents: number;
  declinedExpiredMonthCents: number;
  draftCents: number;
};

export function quoteListSummary(
  rows: ReadonlyArray<QuoteListSummaryRow>,
  options: { today?: string; timeZone?: string } = {},
): QuoteListTotals {
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const timeZone = options.timeZone ?? "UTC";
  const range = quoteListMonthRange(today, timeZone);
  const startMs = Date.parse(range.startIso);
  const endMs = Date.parse(range.endIso);
  const inMonth = (instant: string | null | undefined): boolean => {
    if (!instant) return false;
    const ms = Date.parse(instant);
    return Number.isFinite(ms) && ms >= startMs && ms < endMs;
  };
  let waitingCount = 0;
  let waitingCents = 0;
  let acceptedMonthCents = 0;
  let declinedExpiredMonthCents = 0;
  let draftCents = 0;
  for (const row of rows) {
    if (row.status === "sent") {
      waitingCount += 1;
      waitingCents += row.totalCents;
    } else if (row.status === "accepted") {
      if (inMonth(row.answeredAt)) acceptedMonthCents += row.totalCents;
    } else if (row.status === "declined") {
      if (inMonth(row.answeredAt)) declinedExpiredMonthCents += row.totalCents;
    } else if (row.status === "expired") {
      if (row.validUntil?.slice(0, 7) === range.month) {
        declinedExpiredMonthCents += row.totalCents;
      }
    } else if (row.status === "draft") {
      draftCents += row.totalCents;
    }
  }
  return {
    quoteCount: rows.length,
    waitingCount,
    waitingCents,
    acceptedMonthCents,
    declinedExpiredMonthCents,
    draftCents,
  };
}

/** One or() string for the quote list search on its own columns. */
export function quoteSearchOrFilter(search: string, contactIds: readonly string[]): string {
  const pattern = `%${escapeOrValue(search.trim())}%`;
  const filters = [`number.ilike.${pattern}`, `title.ilike.${pattern}`];
  if (contactIds.length > 0) filters.push(`contact_id.in.(${contactIds.join(",")})`);
  return filters.join(",");
}

export const QUOTE_ORDERS = ["newest", "biggest", "waiting"] as const;
export type QuoteOrder = (typeof QUOTE_ORDERS)[number];

export const QUOTE_ORDER_LABEL: Record<QuoteOrder, string> = {
  newest: "Newest first",
  biggest: "Biggest first",
  waiting: "Waiting longest",
};

export function quoteOrder(value: unknown): QuoteOrder {
  return value === "biggest" || value === "waiting" ? value : "newest";
}

export function quoteListHref({
  query,
  status,
  companyId,
  contactId,
  page,
  order,
}: {
  query?: string;
  status?: string;
  companyId?: string;
  contactId?: string;
  page?: number;
  order?: QuoteOrder;
}): string {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (order && order !== "newest") params.set("order", order);
  if (query?.trim()) params.set("q", query.trim());
  if (companyId) params.set("company", companyId);
  if (contactId) params.set("contact", contactId);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/quotes?${text}` : "/quotes";
}

/** A strip press filters the list; a second press on the active filter clears it. */
export function quoteStripHref({
  filter,
  active,
  query,
  companyId,
  contactId,
}: {
  filter: QuoteStripFilter;
  active: boolean;
  query?: string;
  companyId?: string;
  contactId?: string;
}): string {
  return quoteListHref({
    query,
    status: active ? undefined : filter,
    companyId,
    contactId,
  });
}

export function quoteListDateLabel(
  quote: { validUntil: string | null; sentAt: string | null },
  timeZone: string,
): string {
  if (quote.validUntil) return `Valid until ${formatDate(quote.validUntil, "UTC")}`;
  if (quote.sentAt) return `Sent ${formatDate(quote.sentAt, timeZone)}`;
  return "No end date";
}
