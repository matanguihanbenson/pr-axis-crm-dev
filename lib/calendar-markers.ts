import {
  invoiceMoneyWords,
  invoiceOverdueDaysFor,
  invoiceOverdueWords,
} from "@/lib/invoice-words";
import { invoicePaidCents } from "@/lib/money-paid";
import { expenseRepeatNextDate, isExpenseRepeatRule } from "@/lib/expenses";
import { featureKey } from "@/lib/modules";
import { PROJECT_HEADER_EMPTY } from "@/lib/projects";
import { quoteTotalCents } from "@/lib/quotes-words";

export const CALENDAR_MARKER_LIMIT = 3;

export const CALENDAR_MARKER_COPY = {
  invoiceDue: "Invoice due",
  quoteExpires: "Quote expires",
  projectDue: "Project due",
  repeatExpense: "Repeating expense",
  dayListTitle: "Money and project dates",
  more: (count: number) => `+${count} more`,
  moreLabel: (count: number) => `Show ${count} more for this day`,
} as const;

export type CalendarMarkerKind = "invoice" | "quote" | "project" | "expense";

export type CalendarMarker = {
  id: string;
  kind: CalendarMarkerKind;
  day: string;
  label: string;
  detail: string | null;
  amountCents: number | null;
  amountWords: string | null;
  overdueWords: string | null;
  href: string;
};

export type CalendarMarkerOptions = {
  canSeeMoney: boolean;
  currency: string | null;
  includeInvoices: boolean;
  includeQuotes: boolean;
  includeProjects: boolean;
  includeExpenses: boolean;
};

export const CALENDAR_MARKER_NONE_OPTIONS: CalendarMarkerOptions = {
  canSeeMoney: false,
  currency: null,
  includeInvoices: false,
  includeQuotes: false,
  includeProjects: false,
  includeExpenses: false,
};

const KIND_ORDER: Record<CalendarMarkerKind, number> = {
  invoice: 0,
  quote: 1,
  project: 2,
  expense: 3,
};

export type CalendarMarkerInvoiceInput = {
  id: string;
  number: string;
  due_date: string;
  state: string;
  total_cents: number | string;
  currency?: string | null;
  payments?: ReadonlyArray<{ amount_cents: number | string }> | null;
};

export type CalendarMarkerQuoteInput = {
  id: string;
  number: string;
  title: string;
  status: string;
  valid_until: string | null;
  lines?: ReadonlyArray<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

export type CalendarMarkerProjectInput = {
  id: string;
  name: string;
  due_date: string | null;
  value_cents: number | string | null;
};

export type CalendarMarkerExpenseInput = {
  id: string;
  paid_to: string;
  amount_cents: number | string;
  repeat_rule: string;
  repeat_anchor: string | null;
  repeat_index: number | string | null;
  repeat_stopped_at: string | null;
  repeat_source_id: string | null;
  spent_on: string;
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function dayText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!DAY_KEY.test(text)) return null;
  return Number.isFinite(Date.parse(`${text}T12:00:00.000Z`)) ? text : null;
}

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : 0;
}

function businessCurrency(value: string | null): string {
  return value?.trim().toUpperCase() || "USD";
}

/**
 * The options the calendar page and its month action share. A route the
 * business cannot open gets no marker, so a marker never points at a 404.
 */
export function calendarMarkerOptions(input: {
  canSeeMoney: boolean;
  currency: string | null;
  enabledFeatures: readonly string[];
}): CalendarMarkerOptions {
  const quotesOn = input.enabledFeatures.includes(featureKey("core_crm", "quotes"));
  return {
    canSeeMoney: input.canSeeMoney,
    currency: input.currency,
    includeInvoices: quotesOn,
    includeQuotes: quotesOn,
    includeProjects: input.enabledFeatures.includes(featureKey("core_crm", "projects")),
    includeExpenses: input.enabledFeatures.includes(featureKey("expenses", "expenses")),
  };
}

export function mapCalendarInvoiceMarkers(
  rows: ReadonlyArray<CalendarMarkerInvoiceInput>,
  options: { today: string; currency: string | null },
): CalendarMarker[] {
  const currency = businessCurrency(options.currency);
  const markers: CalendarMarker[] = [];
  for (const row of rows) {
    if (row.state !== "sent") continue;
    const day = dayText(row.due_date);
    const id = row.id.trim();
    if (!day || !id) continue;
    const totalCents = whole(row.total_cents);
    const paidCents = (row.payments ?? []).reduce(
      (sum, payment) => sum + whole(payment.amount_cents),
      0,
    );
    const paid = invoicePaidCents({ state: "sent", totalCents, paidCents });
    const owedCents = Math.max(totalCents - paid, 0);
    if (owedCents <= 0) continue;
    const overdueDays = invoiceOverdueDaysFor("sent", day, owedCents, options.today);
    markers.push({
      id: `invoice:${id}`,
      kind: "invoice",
      day,
      label: CALENDAR_MARKER_COPY.invoiceDue,
      detail: row.number.trim(),
      amountCents: owedCents,
      amountWords: invoiceMoneyWords(owedCents, currency),
      overdueWords: overdueDays !== null ? invoiceOverdueWords(overdueDays) : null,
      href: `/invoices/${encodeURIComponent(id)}`,
    });
  }
  return markers;
}

export function mapCalendarQuoteMarkers(
  rows: ReadonlyArray<CalendarMarkerQuoteInput>,
  options: { currency: string | null },
): CalendarMarker[] {
  const currency = businessCurrency(options.currency);
  const markers: CalendarMarker[] = [];
  for (const row of rows) {
    if (row.status !== "draft" && row.status !== "sent") continue;
    const day = dayText(row.valid_until);
    const id = row.id.trim();
    if (!day || !id) continue;
    const totalCents = quoteTotalCents(
      (row.lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity),
        unitPriceCents: whole(line.unit_price_cents),
      })),
    );
    const number = row.number.trim();
    const title = row.title.trim();
    markers.push({
      id: `quote:${id}`,
      kind: "quote",
      day,
      label: CALENDAR_MARKER_COPY.quoteExpires,
      detail: title ? `${number}: ${title}` : number,
      amountCents: totalCents,
      amountWords: invoiceMoneyWords(totalCents, currency),
      overdueWords: null,
      href: `/quotes/${encodeURIComponent(id)}`,
    });
  }
  return markers;
}

export function mapCalendarProjectMarkers(
  rows: ReadonlyArray<CalendarMarkerProjectInput>,
  options: { currency: string | null; canSeeMoney: boolean },
): CalendarMarker[] {
  const currency = businessCurrency(options.currency);
  const markers: CalendarMarker[] = [];
  for (const row of rows) {
    const day = dayText(row.due_date);
    const id = row.id.trim();
    if (!day || !id) continue;
    const hasValue =
      row.value_cents !== null &&
      row.value_cents !== undefined &&
      Number.isFinite(Number(row.value_cents));
    const valueCents = hasValue ? whole(row.value_cents) : null;
    markers.push({
      id: `project:${id}`,
      kind: "project",
      day,
      label: CALENDAR_MARKER_COPY.projectDue,
      detail: row.name.trim() || null,
      amountCents: options.canSeeMoney ? valueCents : null,
      amountWords: options.canSeeMoney
        ? valueCents === null
          ? PROJECT_HEADER_EMPTY.value
          : invoiceMoneyWords(valueCents, currency)
        : null,
      overdueWords: null,
      href: `/projects/${encodeURIComponent(id)}`,
    });
  }
  return markers;
}

export function mapCalendarExpenseMarkers(
  rows: ReadonlyArray<CalendarMarkerExpenseInput>,
  options: { currency: string | null },
): CalendarMarker[] {
  const currency = businessCurrency(options.currency);
  const markers: CalendarMarker[] = [];
  for (const row of rows) {
    if (!isExpenseRepeatRule(row.repeat_rule) || row.repeat_rule === "none") continue;
    if (row.repeat_stopped_at !== null || row.repeat_source_id !== null) continue;
    const anchor = dayText(row.repeat_anchor) ?? dayText(row.spent_on);
    const id = row.id.trim();
    if (!anchor || !id) continue;
    const nextDay = expenseRepeatNextDate(anchor, row.repeat_rule, Number(row.repeat_index ?? 0));
    if (!nextDay) continue;
    const amountCents = whole(row.amount_cents);
    markers.push({
      id: `expense:${id}`,
      kind: "expense",
      day: nextDay,
      label: CALENDAR_MARKER_COPY.repeatExpense,
      detail: row.paid_to.trim() || null,
      amountCents,
      amountWords: invoiceMoneyWords(amountCents, currency),
      overdueWords: null,
      href: `/expenses?expense=${encodeURIComponent(id)}`,
    });
  }
  return markers;
}

export function buildCalendarMarkers(input: {
  from: string;
  to: string;
  today: string;
  currency: string | null;
  canSeeMoney: boolean;
  includeInvoices: boolean;
  includeQuotes: boolean;
  includeProjects: boolean;
  includeExpenses: boolean;
  invoices?: ReadonlyArray<CalendarMarkerInvoiceInput>;
  quotes?: ReadonlyArray<CalendarMarkerQuoteInput>;
  projects?: ReadonlyArray<CalendarMarkerProjectInput>;
  expenses?: ReadonlyArray<CalendarMarkerExpenseInput>;
}): CalendarMarker[] {
  const markers: CalendarMarker[] = [];
  if (input.canSeeMoney && input.includeInvoices) {
    markers.push(...mapCalendarInvoiceMarkers(input.invoices ?? [], input));
  }
  if (input.canSeeMoney && input.includeQuotes) {
    markers.push(...mapCalendarQuoteMarkers(input.quotes ?? [], input));
  }
  if (input.includeProjects) {
    markers.push(
      ...mapCalendarProjectMarkers(input.projects ?? [], {
        currency: input.currency,
        canSeeMoney: input.canSeeMoney,
      }),
    );
  }
  if (input.canSeeMoney && input.includeExpenses) {
    markers.push(...mapCalendarExpenseMarkers(input.expenses ?? [], input));
  }
  return markers
    .filter((marker) => marker.day >= input.from && marker.day <= input.to)
    .toSorted(
      (left, right) =>
        left.day.localeCompare(right.day) ||
        Number(Boolean(right.overdueWords)) - Number(Boolean(left.overdueWords)) ||
        KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
        left.id.localeCompare(right.id),
    );
}

export function calendarMarkerSlice(
  markers: ReadonlyArray<CalendarMarker>,
  limit = CALENDAR_MARKER_LIMIT,
) {
  const safe = Math.max(0, Math.trunc(limit));
  const shown = markers.slice(0, safe);
  const extra = Math.max(0, markers.length - shown.length);
  return {
    shown,
    extra,
    moreLabel: extra > 0 ? CALENDAR_MARKER_COPY.more(extra) : null,
  };
}

export function groupCalendarMarkers(
  markers: ReadonlyArray<CalendarMarker>,
): Map<string, CalendarMarker[]> {
  const byDay = new Map<string, CalendarMarker[]>();
  for (const marker of markers) {
    const day = byDay.get(marker.day);
    if (day) day.push(marker);
    else byDay.set(marker.day, [marker]);
  }
  return byDay;
}
