import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { zonedTimeToUtc } from "@/lib/booking";
import { invoiceOverdueDays } from "@/lib/invoice-words";
import { invoicePaidCents } from "@/lib/money-paid";
import { quoteTotalCents } from "@/lib/quotes-words";
import { nextBusinessDay } from "@/lib/money-month";
import { buildReportClients, type ReportClientsData } from "@/lib/report-clients";
import { quoteWinRatePercent } from "@/lib/report-quotes";
import {
  incomeSharePercent,
  MONEY_RECEIVED_RULE,
  REPORT_INCOME_TOP,
  type ReportClient,
  type ReportIncomeTotals,
} from "@/lib/report-income";
import { query, queryPage, type Result } from "./result";

export const REPORT_KEYS = ["this_month", "last_month", "this_quarter", "this_year"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export const REPORT_RANGES: ReadonlyArray<{ key: ReportKey; label: string }> = [
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "this_quarter", label: "This quarter" },
  { key: "this_year", label: "This year" },
];

export const REPORT_EMPTY = {
  moneyIn: "No payments received in this range.",
  stillOwed: "No sent invoice has a balance.",
  visits: "No completed visits in this range.",
  deals: "No deal was won or lost in this range.",
  topServices: "No service has a completed visit in this range.",
  bookingsPipeline: "No bookings or open pipeline in this range yet.",
  acceptedQuotes: "No accepted quote in this range yet.",
} as const;


export type ReportTopService = {
  serviceId: string;
  name: string;
  completedCount: number;
  valueCents: number;
};

export type ReportMonth = {
  key: string;
  shortLabel: string;
  fullLabel: string;
};

export type ReportRange = {
  key: ReportKey;
  title: string;
  label: string;
  from: string;
  to: string;
  startIso: string;
  endIso: string;
  months: ReportMonth[];
};

export type ReportData = {
  range: ReportRange;
  currency: string | null;
  moneyIn: {
    totalCents: number;
    months: Array<{ key: string; label: string; fullLabel: string; amountCents: number }>;
  };
  stillOwed: {
    totalCents: number;
    notYetDueCents: number;
    overdueCents: number;
    late1To30Cents: number;
    lateOver30Cents: number;
    notYetDueCount: number;
    overdueCount: number;
    late1To30Count: number;
    lateOver30Count: number;
  };
  quotes: {
    acceptedValueCents: number;
    averageAcceptedCents: number | null;
  };
  quoteWin: {
    sentCount: number;
    acceptedCount: number;
    winRatePercent: number | null;
    waitingCents: number;
    waitingCount: number;
  };
  collected: { totalCents: number };
  visits: {
    completedCount: number;
    bookingValueCents: number;
  };
  deals: {
    wonCount: number;
    wonValueCents: number;
    lostCount: number;
    lostValueCents: number;
    openCount: number;
    openValueCents: number;
  };
  topServices: ReportTopService[];
  topClients: ReportClient[];
  topClientIncome: ReportIncomeTotals;
  bookings: { madeCount: number };
};

type MonthRef = { year: number; month: number };

type PaymentRow = {
  amount_cents: number | string;
  paid_on: string;
};

type InvoiceRow = {
  due_date: string;
  total_cents: number | string;
  payments: Array<{ amount_cents: number | string }> | null;
};

type Joined<T> = T | T[] | null;
type ServiceJoin = Joined<{ name: string | null }>;

type VisitRow = {
  price_cents: number | string | null;
  service_id: string | null;
  service: ServiceJoin;
};

type ArchiveRow = {
  contact_lifecycle?: string | null;
  value_amount: number | string | null;
  value_currency_code: string | null;
  archived_at: string;
  row?: unknown;
};

type OpenRow = {
  value_amount: number | string | null;
  value_currency_code: string | null;
  created_at: string;
  closed_at: string | null;
  archived_at: string | null;
  deleted_at: string | null;
};

type ClientPaymentRow = {
  amount_cents: number | string;
  invoice: Joined<{
    id: string;
    contact_id: string | null;
    company_id: string | null;
  }>;
};

type NamedRow = { id: string; name: string };

type QuoteRow = {
  status: string;
  sent_at: string | null;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
  invoices: Array<{ id: string }> | null;
};

function quoteCents(quote: QuoteRow): number {
  return quoteTotalCents(
    (quote.lines ?? []).map((line) => ({
      description: "",
      quantity: numberValue(line.quantity),
      unitPriceCents: wholeCents(line.unit_price_cents),
    })),
  );
}

/** One line under the range buttons, built from the numbers on the page. */
export function moneyReportLine(summary: {
  sentCount: number;
  acceptedCount: number;
  collectedWords: string;
}): string {
  const sent =
    summary.sentCount === 0
      ? "No quotes sent"
      : summary.sentCount === 1
        ? "1 quote sent"
        : `${summary.sentCount} quotes sent`;
  return `${sent}, ${summary.acceptedCount} accepted, ${summary.collectedWords} collected.`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function addMonth(ref: MonthRef, delta: number): MonthRef {
  const total = ref.year * 12 + (ref.month - 1) + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 };
}

function daysInMonth(ref: MonthRef): number {
  return new Date(Date.UTC(ref.year, ref.month, 0)).getUTCDate();
}

function monthKey(ref: MonthRef): string {
  return `${ref.year}-${pad(ref.month)}`;
}

function monthLabel(ref: MonthRef, style: "short" | "long"): string {
  return new Intl.DateTimeFormat("en-US", {
    month: style === "short" ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${monthKey(ref)}-01T12:00:00Z`));
}

function monthsFrom(start: MonthRef, count: number): ReportMonth[] {
  return Array.from({ length: count }, (_, index) => {
    const ref = addMonth(start, index);
    return {
      key: monthKey(ref),
      shortLabel: monthLabel(ref, "short"),
      fullLabel: monthLabel(ref, "long"),
    };
  });
}

function parseToday(today: string): MonthRef {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return { year: 1970, month: 1 };
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return { year: 1970, month: 1 };
  return { year, month };
}

export function reportRange(key: ReportKey, today: string, timeZone = "UTC"): ReportRange {
  const current = parseToday(today);
  let first: MonthRef;
  let last: MonthRef;
  let nextMonth: MonthRef;
  let monthCount: number;
  let title: string;
  let label: string;

  if (key === "last_month") {
    first = addMonth(current, -1);
    last = first;
    nextMonth = current;
    monthCount = 1;
    title = "Last month";
    label = "last month";
  } else if (key === "this_quarter") {
    const quarterStartMonth = Math.floor((current.month - 1) / 3) * 3 + 1;
    first = { year: current.year, month: quarterStartMonth };
    last = addMonth(first, 2);
    nextMonth = addMonth(first, 3);
    monthCount = 3;
    title = "This quarter";
    label = "this quarter";
  } else if (key === "this_year") {
    first = { year: current.year, month: 1 };
    last = { year: current.year, month: 12 };
    nextMonth = { year: current.year + 1, month: 1 };
    monthCount = 12;
    title = "This year";
    label = "this year";
  } else {
    first = current;
    last = current;
    nextMonth = addMonth(current, 1);
    monthCount = 1;
    title = "This month";
    label = "this month";
  }

  const from = isoDay(first.year, first.month, 1);
  const to = isoDay(last.year, last.month, daysInMonth(last));
  const endExclusive = isoDay(nextMonth.year, nextMonth.month, 1);

  return {
    key,
    title,
    label,
    from,
    to,
    startIso: zonedTimeToUtc(from, "00:00", timeZone).toISOString(),
    endIso: zonedTimeToUtc(endExclusive, "00:00", timeZone).toISOString(),
    months: monthsFrom(first, monthCount),
  };
}

export function rangeDates(range: ReportRange): string {
  const format = (date: string) =>
    new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00.000Z`));
  return `${format(range.from)} to ${format(range.to)}`;
}

function numberValue(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function wholeCents(value: number | string | null | undefined): number {
  return Math.round(numberValue(value));
}

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function joinedService(value: ServiceJoin): { name: string | null } | null {
  return one(value);
}

function dealAmount(
  row: { value_amount: number | string | null; value_currency_code: string | null },
  currency: string | null,
): number {
  if (row.value_amount == null) return 0;
  const amount = numberValue(row.value_amount);
  if (currency == null) return amount;
  return (row.value_currency_code ?? "").toUpperCase() === currency.toUpperCase() ? amount : 0;
}

function archivedCreatedAt(row: unknown): string | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const created = (row as Record<string, unknown>).created_at;
  return typeof created === "string" ? created : null;
}

export async function getReports(
  supabase: SupabaseClient,
  tenantId: string,
  options: { key: ReportKey; today: string; timeZone?: string; currency: string | null },
): Promise<Result<ReportData>> {
  const range = reportRange(options.key, options.today, options.timeZone ?? "UTC");
  const currency = options.currency;
  const today = options.today;

  const visitRange = `and(starts_at.gte.${range.startIso},starts_at.lt.${range.endIso}),and(starts_at.is.null,booking_date.gte.${range.from},booking_date.lte.${range.to})`;

  const [
    paymentsResult,
    clientPaymentsResult,
    bookingsMadeResult,
    invoicesResult,
    visitsResult,
    closedDealsResult,
    currentDealsResult,
    laterArchivedResult,
    quotesResult,
  ] = await Promise.all([
    query<PaymentRow[]>(() =>
      supabase
        .from("customer_invoice_payments")
        .select("amount_cents, paid_on")
        .eq("tenant_id", tenantId)
        .gte("paid_on", range.from)
        .lte("paid_on", range.to),
    ),
    query<ClientPaymentRow[]>(() => {
      const payments = supabase
        .from("customer_invoice_payments")
        .select(
          "amount_cents, invoice:customer_invoices!inner(id, contact_id, company_id, tenant_id, state, currency)",
        )
        .eq("tenant_id", tenantId)
        .gte("paid_on", range.from)
        .lte("paid_on", range.to)
        .eq("invoice.tenant_id", tenantId)
        .in("invoice.state", [...MONEY_RECEIVED_RULE.states]);
      return currency ? payments.eq("invoice.currency", currency) : payments;
    }),
    queryPage<{ id: string }>(() =>
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .gte("created_at", range.startIso)
        .lt("created_at", range.endIso),
    ),
    query<InvoiceRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("due_date, total_cents, payments:customer_invoice_payments(amount_cents)")
        .eq("tenant_id", tenantId)
        .eq("state", "sent"),
    ),
    query<VisitRow[]>(() =>
      supabase
        .from("appointments")
        .select("price_cents, service_id, service:services(name)")
        .eq("tenant_id", tenantId)
        .eq("status", "completed")
        .eq("is_test", false)
        .is("deleted_at", null)
        .or(visitRange),
    ),
    query<ArchiveRow[]>(() =>
      supabase
        .from("opportunity_archive")
        .select("contact_lifecycle, value_amount, value_currency_code, archived_at, row")
        .eq("tenant_id", tenantId)
        .in("contact_lifecycle", ["won", "lost"])
        .gte("archived_at", range.startIso)
        .lt("archived_at", range.endIso),
    ),
    query<OpenRow[]>(() =>
      supabase
        .from("opportunities")
        .select(
          "value_amount, value_currency_code, created_at, closed_at, archived_at, deleted_at, contact:contacts!inner(deleted_at)",
        )
        .eq("tenant_id", tenantId)
        .lt("created_at", range.endIso)
        .is("contact.deleted_at", null),
    ),
    query<ArchiveRow[]>(() =>
      supabase
        .from("opportunity_archive")
        .select("value_amount, value_currency_code, archived_at, row")
        .eq("tenant_id", tenantId)
        .gte("archived_at", range.endIso),
    ),
    query<QuoteRow[]>(() =>
      supabase
        .from("quotes")
        .select("status, sent_at, lines:quote_lines(quantity, unit_price_cents), invoices:customer_invoices(id)")
        .eq("tenant_id", tenantId)
        .neq("status", "draft")
        .gte("sent_at", range.startIso)
        .lt("sent_at", range.endIso),
    ),
  ]);

  if (!paymentsResult.ok) return paymentsResult;
  if (!clientPaymentsResult.ok) return clientPaymentsResult;
  if (!bookingsMadeResult.ok) return bookingsMadeResult;
  if (!invoicesResult.ok) return invoicesResult;
  if (!visitsResult.ok) return visitsResult;
  if (!closedDealsResult.ok) return closedDealsResult;
  if (!currentDealsResult.ok) return currentDealsResult;
  if (!laterArchivedResult.ok) return laterArchivedResult;
  if (!quotesResult.ok) return quotesResult;

  const monthTotals = new Map(range.months.map((month) => [month.key, 0]));
  let moneyInTotal = 0;
  for (const payment of paymentsResult.data) {
    const amount = wholeCents(payment.amount_cents);
    moneyInTotal += amount;
    const key = payment.paid_on.slice(0, 7);
    if (monthTotals.has(key)) monthTotals.set(key, (monthTotals.get(key) ?? 0) + amount);
  }
  const moneyInMonths = range.months.map((month) => ({
    key: month.key,
    label: range.months.length === 1 ? month.fullLabel : month.shortLabel,
    fullLabel: month.fullLabel,
    amountCents: monthTotals.get(month.key) ?? 0,
  }));

  let notYetDueCents = 0;
  let overdueCents = 0;
  let late1To30Cents = 0;
  let lateOver30Cents = 0;
  let notYetDueCount = 0;
  let overdueCount = 0;
  let late1To30Count = 0;
  let lateOver30Count = 0;
  for (const invoice of invoicesResult.data) {
    const paid = (invoice.payments ?? []).reduce(
      (sum, payment) => sum + wholeCents(payment.amount_cents),
      0,
    );
    const owed = Math.max(wholeCents(invoice.total_cents) - paid, 0);
    if (owed === 0) continue;
    const daysLate = invoiceOverdueDays(today, invoice.due_date);
    if (daysLate > 30) {
      lateOver30Cents += owed;
      lateOver30Count += 1;
      overdueCents += owed;
      overdueCount += 1;
    } else if (daysLate >= 1) {
      late1To30Cents += owed;
      late1To30Count += 1;
      overdueCents += owed;
      overdueCount += 1;
    } else {
      notYetDueCents += owed;
      notYetDueCount += 1;
    }
  }

  let sentQuoteCount = 0;
  let acceptedQuoteCount = 0;
  let acceptedValueCents = 0;
  let waitingCents = 0;
  let waitingCount = 0;
  for (const quote of quotesResult.data) {
    sentQuoteCount += 1;
    const total = quoteCents(quote);
    const invoiced = (quote.invoices ?? []).length > 0;
    if (quote.status === "accepted" || invoiced) {
      acceptedQuoteCount += 1;
      acceptedValueCents += total;
    } else if (quote.status === "sent") {
      waitingCents += total;
      waitingCount += 1;
    }
  }
  const winRatePercent = quoteWinRatePercent(acceptedQuoteCount, sentQuoteCount);
  const averageAcceptedCents =
    acceptedQuoteCount === 0 ? null : Math.round(acceptedValueCents / acceptedQuoteCount);

  let completedCount = 0;
  let bookingValueCents = 0;
  const byService = new Map<string, ReportTopService>();
  for (const visit of visitsResult.data) {
    completedCount += 1;
    const visitValue = wholeCents(visit.price_cents);
    bookingValueCents += visitValue;
    if (!visit.service_id) continue;
    const name = joinedService(visit.service)?.name?.trim() || "Service";
    const held = byService.get(visit.service_id);
    if (held) {
      held.completedCount += 1;
      held.valueCents += visitValue;
    } else {
      byService.set(visit.service_id, {
        serviceId: visit.service_id,
        name,
        completedCount: 1,
        valueCents: visitValue,
      });
    }
  }
  const topServices = [...byService.values()]
    .sort(
      (left, right) =>
        right.valueCents - left.valueCents ||
        right.completedCount - left.completedCount ||
        left.name.localeCompare(right.name),
    )
    .slice(0, 5);

  const clientTotals = new Map<
    string,
    { kind: ReportClient["kind"]; id: string; amountCents: number; invoiceIds: Set<string> }
  >();
  // Without a business currency there is no figure to show, and adding two
  // currencies together would be a wrong number, so nothing is counted.
  const clientPayments = currency ? clientPaymentsResult.data : [];
  for (const payment of clientPayments) {
    const invoice = one(payment.invoice);
    if (!invoice) continue;
    const kind: ReportClient["kind"] | null = invoice.company_id
      ? "company"
      : invoice.contact_id
        ? "contact"
        : null;
    const id = kind === "company" ? invoice.company_id : invoice.contact_id;
    if (!kind || !id) continue;
    const key = `${kind}:${id}`;
    const held = clientTotals.get(key);
    const amount = wholeCents(payment.amount_cents);
    if (held) {
      held.amountCents += amount;
      if (invoice.id) held.invoiceIds.add(invoice.id);
    } else {
      clientTotals.set(key, {
        kind,
        id,
        amountCents: amount,
        invoiceIds: new Set(invoice.id ? [invoice.id] : []),
      });
    }
  }
  const clientCompanyIds = [...clientTotals.values()]
    .filter((client) => client.kind === "company")
    .map((client) => client.id);
  const clientContactIds = [...clientTotals.values()]
    .filter((client) => client.kind === "contact")
    .map((client) => client.id);
  const [clientCompanies, clientContacts] = await Promise.all([
    clientCompanyIds.length > 0
      ? query<NamedRow[]>(() =>
          supabase
            .from("companies")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .in("id", clientCompanyIds),
        )
      : Promise.resolve({ ok: true as const, data: [] as NamedRow[] }),
    clientContactIds.length > 0
      ? query<NamedRow[]>(() =>
          supabase
            .from("contacts")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .in("id", clientContactIds),
        )
      : Promise.resolve({ ok: true as const, data: [] as NamedRow[] }),
  ]);
  if (!clientCompanies.ok) return clientCompanies;
  if (!clientContacts.ok) return clientContacts;
  const clientNames = new Map<string, string>();
  for (const company of clientCompanies.data) clientNames.set(`company:${company.id}`, company.name);
  for (const contact of clientContacts.data) clientNames.set(`contact:${contact.id}`, contact.name);
  const incomeClients: ReportClient[] = [...clientTotals.entries()]
    .map(([key, client]) => ({
      kind: client.kind,
      id: client.id,
      name: clientNames.get(key) ?? "",
      href: client.kind === "company" ? `/companies/${client.id}` : `/contacts/${client.id}`,
      amountCents: client.amountCents,
      invoiceCount: client.invoiceIds.size,
      sharePercent: 0,
    }))
    .filter((client) => client.name !== "")
    .sort(
      (left, right) =>
        right.amountCents - left.amountCents ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    );
  // Shares are measured against the named clients the card counts, so a payer
  // with no name left cannot make the rows and the share disagree.
  const incomeTotalCents = incomeClients.reduce(
    (sum, client) => sum + client.amountCents,
    0,
  );
  for (const client of incomeClients) {
    client.sharePercent = incomeSharePercent(client.amountCents, incomeTotalCents);
  }
  const topClients = incomeClients.slice(0, REPORT_INCOME_TOP);
  const topClientIncome: ReportIncomeTotals = {
    totalCents: incomeTotalCents,
    clientCount: incomeClients.length,
    othersPaidCents: incomeClients
      .slice(REPORT_INCOME_TOP)
      .reduce((sum, client) => sum + client.amountCents, 0),
    othersClientCount: Math.max(0, incomeClients.length - REPORT_INCOME_TOP),
  };

  let wonCount = 0;
  let wonValueCents = 0;
  let lostCount = 0;
  let lostValueCents = 0;
  for (const deal of closedDealsResult.data) {
    const amount = dealAmount(deal, currency);
    if (deal.contact_lifecycle === "won") {
      wonCount += 1;
      wonValueCents += amount;
    } else if (deal.contact_lifecycle === "lost") {
      lostCount += 1;
      lostValueCents += amount;
    }
  }

  const openAtEnd: Array<{ value_amount: number | string | null; value_currency_code: string | null }> = [];
  for (const deal of currentDealsResult.data) {
    if (deal.closed_at && deal.closed_at < range.endIso) continue;
    if (deal.archived_at && deal.archived_at < range.endIso) continue;
    if (deal.deleted_at && deal.deleted_at < range.endIso) continue;
    openAtEnd.push(deal);
  }
  for (const deal of laterArchivedResult.data) {
    const created = archivedCreatedAt(deal.row);
    if (created && created >= range.endIso) continue;
    openAtEnd.push(deal);
  }
  const openCount = openAtEnd.length;
  const openValueCents = openAtEnd.reduce((sum, deal) => sum + dealAmount(deal, currency), 0);

  return {
    ok: true,
    data: {
      range,
      currency,
      moneyIn: { totalCents: moneyInTotal, months: moneyInMonths },
      stillOwed: {
        totalCents: notYetDueCents + late1To30Cents + lateOver30Cents,
        notYetDueCents,
        overdueCents,
        late1To30Cents,
        lateOver30Cents,
        notYetDueCount,
        overdueCount,
        late1To30Count,
        lateOver30Count,
      },
      quotes: { acceptedValueCents, averageAcceptedCents },
      quoteWin: {
        sentCount: sentQuoteCount,
        acceptedCount: acceptedQuoteCount,
        winRatePercent,
        waitingCents,
        waitingCount,
      },
      collected: { totalCents: moneyInTotal },
      visits: { completedCount, bookingValueCents },
      deals: {
        wonCount,
        wonValueCents,
        lostCount,
        lostValueCents,
        openCount,
        openValueCents,
      },
      topServices,
      topClients,
      topClientIncome,
      bookings: { madeCount: bookingsMadeResult.data.total },
    },
  };
}

type ClientPaidRow = {
  amount_cents: number | string;
  invoice: Joined<{ contact_id: string | null; tenant_id: string }>;
};

type ClientHandPaidRow = {
  contact_id: string | null;
  total_cents: number | string;
  paid_at: string | null;
  payments: Array<{ amount_cents: number | string }> | null;
};

type ClientOwedRow = {
  contact_id: string | null;
  total_cents: number | string;
  payments: Array<{ amount_cents: number | string }> | null;
};

function oneYearBefore(today: string): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return today;
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The Clients tab: one paid read for the last 12 months, one owed read for
 * sent invoices, one invoice count and one name read. Never one per client.
 */
export async function getReportClients(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone?: string },
): Promise<Result<ReportClientsData>> {
  const timeZone = options.timeZone ?? "Asia/Manila";
  const from = oneYearBefore(options.today);
  // paid_at is a timestamp. The window starts at midnight of the first day and
  // ends at midnight after today, both in the business's own zone, so an
  // invoice marked paid today after 00:00 UTC is inside the window.
  const fromIso = zonedTimeToUtc(from, "00:00", timeZone).toISOString();
  const endExclusive = zonedTimeToUtc(nextBusinessDay(options.today), "00:00", timeZone).toISOString();

  const [paidResult, handPaidResult, owedResult, countResult] = await Promise.all([
    query<ClientPaidRow[]>(() =>
      supabase
        .from("customer_invoice_payments")
        .select("amount_cents, invoice:customer_invoices!inner(contact_id, tenant_id)")
        .eq("tenant_id", tenantId)
        .gte("paid_on", from)
        .lte("paid_on", options.today)
        .eq("invoice.tenant_id", tenantId),
    ),
    // An invoice marked paid by hand has no payment row, so the Clients tab reads
    // it here and adds the rest of its total on its own paid day.
    query<ClientHandPaidRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("contact_id, total_cents, paid_at, payments:customer_invoice_payments(amount_cents)")
        .eq("tenant_id", tenantId)
        .eq("state", "paid")
        .gte("paid_at", fromIso)
        .lt("paid_at", endExclusive),
    ),
    query<ClientOwedRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("contact_id, total_cents, payments:customer_invoice_payments(amount_cents)")
        .eq("tenant_id", tenantId)
        .eq("state", "sent"),
    ),
    query<Array<{ contact_id: string | null }>>(() =>
      supabase
        .from("customer_invoices")
        .select("contact_id")
        .eq("tenant_id", tenantId),
    ),
  ]);
  if (!paidResult.ok) return paidResult;
  if (!handPaidResult.ok) return handPaidResult;
  if (!owedResult.ok) return owedResult;
  if (!countResult.ok) return countResult;

  const invoices = countResult.data.map((row) => ({ contactId: row.contact_id }));
  const owed = owedResult.data.map((row) => {
    const paid = (row.payments ?? []).reduce(
      (sum, payment) => sum + wholeCents(payment.amount_cents),
      0,
    );
    return {
      contactId: row.contact_id,
      owedCents: Math.max(wholeCents(row.total_cents) - paid, 0),
    };
  });

  const ids = new Set<string>();
  for (const row of paidResult.data) {
    const invoice = one(row.invoice);
    if (invoice?.contact_id) ids.add(invoice.contact_id);
  }
  for (const row of owed) if (row.contactId) ids.add(row.contactId);
  for (const row of invoices) if (row.contactId) ids.add(row.contactId);

  const names = new Map<string, string>();
  if (ids.size > 0) {
    const namesResult = await query<NamedRow[]>(() =>
      supabase
        .from("contacts")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .in("id", [...ids]),
    );
    if (!namesResult.ok) return namesResult;
    for (const row of namesResult.data) names.set(row.id, row.name);
  }

  return {
    ok: true,
    data: buildReportClients({
      paid: [
        ...paidResult.data.map((row) => ({
          contactId: one(row.invoice)?.contact_id ?? null,
          amountCents: wholeCents(row.amount_cents),
        })),
        ...handPaidResult.data.map((row) => {
          const recorded = (row.payments ?? []).reduce(
            (sum, payment) => sum + wholeCents(payment.amount_cents),
            0,
          );
          return {
            contactId: row.contact_id,
            amountCents: Math.max(
              0,
              invoicePaidCents({ state: "paid", totalCents: wholeCents(row.total_cents), paidCents: recorded }) -
                recorded,
            ),
          };
        }),
      ],
      owed,
      invoices,
      names,
    }),
  };
}
