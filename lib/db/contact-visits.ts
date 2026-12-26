import type { SupabaseClient } from "@supabase/supabase-js";
import { formatMoney } from "@/lib/utils/money";
import { DEFAULT_WORK_WORD, workCountWords, workWords } from "@/lib/visit-words";
import { query, type Result } from "./result";

export type VisitStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";

export type Visit = {
  id: string;
  title: string;
  startsAt: string;
  day: string;
  time: string;
  serviceName: string | null;
  priceCents: number | null;
  /** The person who served the visit, or null when nobody was named. */
  staffName: string | null;
  status: VisitStatus;
  cancelled: boolean;
  test: boolean;
  /** When the visit was booked, for the contact history list. */
  bookedAt: string;
};

export type VisitsPage = {
  visits: Visit[];
  count: number;
  totalCents: number;
  next: { day: string; time: string; name: string } | null;
  currency: string | null;
};

export const VISITS_EMPTY = {
  none: "No visit is booked yet. Book one from the calendar, and it will show here.",
  cancelled: "This visit was cancelled.",
} as const;

const STATUS_WORDS: Record<VisitStatus, string> = {
  booked: "Booked",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "No show",
  cancelled: "Cancelled",
};

export function visitStatusWords(status: VisitStatus): string {
  return STATUS_WORDS[status];
}

/** Whole money reads without cents: $180, and $180.50 when there are cents. */
export function moneyWords(cents: number, currency: string | null): string {
  const code = currency?.toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return formatMoney(cents / 100, currency);
  }
}

/** A zero price is a real answer: the service was free. */
export function visitPriceWords(priceCents: number | null, currency: string | null): string | null {
  if (priceCents === null) return null;
  if (priceCents === 0) return "Free";
  return moneyWords(priceCents, currency);
}

export function visitsSentence(count: number, totalCents: number, currency: string | null, workWord: unknown = DEFAULT_WORK_WORD): string {
  const people = workCountWords(count, workWord);
  return `${people}, ${moneyWords(totalCents, currency)} in all.`;
}

export function nextVisitSentence(next: { day: string; time: string; name: string }, workWord: unknown = DEFAULT_WORK_WORD): string {
  return `Next ${workWords(workWord).lowerOne} ${next.day}, ${next.time}, ${next.name}.`;
}

/** The one line under a visit that names the person who handled it. */
export function servedByWords(name: string): string {
  return `Handled by ${name}`;
}

/** The tab list for one person; the work tab needs the calendar module to be on. */
export function contactTabs(
  calendarOn: boolean,
  workWord: unknown = DEFAULT_WORK_WORD,
): Array<{ key: "overview" | "visits"; label: string }> {
  const tabs: Array<{ key: "overview" | "visits"; label: string }> = [{ key: "overview", label: "Overview" }];
  if (calendarOn) tabs.push({ key: "visits", label: workWords(workWord).many });
  return tabs;
}

function dayWords(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(value);
}

function timeWords(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(value);
}

type Row = {
  id: string;
  title: string;
  starts_at: string;
  created_at?: string | null;
  status: VisitStatus;
  is_test: boolean;
  staff_name: string | null;
  price_cents: number | null;
  service: { name: string } | { name: string }[] | null;
};

function serviceOf(row: Row) {
  if (!row.service) return null;
  return Array.isArray(row.service) ? (row.service[0] ?? null) : row.service;
}

/**
 * One person's visits, newest first, with the money the owner cares about:
 * the completed visits and what they came to. A test booking is not a visit,
 * so it is not read here.
 */
export async function getContactVisits(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  timeZone: string,
  currency: string | null,
  now = new Date(),
): Promise<Result<VisitsPage>> {
  const rows = await query<Row[]>(() =>
    supabase
      .from("appointments")
      .select("id, title, starts_at, created_at, status, is_test, staff_name, price_cents, service:services(name)")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .eq("is_test", false)
      .is("deleted_at", null)
      .order("starts_at", { ascending: false })
      .limit(200),
  );
  if (!rows.ok) return rows;

  const visits = rows.data.map((row) => {
    const service = serviceOf(row);
    const start = new Date(row.starts_at);
    return {
      id: row.id,
      title: row.title,
      startsAt: row.starts_at,
      day: dayWords(start, timeZone),
      time: timeWords(start, timeZone),
      serviceName: service?.name ?? null,
      priceCents: row.price_cents ?? null,
      staffName: row.staff_name ?? null,
      status: row.status,
      cancelled: row.status === "cancelled",
      test: row.is_test,
      bookedAt: row.created_at ?? row.starts_at,
    } satisfies Visit;
  });

  const completed = visits.filter((visit) => visit.status === "completed");
  const totalCents = completed.reduce((sum, visit) => sum + (visit.priceCents ?? 0), 0);
  const future = visits
    .filter(
      (visit) =>
        !visit.cancelled &&
        (visit.status === "booked" || visit.status === "confirmed") &&
        new Date(visit.startsAt).getTime() > now.getTime(),
    )
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const soonest = future[0];

  return {
    ok: true,
    data: {
      visits,
      count: completed.length,
      totalCents,
      next: soonest
        ? { day: soonest.day, time: soonest.time, name: soonest.serviceName ?? soonest.title }
        : null,
      currency,
    },
  };
}
