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
  page,
}: {
  query?: string;
  from?: string;
  to?: string;
  method?: string;
  invoiceId?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  const search = parsePaymentSearch(query);
  if (search) params.set("q", search);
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
