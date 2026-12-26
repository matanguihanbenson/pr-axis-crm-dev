import { invoiceCountWords as owedInvoiceCountWords } from "@/lib/report-owed";
import type { OwedAgeBandKey } from "@/lib/report-owed";
import { addDays } from "@/lib/booking";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { listCountLine } from "@/lib/list-count";
import { quoteListMonthRange } from "@/lib/quote-list";
import { stripMoneyValues } from "@/lib/strip-money";
import { isValidDateString } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";

export const INVOICE_LIST_EMPTY = {
  search: "No invoices match that search.",
  contact: "No invoices for this contact.",
  waiting: "No invoices are waiting for payment.",
  overdue: "No invoices are overdue.",
  "paid-month": "No payments were received this month.",
  drafts: "No draft invoices.",
} as const;

export const INVOICE_STRIP = [
  { key: "waiting", label: "Waiting for payment" },
  { key: "overdue", label: "Overdue" },
  { key: "paid-month", label: "Paid this month" },
  { key: "drafts", label: "Drafts" },
] as const;

export type InvoiceStripFilter = (typeof INVOICE_STRIP)[number]["key"];

export const INVOICE_STRIP_FILTERS = [
  "waiting",
  "overdue",
  "paid-month",
  "drafts",
] as const;

export function isInvoiceStripFilter(value: unknown): value is InvoiceStripFilter {
  return typeof value === "string" && (INVOICE_STRIP_FILTERS as readonly string[]).includes(value);
}

export function invoiceStripLabel(filter: InvoiceStripFilter): string {
  return INVOICE_STRIP.find((entry) => entry.key === filter)?.label ?? "";
}

export function invoiceStripEmptyLine(filter: InvoiceStripFilter): string {
  return INVOICE_LIST_EMPTY[filter];
}

/**
 * The age buckets the Reports block opens. The window edges are the same rule
 * the database reader uses: 1 to 7 days late, 8 to 30, and more than 30. The
 * list reads the bucket from `filter` so search, paging and the clear link keep it.
 */
export const INVOICE_LATE_FILTERS = [
  {
    key: "late-1-7",
    label: "1 to 7 days late",
    csv: "1-to-7-days-late",
    band: "late_1_7",
    fromDays: 7,
    beforeDays: 0,
  },
  {
    key: "late-8-30",
    label: "8 to 30 days late",
    csv: "8-to-30-days-late",
    band: "late_8_30",
    fromDays: 30,
    beforeDays: 7,
  },
  {
    key: "late-over-30",
    label: "More than 30 days late",
    csv: "more-than-30-days-late",
    band: "late_over_30",
    fromDays: null,
    beforeDays: 30,
  },
] as const;

export type InvoiceLateFilter = (typeof INVOICE_LATE_FILTERS)[number]["key"];

export function parseInvoiceLateFilter(value: unknown): InvoiceLateFilter | null {
  if (typeof value !== "string") return null;
  return INVOICE_LATE_FILTERS.find((entry) => entry.key === value)?.key ?? null;
}

export function invoiceLateLabel(filter: InvoiceLateFilter): string {
  return INVOICE_LATE_FILTERS.find((entry) => entry.key === filter)?.label ?? "";
}

/** The Reports age band that holds exactly the same invoices as this filter. */
export function invoiceLateBand(filter: InvoiceLateFilter): OwedAgeBandKey {
  return INVOICE_LATE_FILTERS.find((entry) => entry.key === filter)?.band ?? "late_1_7";
}

/** "invoices-1-to-7-days-late.csv" for the CSV download of one age bucket. */
export function invoiceLateCsvFileName(filter: InvoiceLateFilter): string {
  const slug = INVOICE_LATE_FILTERS.find((entry) => entry.key === filter)?.csv ?? "late";
  return `invoices-${slug}.csv`;
}

/** "3 invoices, $2,400 owed" above the list for one age bucket. */
export function invoiceLateSummaryWords(
  count: number,
  owedCents: number,
  currency: string | null,
): string {
  return `${owedInvoiceCountWords(count)}, ${invoiceMoneyWords(owedCents, currency)} owed`;
}

/** The due-date window for one age bucket, in the business day. */
export function invoiceLateWindow(
  filter: InvoiceLateFilter,
  today: string,
): { dueFrom: string | null; dueBefore: string } {
  const entry = INVOICE_LATE_FILTERS.find((item) => item.key === filter) ?? INVOICE_LATE_FILTERS[0];
  const dueBefore = addDays(today, -entry.beforeDays);
  return {
    dueFrom: entry.fromDays === null ? null : addDays(today, -entry.fromDays),
    dueBefore,
  };
}

/** The business month bounds and today, all in the business's own time zone. */
export function invoiceStripWindow(today: string, timeZone: string): {
  today: string;
  month: string;
  monthStart: string;
  nextMonthStart: string;
  paidMonthEnd: string;
  startIso: string;
  endIso: string;
} {
  const safe = isValidDateString(today) ? today : "1970-01-01";
  const month = quoteListMonthRange(safe, timeZone);
  return {
    today: safe,
    month: month.month,
    monthStart: month.monthStart,
    nextMonthStart: month.monthEnd,
    paidMonthEnd: addDays(month.monthEnd, -1),
    startIso: month.startIso,
    endIso: month.endIso,
  };
}

export function invoiceCountWords(count: number): string {
  return listCountLine({ shown: count, total: null, one: "invoice", many: "invoices" });
}

export type InvoiceStripCurrencyRow = { currency: string; cents: number };

export type InvoiceStripBucketRaw = {
  count?: number | string | null;
  totals?: Array<{
    currency?: string | null;
    cents?: number | string | null;
  }> | null;
};

export type InvoiceStripRaw = {
  waiting?: InvoiceStripBucketRaw | null;
  overdue?: InvoiceStripBucketRaw | null;
  paidMonth?: Pick<InvoiceStripBucketRaw, "totals"> | null;
  drafts?: InvoiceStripBucketRaw | null;
};

export type InvoiceStripSummary = {
  waitingCount: number;
  waitingTotals: InvoiceStripCurrencyRow[];
  overdueCount: number;
  overdueTotals: InvoiceStripCurrencyRow[];
  paidMonthTotals: InvoiceStripCurrencyRow[];
  draftCount: number;
  draftTotals: InvoiceStripCurrencyRow[];
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function count(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

function normalizeTotals(
  rows: InvoiceStripBucketRaw["totals"],
): InvoiceStripCurrencyRow[] {
  const totals = new Map<string, number>();
  for (const row of rows ?? []) {
    const currency = (row.currency ?? "").trim().toUpperCase();
    const cents = whole(row.cents);
    if (currency && cents > 0) totals.set(currency, cents);
  }
  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, cents]) => ({ currency, cents }));
}

export function buildInvoiceStripSummary(raw: InvoiceStripRaw): InvoiceStripSummary {
  return {
    waitingCount: count(raw.waiting?.count),
    waitingTotals: normalizeTotals(raw.waiting?.totals),
    overdueCount: count(raw.overdue?.count),
    overdueTotals: normalizeTotals(raw.overdue?.totals),
    paidMonthTotals: normalizeTotals(raw.paidMonth?.totals),
    draftCount: count(raw.drafts?.count),
    draftTotals: normalizeTotals(raw.drafts?.totals),
  };
}

export function invoiceStripMoneyValues(
  totals: ReadonlyArray<InvoiceStripCurrencyRow>,
  currency: string | null | undefined,
): string[] {
  return stripMoneyValues(totals, currency);
}

export function invoiceStripDraftBillLines(
  totals: ReadonlyArray<InvoiceStripCurrencyRow>,
  currency: string | null | undefined,
): string[] {
  return stripMoneyValues(totals, currency).map((value) => `Would bill ${value}`);
}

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
  } else if (filter) {
    params.set("filter", filter);
  }
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/invoices?${text}` : "/invoices";
}

/** A strip press filters the list; a second press on the active filter clears it. */
export function invoiceStripHref({
  filter,
  active,
  query,
  companyId,
  contactId,
}: {
  filter: InvoiceStripFilter;
  active: boolean;
  query?: string;
  companyId?: string;
  contactId?: string;
}): string {
  return invoiceListHref({
    query,
    companyId,
    contactId,
    filter: active ? undefined : filter,
  });
}

export function invoiceDueDateLabel(dueDate: string, timeZone: string): string {
  return formatDate(`${dueDate}T12:00:00Z`, timeZone);
}
