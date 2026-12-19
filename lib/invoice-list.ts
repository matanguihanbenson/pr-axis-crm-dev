import { formatDate } from "@/lib/utils/format";

export const INVOICE_LIST_EMPTY = {
  search: "No invoices match that search.",
  contact: "No invoices for this contact.",
} as const;

export type InvoiceSearchRow = {
  number: string;
  customerName: string | null;
  companyName: string | null;
};

export function parseInvoiceSearch(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

export function invoiceMatchesSearch(row: InvoiceSearchRow, query: string): boolean {
  const needle = parseInvoiceSearch(query).toLocaleLowerCase("en-US");
  if (!needle) return true;
  return [row.number, row.customerName, row.companyName].some((value) =>
    value?.toLocaleLowerCase("en-US").includes(needle),
  );
}

export function filterInvoiceRows<T extends InvoiceSearchRow>(
  rows: readonly T[],
  query: string,
): T[] {
  if (!parseInvoiceSearch(query)) return [...rows];
  return rows.filter((row) => invoiceMatchesSearch(row, query));
}

export function invoiceListHref({
  query,
  state,
  companyId,
  contactId,
  range,
  filter,
  page,
}: {
  query?: string;
  state?: string;
  companyId?: string;
  contactId?: string;
  range?: string;
  filter?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (state && state !== "all") params.set("state", state);
  const search = parseInvoiceSearch(query);
  if (search) params.set("q", search);
  if (companyId) params.set("company", companyId);
  if (contactId) params.set("contact", contactId);
  if (range && filter) {
    params.set("range", range);
    params.set("filter", filter);
  }
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/invoices?${text}` : "/invoices";
}

export function invoiceDueDateLabel(dueDate: string, timeZone: string): string {
  return formatDate(`${dueDate}T12:00:00Z`, timeZone);
}
