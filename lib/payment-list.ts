import {
  INVOICE_PAYMENT_METHOD_LABEL,
  invoiceMoneyWords,
  normalizeInvoicePaymentMethod,
  type InvoicePaymentMethod,
} from "@/lib/invoice-words";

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

/** "This month", "Last month", "This quarter", "This year" or "All time" as a date range. */
export function paymentRangeBounds(
  range: PaymentRange | "",
  today: string,
): { from: string; to: string } {
  if (range === "all" || !range) return { from: "", to: "" };
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : "1970-01-01";
  const year = Number(safe.slice(0, 4));
  const month = Number(safe.slice(5, 7));
  const monthStart = `${safe.slice(0, 7)}-01`;
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  if (range === "month") return { from: monthStart, to: monthEnd };
  if (range === "last-month") {
    const start = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
    return { from: start, to: end };
  }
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
  { key: "count", label: "Number of payments" },
] as const;

export type PaymentStripKey = (typeof PAYMENT_STRIP)[number]["key"];

export const PAYMENT_STRIP_COPY = {
  hiddenMoney: "The total is hidden for your role.",
  referenceNone: "No reference",
} as const;

/** "Showing: This month" with the range the list is limited to. */
export function paymentShowingWords(range: PaymentRange | ""): string {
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
  range,
  page,
}: {
  query?: string;
  from?: string;
  to?: string;
  method?: string;
  invoiceId?: string;
  range?: PaymentRange | "";
  page?: number;
}): string {
  const params = new URLSearchParams();
  const search = parsePaymentSearch(query);
  if (search) params.set("q", search);
  const picked = parsePaymentRange(range);
  if (picked) params.set("range", picked);
  const start = parsePaymentDate(from);
  if (start) params.set("from", start);
  const end = parsePaymentDate(to);
  if (end) params.set("to", end);
  const paidMethod = parsePaymentMethod(method);
  if (paidMethod) params.set("method", paidMethod);
  if (invoiceId) params.set("invoice", invoiceId);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/payments?${text}` : "/payments";
}
