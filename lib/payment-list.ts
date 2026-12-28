import {
  INVOICE_PAYMENT_METHOD_LABEL,
  invoiceMoneyWords,
  normalizeInvoicePaymentMethod,
  type InvoicePaymentMethod,
} from "@/lib/invoice-words";
import { formatMonth } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const PAYMENT_LIST_EMPTY = {
  none: "No payments recorded yet.",
  noneDetail: "Record a payment on an invoice to see it here.",
  range: "No payments in this date range.",
  rangeDetail: "Choose another date range or clear the filters to see every payment.",
  filtered: "No payments match these filters.",
  filteredDetail: "Clear the filters to see every payment.",
  invoice: "No payments recorded on this invoice yet.",
  invoiceDetail: "Clear the filters to see every payment.",
} as const;

/** The named ranges, in the order the list shows them. */
export const PAYMENT_RANGES = [
  { key: "month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "quarter", label: "This quarter" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
] as const;

export type PaymentRange = (typeof PAYMENT_RANGES)[number]["key"];

export function parsePaymentRange(value: unknown): PaymentRange | "" {
  if (typeof value !== "string") return "";
  return PAYMENT_RANGES.some((entry) => entry.key === value) ? (value as PaymentRange) : "";
}

export function paymentRangeLabel(range: PaymentRange | ""): string {
  return PAYMENT_RANGES.find((entry) => entry.key === range)?.label ?? "All time";
}

function parseMonth(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return "";
  return text;
}

export function parsePaymentMonth(value: unknown): string {
  return parseMonth(value);
}

function monthKeyOffset(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7);
}

function monthBoundsFor(month: string): { from: string; to: string } {
  const picked = parseMonth(month);
  if (!picked) return { from: "", to: "" };
  const year = Number(picked.slice(0, 4));
  const monthNumber = Number(picked.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  return { from: `${picked}-01`, to: lastDay };
}

/** The first and last day of one `YYYY-MM` month in the business calendar. */
export function paymentMonthBounds(month: unknown): { from: string; to: string } {
  return monthBoundsFor(parseMonth(month));
}

/** The last twelve months ending at today, newest first, with any chosen month kept. */
export function paymentMonthOptions(
  today: string,
  selected = "",
): Array<{ value: string; label: string }> {
  const safeToday = parsePaymentDate(today) || "1970-01-01";
  const months = new Set<string>();
  let month = safeToday.slice(0, 7);
  for (let index = 0; index < 12; index += 1) {
    months.add(month);
    month = monthKeyOffset(month, -1);
  }
  const picked = parseMonth(selected);
  if (picked) months.add(picked);
  return [...months]
    .sort((left, right) => right.localeCompare(left))
    .map((value) => ({ value, label: formatMonth(value) }));
}

/** "This month", "Last month", "This quarter", "This year" or "All time" as a date range. */
export function paymentRangeBounds(
  range: PaymentRange | "",
  today: string,
): { from: string; to: string } {
  if (range === "all" || !range) return { from: "", to: "" };
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : "1970-01-01";
  if (range === "month") return monthBoundsFor(safe.slice(0, 7));
  if (range === "last-month") return monthBoundsFor(monthKeyOffset(safe.slice(0, 7), -1));
  const year = Number(safe.slice(0, 4));
  const month = Number(safe.slice(5, 7));
  if (range === "quarter") {
    const firstMonth = Math.floor((month - 1) / 3) * 3 + 1;
    const start = `${year}-${String(firstMonth).padStart(2, "0")}-01`;
    const end = new Date(Date.UTC(year, firstMonth + 2, 0)).toISOString().slice(0, 10);
    return { from: start, to: end };
  }
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** The three strip tiles over the list. */
export const PAYMENT_STRIP = [
  { key: "this-month", label: "Received this month" },
  { key: "last-month", label: "Received last month" },
  { key: "change", label: "Change from last month" },
] as const;

export type PaymentStripKey = (typeof PAYMENT_STRIP)[number]["key"];

export const PAYMENT_FILTER_COPY = {
  monthLabel: "Month",
  allMonths: "All months",
} as const;

export const PAYMENT_OVERDUE_COPY = {
  title: "Still owing",
} as const;

export const PAYMENT_STRIP_COPY = {
  hiddenMoney: "The total is hidden for your role.",
  referenceNone: "No reference",
  couldNotLoad: "Could not load",
  sameAsLastMonth: "Same as last month",
  noPaymentsLastMonth: "No payments last month",
  aboutSameAsLastMonth: "About the same as last month",
  moreThanLastMonth: (percent: number) => `${percent}% more than last month`,
  lessThanLastMonth: (percent: number) => `${percent}% less than last month`,
} as const;

export type PaymentStripSummary = {
  thisMonthCents: number;
  lastMonthCents: number;
};

export type PaymentStripTile = {
  key: PaymentStripKey;
  label: string;
  value: string;
  detail: string | null;
};

export type PaymentMonthChange = {
  deltaCents: number;
  direction: "up" | "down" | "same";
};

export function paymentMonthChange(
  thisMonthCents: number,
  lastMonthCents: number,
): PaymentMonthChange {
  const deltaCents = Math.round(thisMonthCents) - Math.round(lastMonthCents);
  return {
    deltaCents,
    direction: deltaCents > 0 ? "up" : deltaCents < 0 ? "down" : "same",
  };
}

function paymentChangeValue(change: PaymentMonthChange, currency: string | null): string {
  if (change.deltaCents === 0) return formatMoney(0, currency);
  if (change.deltaCents > 0) return `+${formatMoney(change.deltaCents / 100, currency)}`;
  return formatMoney(change.deltaCents / 100, currency);
}

function paymentChangeDetail(change: PaymentMonthChange, lastMonthCents: number): string {
  if (lastMonthCents <= 0) {
    return change.deltaCents === 0
      ? PAYMENT_STRIP_COPY.sameAsLastMonth
      : PAYMENT_STRIP_COPY.noPaymentsLastMonth;
  }
  if (change.deltaCents === 0) return PAYMENT_STRIP_COPY.sameAsLastMonth;
  const percent = Math.round((Math.abs(change.deltaCents) / lastMonthCents) * 100);
  if (percent === 0) return PAYMENT_STRIP_COPY.aboutSameAsLastMonth;
  return change.deltaCents > 0
    ? PAYMENT_STRIP_COPY.moreThanLastMonth(percent)
    : PAYMENT_STRIP_COPY.lessThanLastMonth(percent);
}

/** The month strip, or `Could not load` for every tile when its read failed. */
export function paymentStripTiles(
  summary: PaymentStripSummary | null,
  options: { showMoney: boolean; currency: string | null },
): PaymentStripTile[] {
  const { showMoney, currency } = options;
  return PAYMENT_STRIP.map((tile) => {
    if (!showMoney) {
      return {
        key: tile.key,
        label: tile.label,
        value: PAYMENT_STRIP_COPY.hiddenMoney,
        detail: null,
      };
    }
    if (!summary) {
      return {
        key: tile.key,
        label: tile.label,
        value: PAYMENT_STRIP_COPY.couldNotLoad,
        detail: null,
      };
    }
    if (tile.key === "this-month") {
      return {
        key: tile.key,
        label: tile.label,
        value: formatMoney(summary.thisMonthCents / 100, currency),
        detail: null,
      };
    }
    if (tile.key === "last-month") {
      return {
        key: tile.key,
        label: tile.label,
        value: formatMoney(summary.lastMonthCents / 100, currency),
        detail: null,
      };
    }
    const change = paymentMonthChange(summary.thisMonthCents, summary.lastMonthCents);
    return {
      key: tile.key,
      label: tile.label,
      value: paymentChangeValue(change, currency),
      detail: paymentChangeDetail(change, summary.lastMonthCents),
    };
  });
}

export type PaymentOverdueRow = {
  id: string;
  number: string;
  customerName: string | null;
  owedCents: number;
  dueDate: string;
  daysLate: number;
};

export type PaymentOverdueBlock = {
  count: number;
  totalCents: number;
  rows: PaymentOverdueRow[];
};

/** "$1,250 unpaid on 2 overdue invoices." or "$1,000 unpaid on 1 overdue invoice." */
export function paymentOverdueLine(
  count: number,
  totalCents: number,
  currency: string | null,
): string {
  const invoices =
    count === 1 ? "1 overdue invoice" : `${count.toLocaleString("en-US")} overdue invoices`;
  return `${invoiceMoneyWords(totalCents, currency)} unpaid on ${invoices}.`;
}

/** "Showing: This month" or "Showing: November 2026" for the active date filter. */
export function paymentShowingWords(range: PaymentRange | "", month = ""): string {
  const picked = parseMonth(month);
  if (picked) return `Showing: ${formatMonth(picked)}`;
  return `Showing: ${paymentRangeLabel(range)}`;
}

/** `payments-2026-12-01-to-2026-12-31.csv`, or `payments-all-time.csv`. */
export function paymentCsvFileName(from: string, to: string): string {
  const start = parsePaymentDate(from);
  const end = parsePaymentDate(to);
  if (!start || !end) return "payments-all-time.csv";
  return `payments-${start}-to-${end}.csv`;
}

export function parsePaymentSearch(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `?contact=<id>`, the real client filter. Anything else is no filter. */
export function parsePaymentContact(value: unknown): string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim()) ? value.trim() : "";
}

export const PAYMENT_CONTACT_FILTER = {
  line: (name: string) => `Showing payments from ${name}.`,
  showAll: "Show all payments",
} as const;

export function parsePaymentDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const at = Date.parse(`${text}T00:00:00.000Z`);
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== text) return "";
  return text;
}

export function parsePaymentMethod(value: unknown): InvoicePaymentMethod | "" {
  if (typeof value !== "string") return "";
  return normalizeInvoicePaymentMethod(value) ?? "";
}

export function paymentMethodWords(method: InvoicePaymentMethod | string): string {
  return INVOICE_PAYMENT_METHOD_LABEL[method as InvoicePaymentMethod] ?? "Other";
}

export function paymentSummaryWords(
  count: number,
  totalCents: number,
  currency: string | null,
): string {
  const payments = count === 1 ? "payment" : "payments";
  return `${count.toLocaleString("en-US")} ${payments}, ${invoiceMoneyWords(totalCents, currency)} total.`;
}

export function paymentListHref({
  query,
  from,
  to,
  method,
  invoiceId,
  contactId,
  range,
  month,
  page,
}: {
  query?: string;
  from?: string;
  to?: string;
  method?: string;
  invoiceId?: string;
  contactId?: string;
  range?: PaymentRange | "";
  month?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  const search = parsePaymentSearch(query);
  if (search) params.set("q", search);
  const pickedMonth = parseMonth(month);
  if (pickedMonth) {
    params.set("month", pickedMonth);
  } else {
    const picked = parsePaymentRange(range);
    if (picked) params.set("range", picked);
    const start = parsePaymentDate(from);
    if (start) params.set("from", start);
    const end = parsePaymentDate(to);
    if (end) params.set("to", end);
  }
  const paidMethod = parsePaymentMethod(method);
  if (paidMethod) params.set("method", paidMethod);
  if (invoiceId) params.set("invoice", invoiceId);
  const client = parsePaymentContact(contactId);
  if (client) params.set("contact", client);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/payments?${text}` : "/payments";
}
