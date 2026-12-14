import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/**
 * The numbers behind `/reports`. Every block reads real rows for one business
 * and one range, so the page can print a sentence a person can check against
 * the rows behind it:
 *
 *   - money won is the sum of the deal rows the win left in `opportunity_archive`,
 *     dated by the day the deal was archived;
 *   - money open is the sum of deals that have no close date;
 *   - people are the contacts created inside the range, split by source;
 *   - appointments are split into made, kept, cancelled and no-show;
 *   - a service is a meeting type, counted by the appointments that start in
 *     the range, and its money is the won money of the people served by it.
 */

const DAY = 86_400_000;

export type ReportKey = "this_month" | "last_month" | "this_year";

export type ReportRange = {
  key: ReportKey;
  /** The button words, as in "This month". */
  title: string;
  /** The words in a sentence, as in "this month". */
  label: string;
  /** The first day, inclusive. */
  from: string;
  /** The last day, inclusive. */
  to: string;
  previous: { label: string; from: string; to: string };
};

export type ReportData = {
  range: ReportRange;
  currency: string | null;
  won: { count: number; amount: number; previousCount: number; previousAmount: number };
  open: { count: number; amount: number };
  people: { total: number; rows: Array<{ key: string; label: string; count: number }> };
  appointments: { made: number; kept: number; cancelled: number; noShow: number };
  busiest: Array<{ label: string; count: number }>;
  bestSource: { key: string; label: string; count: number } | null;
  services: Array<{ label: string; booked: number; amount: number }>;
};

const SOURCE_FALLBACK: Record<string, string> = {
  form: "Website form",
  booking: "Booking page",
  social: "Social message",
  phone: "Phone call",
  text: "Text message",
  email: "Email",
  manual: "Added by hand",
  import: "Imported",
};

const NO_METHOD = "No meeting type given";

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function endOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

/** Midnight at the start of a day, as Postgres reads a timestamp. */
export function dayStart(date: string): string {
  return `${date}T00:00:00.000Z`;
}

/** Midnight at the start of the day after, so the last day is inside the range. */
export function dayAfterStart(date: string): string {
  return new Date(new Date(dayStart(date)).getTime() + DAY).toISOString();
}

export function reportRange(key: ReportKey, today: string): ReportRange {
  const on = new Date(dayStart(today));
  const month = startOfMonth(on);

  if (key === "this_month") {
    const previous = addMonths(month, -1);
    return {
      key,
      title: "This month",
      label: "this month",
      from: iso(month),
      to: iso(endOfMonth(month)),
      previous: {
        label: "last month",
        from: iso(previous),
        to: iso(endOfMonth(previous)),
      },
    };
  }

  if (key === "last_month") {
    const previous = addMonths(month, -1);
    const before = addMonths(month, -2);
    return {
      key,
      title: "Last month",
      label: "last month",
      from: iso(previous),
      to: iso(endOfMonth(previous)),
      previous: { label: "the month before", from: iso(before), to: iso(endOfMonth(before)) },
    };
  }

  const year = on.getUTCFullYear();
  return {
    key,
    title: "This year",
    label: "this year",
    from: `${year}-01-01`,
    to: `${year}-12-31`,
    previous: {
      label: "last year",
      from: `${year - 1}-01-01`,
      to: `${year - 1}-12-31`,
    },
  };
}

/** Whole money where it is whole, so a sentence reads "$12,400". */
export function moneyShort(amount: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export function rangeDates(range: ReportRange): string {
  const format = (date: string) =>
    new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(dayStart(date)));
  return `${format(range.from)} to ${format(range.to)}`;
}

type WonRow = {
  id: string;
  contact_id: string;
  value_amount: number | null;
  value_currency_code: string | null;
  archived_at: string;
  contact_lifecycle: string | null;
};

type OpenRow = { id: string; value_amount: number | null; value_currency_code: string | null };

type PersonRow = { id: string; source: string };

type AppointmentRow = {
  id: string;
  contact_id: string | null;
  starts_at: string | null;
  created_at: string;
  status: string;
  meeting_method: { id?: string; label?: string } | null;
  contact: { id: string; source: string } | null;
};

export async function getReports(
  supabase: SupabaseClient,
  tenantId: string,
  options: { key: ReportKey; today: string; currency: string | null },
): Promise<Result<ReportData>> {
  const range = reportRange(options.key, options.today);
  const currency = options.currency;
  const start = dayStart(range.from);
  const end = dayAfterStart(range.to);
  const previousStart = dayStart(range.previous.from);

  // A won deal leaves `opportunities` and lands here, with the person's life
  // cycle at that moment. Winning the lead is what deletes the deal, so this
  // table is the record of money won and the day it was won.
  // One read covers the range and the range before it, because the change
  // sentence needs both and they sit next to each other.
  const won = await query<WonRow[]>(() =>
    supabase
      .from("opportunity_archive")
      .select("id, contact_id, value_amount, value_currency_code, archived_at, contact_lifecycle")
      .eq("tenant_id", tenantId)
      .eq("contact_lifecycle", "won")
      .gte("archived_at", previousStart)
      .lt("archived_at", end),
  );
  if (!won.ok) return won;

  const open = await query<OpenRow[]>(() =>
    supabase
      .from("opportunities")
      .select("id, value_amount, value_currency_code")
      .eq("tenant_id", tenantId)
      .is("closed_at", null),
  );
  if (!open.ok) return open;

  const people = await query<PersonRow[]>(() =>
    supabase
      .from("contacts")
      .select("id, source")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .gte("created_at", start)
      .lt("created_at", end),
  );
  if (!people.ok) return people;

  const appointments = await query<AppointmentRow[]>(() =>
    supabase
      .from("appointments")
      .select("id, contact_id, starts_at, created_at, status, meeting_method, contact:contacts(id, source)")
      .eq("tenant_id", tenantId)
      .eq("is_test", false)
      .is("deleted_at", null)
      .or(
        `and(starts_at.gte.${start},starts_at.lt.${end}),and(created_at.gte.${start},created_at.lt.${end})`,
      )
      .returns<AppointmentRow[]>(),
  );
  if (!appointments.ok) return appointments;

  const sources = await query<Array<{ key: string; label: string }>>(() =>
    supabase.from("lead_sources").select("key, label").eq("tenant_id", tenantId),
  );
  if (!sources.ok) return sources;

  const sourceLabels = new Map(sources.data.map((row) => [row.key, row.label]));
  const labelOf = (key: string) => sourceLabels.get(key) ?? SOURCE_FALLBACK[key] ?? key;

  const amountOf = (row: { value_amount: number | null; value_currency_code: string | null }) => {
    if (row.value_amount == null) return 0;
    if (currency == null) return row.value_amount;
    const code = (row.value_currency_code ?? "").toUpperCase();
    return code === currency.toUpperCase() ? row.value_amount : 0;
  };

  const currentWon = won.data.filter((row) => row.archived_at >= start);
  const previousWon = won.data.filter((row) => row.archived_at < start);

  // People, split by the source they came in from.
  const bySource = new Map<string, number>();
  for (const person of people.data) {
    bySource.set(person.source, (bySource.get(person.source) ?? 0) + 1);
  }
  const peopleRows = [...bySource.entries()]
    .map(([key, count]) => ({ key, label: labelOf(key), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Appointments: made counts the bookings taken in the range, the other three
  // count the outcomes of the appointments that start in it. A cancelled
  // appointment is never kept.
  const made = appointments.data.filter(
    (row) => row.created_at >= start && row.created_at < end,
  ).length;
  const starting = appointments.data.filter(
    (row) => row.starts_at != null && row.starts_at >= start && row.starts_at < end,
  );
  const kept = starting.filter((row) => row.status === "completed" || row.status === "confirmed").length;
  const cancelled = starting.filter((row) => row.status === "cancelled").length;
  const noShow = starting.filter((row) => row.status === "no_show").length;

  const methodLabel = (row: AppointmentRow) => row.meeting_method?.label ?? NO_METHOD;

  const booked = new Map<string, number>();
  for (const row of starting) {
    const label = methodLabel(row);
    booked.set(label, (booked.get(label) ?? 0) + 1);
  }

  // The service of a person is the meeting type of their latest kept
  // appointment in the range. Their won money lands on that service once.
  const served = new Map<string, { label: string; source: string; at: string }>();
  for (const row of starting) {
    if (row.status !== "completed" || !row.contact) continue;
    const at = row.starts_at ?? "";
    const held = served.get(row.contact.id);
    if (!held || at > held.at) {
      served.set(row.contact.id, { label: methodLabel(row), source: row.contact.source, at });
    }
  }

  const serviceMoney = new Map<string, number>();
  for (const row of currentWon) {
    const held = served.get(row.contact_id);
    if (!held) continue;
    serviceMoney.set(held.label, (serviceMoney.get(held.label) ?? 0) + amountOf(row));
  }

  const services = [...booked.entries()]
    .map(([label, count]) => ({ label, booked: count, amount: serviceMoney.get(label) ?? 0 }))
    .sort((a, b) => b.booked - a.booked || a.label.localeCompare(b.label));

  const servedBySource = new Map<string, number>();
  for (const held of served.values()) {
    servedBySource.set(held.source, (servedBySource.get(held.source) ?? 0) + 1);
  }
  const bestSourceRow = [...servedBySource.entries()]
    .map(([key, count]) => ({ key, label: labelOf(key), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))[0];
  const bestSource = bestSourceRow ?? null;

  return {
    ok: true,
    data: {
      range,
      currency,
      won: {
        count: currentWon.length,
        amount: currentWon.reduce((total, row) => total + amountOf(row), 0),
        previousCount: previousWon.length,
        previousAmount: previousWon.reduce((total, row) => total + amountOf(row), 0),
      },
      open: {
        count: open.data.length,
        amount: open.data.reduce((total, row) => total + amountOf(row), 0),
      },
      people: { total: people.data.length, rows: peopleRows },
      appointments: { made, kept, cancelled, noShow },
      busiest: services.slice(0, 3).map((row) => ({ label: row.label, count: row.booked })),
      bestSource,
      services,
    },
  };
}

export function wonSentence(data: ReportData): string {
  const { won, range } = data;
  if (won.count === 0) return `No deal was won ${range.label}.`;
  const deals = won.count === 1 ? "1 deal" : `${won.count} deals`;
  let sentence = `You won ${deals} for ${moneyShort(won.amount, data.currency)} ${range.label}`;
  if (won.previousCount > 0) {
    const before = moneyShort(won.previousAmount, data.currency);
    if (won.amount > won.previousAmount) sentence += `, up from ${before} ${range.previous.label}`;
    else if (won.amount < won.previousAmount)
      sentence += `, down from ${before} ${range.previous.label}`;
    else sentence += `, the same as ${range.previous.label}`;
  }
  return `${sentence}.`;
}

export function openSentence(data: ReportData): string {
  const { open } = data;
  if (open.count === 0) return "No deal is open.";
  const deals = open.count === 1 ? "1 deal is" : `${open.count} deals are`;
  if (open.amount === 0) return `${deals} open, with no value set.`;
  return `${deals} open, worth ${moneyShort(open.amount, data.currency)}.`;
}

export function peopleSentence(data: ReportData): string {
  const { people, range } = data;
  if (people.total === 0) return `No person came in ${range.label}.`;
  const one = people.total === 1 ? "1 person came in" : `${people.total} people came in`;
  const parts = people.rows.map((row) => `${row.count} from ${row.label}`);
  return `${one} ${range.label}: ${parts.join(", ")}.`;
}

export function appointmentsSentence(data: ReportData): string {
  const { appointments, range } = data;
  if (appointments.made === 0 && appointments.kept + appointments.cancelled + appointments.noShow === 0) {
    return `No appointment was made ${range.label}.`;
  }
  const made = appointments.made === 1 ? "1 appointment" : `${appointments.made} appointments`;
  return `You made ${made} ${range.label}: ${appointments.kept} kept, ${appointments.cancelled} cancelled and ${appointments.noShow} did not show.`;
}

export function busiestSentence(data: ReportData): string {
  if (data.busiest.length === 0) return `No meeting type was booked ${data.range.label}.`;
  const parts = data.busiest.map((row) => `${row.label} (${row.count})`);
  return `Your busiest meeting types ${data.range.label}: ${parts.join(", ")}.`;
}

export function bestSourceSentence(data: ReportData): string {
  if (!data.bestSource) return `No one was served ${data.range.label}.`;
  const count = data.bestSource.count === 1 ? "1 person" : `${data.bestSource.count} people`;
  return `The most people you served came from ${data.bestSource.label}: ${count} ${data.range.label}.`;
}

export function servicesEmpty(data: ReportData): string {
  return `No service was booked ${data.range.label}.`;
}
