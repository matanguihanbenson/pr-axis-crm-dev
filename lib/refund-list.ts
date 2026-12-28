import { paymentRangeBounds } from "@/lib/payment-list";
import { formatMoney } from "@/lib/utils/money";

/** The range the Refunds page shows. Small on purpose: three choices. */
export const REFUND_RANGES = [
  { key: "month", label: "This month" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
] as const;

export type RefundRange = (typeof REFUND_RANGES)[number]["key"];

export const REFUND_LIST_COPY = {
  title: "Refunds",
  description: "Money you gave back, newest first.",
  rangeLabel: "Refund range",
  columns: {
    day: "Refund day",
    client: "Client",
    invoice: "Invoice",
    amount: "Amount",
    reason: "Reason",
    markedBy: "Marked by",
  },
  noReason: "No reason given",
  shown: (shown: number, total: number) =>
    `Showing ${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} refunds.`,
  loadMore: "Load the next 200",
  noClient: "No contact",
  teamMember: "Team member",
  couldNotLoad: "The refunds could not be loaded.",
  hiddenMoney: "The total is hidden for your role.",
  when: {
    month: "in this month",
    year: "in this year",
    all: "so far",
  } as const,
} as const;

export function parseRefundRange(value: unknown): RefundRange {
  if (typeof value !== "string") return "year";
  return REFUND_RANGES.some((entry) => entry.key === value) ? (value as RefundRange) : "year";
}

export function refundRangeWhen(range: RefundRange): string {
  return REFUND_LIST_COPY.when[range];
}

/** The same bounds the money pages use, so a month here means the same month. */
export function refundRangeBounds(range: RefundRange, today: string): { from: string; to: string } {
  return paymentRangeBounds(range, today);
}

export function refundHref(range: RefundRange, page = 1): string {
  const params = new URLSearchParams();
  if (range !== "year") params.set("range", range);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/refunds?${query}` : "/refunds";
}

export function refundTotalWords(cents: number, currency: string, range: RefundRange): string {
  return `${formatMoney(Math.round(cents) / 100, currency)} refunded ${refundRangeWhen(range)}.`;
}

/** One line per currency, most money first. Currencies are never added together. */
export function refundTotalLines(totals: Map<string, number>, range: RefundRange): string[] {
  return [...totals.entries()]
    .filter(([, cents]) => cents > 0)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([currency, cents]) => refundTotalWords(cents, currency, range));
}

export function refundEmptyWords(range: RefundRange): string {
  return `No money refunded ${refundRangeWhen(range)}.`;
}
