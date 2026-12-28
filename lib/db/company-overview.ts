import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityAction, ActivityTargetType } from "@/lib/activity";
import { activitySentence } from "@/lib/activity";
import { todayIn } from "@/lib/db/quotes";
import { invoiceOverdueDaysFor } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";
import {
  quoteTotalCents,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";
import { taskDueWords } from "./tasks";

export const COMPANY_OVERVIEW_EMPTY = {
  quotes: "No open quotes for this company.",
  invoices: "No unpaid invoices for this company.",
  paid: "No payment is recorded for this company this year.",
  visits: "No upcoming visits for this company.",
  tasks: "No open tasks for this company.",
  activity: "No company activity is logged yet.",
} as const;

export type CompanyMoneyOverview = {
  quoteCount: number;
  quoteValueCents: number;
  unpaidInvoiceCount: number;
  unpaidInvoiceCents: number;
  /** The oldest days-late figure among sent invoices with a balance, or null. */
  oldestLateDays: number | null;
  paidThisYearCents: number;
  currency: string | null;
};

export type CompanyOverviewVisit = {
  id: string;
  title: string;
  startsAt: string;
  day: string;
  time: string;
  serviceName: string;
  href: string;
};

export type CompanyOverviewTask = {
  id: string;
  title: string;
  dueDate: string;
  dueWords: string;
  dueLabel: string;
  href: string;
};

export type CompanyActivityItem = {
  id: string;
  sentence: string;
  at: string;
};

export type CompanyOverview = {
  money: CompanyMoneyOverview;
  /** The newest contact activity for the people at this company, or null. */
  lastActivityAt: string | null;
  visits: CompanyOverviewVisit[];
  tasks: CompanyOverviewTask[];
  activity: CompanyActivityItem[];
};

export type CompanyOverviewFeatures = {
  hasQuotes?: boolean;
  hasTasks?: boolean;
  hasCalendar?: boolean;
};

export type CompanyOverviewOptions = {
  timeZone?: string;
  today?: string;
  now?: Date;
  currency?: string | null;
  bookingDetailsAvailable?: boolean;
  includeActivity?: boolean;
  features?: CompanyOverviewFeatures;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type CompanyRow = { id: string; name: string };
type ContactRow = { id: string; name: string; last_activity_at: string | null };
type QuoteRow = {
  id: string;
  status: QuoteStatus;
  valid_until: string | null;
  answer_source: QuoteAnswerSource | null;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};
type InvoiceRow = {
  id: string;
  state: "draft" | "sent" | "paid" | "void";
  due_date: string;
  total_cents: number | string;
  currency: string;
  paid_at: string | null;
  payments: Array<{ amount_cents: number | string; paid_on: string; refunded_at?: string | null }> | null;
};
type VisitRow = {
  id: string;
  title: string;
  starts_at: string;
  contact_id: string;
  service: Joined<{ name: string }>;
};
type TaskRow = {
  id: string;
  title: string;
  due_date: string;
  created_at: string;
};
type ActivityRow = {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_label: string;
  created_at: string;
};

const FIVE_ROWS = 5;

function visitTime(startsAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(startsAt));
}

function taskDateLabel(dueDate: string): string {
  return formatDate(`${dueDate}T12:00:00Z`, "UTC");
}

function emptyOverview(currency: string | null): CompanyOverview {
  return {
    money: {
      quoteCount: 0,
      quoteValueCents: 0,
      unpaidInvoiceCount: 0,
      unpaidInvoiceCents: 0,
      oldestLateDays: null,
      paidThisYearCents: 0,
      currency,
    },
    lastActivityAt: null,
    visits: [],
    tasks: [],
    activity: [],
  };
}

/**
 * The company overview reads the company's money, upcoming work and recent
 * owner-visible activity. Every read names the business, so another business's
 * company id finds no rows and returns the plain empty overview.
 */
export async function getCompanyOverview(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  options: CompanyOverviewOptions = {},
): Promise<Result<CompanyOverview>> {
  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const year = today.slice(0, 4);
  const currency = options.currency ?? null;
  const features = {
    hasQuotes: options.features?.hasQuotes ?? true,
    hasTasks: options.features?.hasTasks ?? true,
    hasCalendar: options.features?.hasCalendar ?? true,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const includeActivity = options.includeActivity ?? true;

  const companyResult = await query<CompanyRow | null>(() =>
    supabase
      .from("companies")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .maybeSingle<CompanyRow>(),
  );
  if (!companyResult.ok) return companyResult;
  if (!companyResult.data) return { ok: true, data: emptyOverview(currency) };
  const company = companyResult.data;

  const contactsResult = await query<ContactRow[]>(() =>
    supabase
      .from("contacts")
      .select("id, name, last_activity_at")
      .eq("tenant_id", tenantId)
      .eq("company_id", companyId)
      .is("deleted_at", null),
  );
  if (!contactsResult.ok) return contactsResult;
  const contactIds = contactsResult.data.map((contact) => contact.id);
  const payments = await paymentsEmbed(supabase);

  const quotesPromise = features.hasQuotes && contactIds.length
    ? query<QuoteRow[]>(() =>
        supabase
          .from("quotes")
          .select(
            "id, status, valid_until, answer_source, lines:quote_lines(quantity, unit_price_cents)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .in("contact_id", contactIds)
          .in("status", ["draft", "sent"]),
      )
    : Promise.resolve({ ok: true as const, data: [] as QuoteRow[] });

  const companyInvoicesPromise = features.hasQuotes
    ? query<InvoiceRow[]>(() =>
        supabase
          .from("customer_invoices")
          .select(
            `id, state, due_date, total_cents, currency, paid_at, payments:${payments}`,
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .eq("company_id", companyId)
          .returns<InvoiceRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] });

  const contactInvoicesPromise = features.hasQuotes && contactIds.length
    ? query<InvoiceRow[]>(() =>
        supabase
          .from("customer_invoices")
          .select(
            `id, state, due_date, total_cents, currency, paid_at, payments:${payments}`,
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .in("contact_id", contactIds)
          .returns<InvoiceRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] });

  const visitsPromise = features.hasCalendar && contactIds.length
    ? query<VisitRow[]>(() =>
        supabase
          .from("appointments")
          .select("id, title, starts_at, contact_id, service:services(name)")
          .eq("tenant_id", tenantId)
          .in("contact_id", contactIds)
          .eq("is_test", false)
          .is("deleted_at", null)
          .in("status", ["booked", "confirmed"])
          .gte("starts_at", now.toISOString())
          .order("starts_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(FIVE_ROWS)
          .returns<VisitRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: [] as VisitRow[] });

  const companyTasksPromise = features.hasTasks
    ? query<TaskRow[]>(() =>
        supabase
          .from("tasks")
          .select("id, title, due_date, created_at")
          .eq("tenant_id", tenantId)
          .eq("status", "open")
          .eq("company_id", companyId),
      )
    : Promise.resolve({ ok: true as const, data: [] as TaskRow[] });

  const contactTasksPromise = features.hasTasks && contactIds.length
    ? query<TaskRow[]>(() =>
        supabase
          .from("tasks")
          .select("id, title, due_date, created_at")
          .eq("tenant_id", tenantId)
          .eq("status", "open")
          .in("contact_id", contactIds),
      )
    : Promise.resolve({ ok: true as const, data: [] as TaskRow[] });

  const activityPromise = includeActivity
    ? query<ActivityRow[]>(() =>
        supabase
          .from("activity_log")
          .select("id, actor_name, action, target_type, target_label, created_at")
          .eq("tenant_id", tenantId)
          .eq("target_type", "company")
          .eq("target_label", company.name)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(FIVE_ROWS),
      )
    : Promise.resolve({ ok: true as const, data: [] as ActivityRow[] });

  const [
    quotesResult,
    companyInvoicesResult,
    contactInvoicesResult,
    visitsResult,
    companyTasksResult,
    contactTasksResult,
    activityResult,
  ] = await Promise.all([
    quotesPromise,
    companyInvoicesPromise,
    contactInvoicesPromise,
    visitsPromise,
    companyTasksPromise,
    contactTasksPromise,
    activityPromise,
  ]);

  if (!quotesResult.ok) return quotesResult;
  if (!companyInvoicesResult.ok) return companyInvoicesResult;
  if (!contactInvoicesResult.ok) return contactInvoicesResult;
  if (!visitsResult.ok) return visitsResult;
  if (!companyTasksResult.ok) return companyTasksResult;
  if (!contactTasksResult.ok) return contactTasksResult;
  if (!activityResult.ok) return activityResult;

  const openQuotes = quotesResult.data.filter((row) => {
    const view = quoteView(row.status, row.valid_until, today, row.answer_source);
    return !view.expired && (row.status === "draft" || row.status === "sent");
  });
  const quoteValueCents = openQuotes.reduce(
    (sum, row) =>
      sum +
      quoteTotalCents(
        (row.lines ?? []).map((line) => ({
          description: "",
          quantity: Number(line.quantity),
          unitPriceCents: Number(line.unit_price_cents),
        })),
      ),
    0,
  );

  const invoiceRows = new Map<string, InvoiceRow>();
  for (const row of [...companyInvoicesResult.data, ...contactInvoicesResult.data]) {
    invoiceRows.set(row.id, { ...row, payments: receivedOnly(row.payments) });
  }
  let unpaidInvoiceCount = 0;
  let unpaidInvoiceCents = 0;
  let oldestLateDays: number | null = null;
  let paidThisYearCents = 0;
  let invoiceCurrency: string | null = null;
  for (const row of invoiceRows.values()) {
    if (!invoiceCurrency) invoiceCurrency = row.currency || null;
    // Two currencies never become one amount. With no business currency set,
    // nothing is counted and the card says so.
    if (!currency || (row.currency ?? "").toUpperCase() !== currency.toUpperCase()) continue;
    const totalCents = Number(row.total_cents);
    const payments = row.payments ?? [];
    const paidCents = payments.reduce((sum, payment) => sum + Number(payment.amount_cents), 0);
    if (row.state === "sent") {
      const owedCents = Math.max(totalCents - paidCents, 0);
      if (owedCents > 0) {
        unpaidInvoiceCount += 1;
        unpaidInvoiceCents += owedCents;
        const lateDays = invoiceOverdueDaysFor("sent", row.due_date, owedCents, today);
        if (lateDays !== null && (oldestLateDays === null || lateDays > oldestLateDays)) {
          oldestLateDays = lateDays;
        }
      }
    }
    // The same paid rule Reports counts: recorded payments on sent or paid
    // invoices, on the day they arrived, in the business currency.
    if (row.state !== "sent" && row.state !== "paid") continue;
    for (const payment of payments) {
      if (payment.paid_on.startsWith(`${year}-`)) {
        paidThisYearCents += Number(payment.amount_cents);
      }
    }
  }

  const visits = visitsResult.data.map((row) => ({
    id: row.id,
    title: row.title,
    startsAt: row.starts_at,
    day: formatDate(row.starts_at, timeZone),
    time: visitTime(row.starts_at, timeZone),
    serviceName: one(row.service)?.name ?? row.title,
    href: bookingDetailsAvailable
      ? `/booking/details/${row.id}`
      : `/contacts/${row.contact_id}?tab=visits`,
  }));

  const taskRows = new Map<string, TaskRow>();
  for (const row of [...companyTasksResult.data, ...contactTasksResult.data]) {
    taskRows.set(row.id, row);
  }
  const tasks = [...taskRows.values()]
    .toSorted(
      (left, right) =>
        left.due_date.localeCompare(right.due_date) ||
        left.created_at.localeCompare(right.created_at) ||
        left.id.localeCompare(right.id),
    )
    .slice(0, FIVE_ROWS)
    .map((row) => ({
      id: row.id,
      title: row.title,
      dueDate: row.due_date,
      dueWords: taskDueWords(row, today),
      dueLabel: taskDateLabel(row.due_date),
      href: `/tasks/${row.id}`,
    }));

  const activity = activityResult.data.map((row) => ({
    id: row.id,
    sentence: activitySentence({
      action: row.action as ActivityAction,
      actor: row.actor_name,
      targetType: row.target_type as ActivityTargetType,
      targetLabel: row.target_label,
    }),
    at: row.created_at,
  }));

  return {
    ok: true,
    data: {
      money: {
        quoteCount: openQuotes.length,
        quoteValueCents,
        unpaidInvoiceCount,
        unpaidInvoiceCents,
        oldestLateDays,
        paidThisYearCents,
        currency: currency ?? invoiceCurrency,
      },
      lastActivityAt:
        contactsResult.data
          .map((contact) => contact.last_activity_at)
          .filter((value): value is string => !!value)
          .toSorted()
          .at(-1) ?? null,
      visits,
      tasks,
      activity,
    },
  };
}
