import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { query, type Result } from "./result";

export type LeadTabKey = "all" | "waiting" | "revisit" | "not_contacted" | "found";

export type LeadItem = {
  id: string;
  name: string;
  href: string;
  company: string | null;
  cameWords: string;
  note: string | null;
  revisitWords: string | null;
  waiting: boolean;
};

export type LeadGroup = {
  key: string;
  label: string;
  count: number;
  rows: LeadItem[];
};

export type LeadsBand = {
  weekTotal: number;
  buckets: Array<{ key: string; count: number }>;
  waiting: number;
  oldestWaitDays: number | null;
};

export type LeadsPage = {
  band: LeadsBand;
  tabs: Record<LeadTabKey, number>;
  groups: LeadGroup[];
};

export const LEADS_EMPTY = {
  band: "No lead has arrived this week.",
  page: "No lead has arrived yet. A form, a call or a booking page inquiry appears here.",
  all: "No lead has arrived yet.",
  waiting: "No lead is waiting for a first reply.",
  revisit: "No lead has a revisit date.",
  notContacted: "Every lead has been contacted.",
  search: "No lead matches that search.",
  found: "Search the free public map for a kind of business in a place.",
} as const;

export const LEAD_TABS: LeadTabKey[] = ["all", "waiting", "revisit", "not_contacted", "found"];

const DAY_MS = 24 * 60 * 60 * 1000;

type Row = {
  id: string;
  name: string;
  source: string;
  lifecycle: string;
  last_activity_at: string | null;
  created_at: string;
  notes: string | null;
  later_until: string | null;
  replied: boolean;
  company: { name: string } | { name: string }[] | null;
};

const SOURCES = [
  { key: "booking", values: ["booking"], label: "From the booking page", phrase: "from the booking page" },
  { key: "message", values: ["text", "email", "webchat", "social"], label: "From a message", phrase: "from a message" },
  { key: "form", values: ["form"], label: "From a form", phrase: "from a form" },
  { key: "phone", values: ["phone", "missed_call"], label: "From a call", phrase: "from a call" },
  { key: "import", values: ["import"], label: "Imported", phrase: "from an import" },
  { key: "found", values: ["found"], label: "Found", phrase: "found on the map" },
];
const HAND = { key: "hand", label: "Added by hand", phrase: "by hand" };
export const SOURCE_ORDER = [...SOURCES.map(({ key }) => key), HAND.key];

export function sourceBucket(source: string) {
  const { key, label, phrase } = SOURCES.find((bucket) => bucket.key === source || bucket.values.includes(source)) ?? HAND;
  return { key, label, phrase };
}

export function oneLine(value: string | null, limit = 90): string | null {
  if (!value) return null;
  const flat = value.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/** "Today, 2:14 PM", "Yesterday, 3:00 PM", then "2 days ago". */
export function cameWords(createdAt: string, timeZone: string, now = new Date()): string {
  const dayOf = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(value);
  const today = dayOf(now);
  const date = new Date(createdAt);
  const day = dayOf(date);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  if (day === today) return `Today, ${time}`;
  const yesterday = dayOf(new Date(now.getTime() - DAY_MS));
  if (day === yesterday) return `Yesterday, ${time}`;
  const days = Math.round(
    (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${day}T12:00:00Z`).getTime()) / DAY_MS,
  );
  return days === 1 ? "1 day ago" : `${Math.max(0, days)} days ago`;
}

export function revisitWords(laterUntil: string | null): string | null {
  if (!laterUntil) return null;
  return `Revisit ${new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${laterUntil}T12:00:00Z`))}`;
}

/** Days a lead has waited for a first reply, from the last thing it did. */
export function waitDays(lastActivityAt: string | null, now = new Date()): number | null {
  if (!lastActivityAt) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(lastActivityAt).getTime()) / DAY_MS));
}

export function oldestWait(rows: Array<{ lastActivityAt: string | null; waiting: boolean }>, now = new Date()): number | null {
  let oldest: number | null = null;
  for (const row of rows) {
    if (!row.waiting) continue;
    const days = waitDays(row.lastActivityAt, now);
    if (days === null) continue;
    if (oldest === null || days > oldest) oldest = days;
  }
  return oldest;
}

function companyName(value: Row["company"]): string | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0]?.name ?? null) : value.name;
}

export const LEAD_PAGE_SIZE = 50;

type LeadCounts = Record<string, { count: number }[]> & {
  oldest: { last_activity_at: string }[];
};

export async function getLeadsPage(
  supabase: SupabaseClient,
  tenantId: string,
  tab: LeadTabKey,
  timeZone: string,
  now = new Date(),
  page = 1,
): Promise<Result<LeadsPage>> {
  const start = zonedTimeToUtc(addDays(dateInZone(now, timeZone), -6), "00:00", timeZone).toISOString();
  const aliases = [...new Set([...LEAD_TABS, ...SOURCE_ORDER])];
  // The database counts the entire directory independently of the current 50 rows.
  const summary = query<LeadCounts>(() => {
    const columns = aliases.map((key) => `${key}:contacts(count${key === "not_contacted" ? ",messages()" : ""})`);
    let read = supabase.from("tenants")
      .select([...columns, "oldest:contacts(last_activity_at)"].join(","))
      .eq("id", tenantId);
    for (const key of [...aliases, "oldest"]) {
      read = read
        .eq(`${key}.tenant_id`, tenantId)
        .is(`${key}.deleted_at`, null)
        .is(`${key}.archived_at`, null);
      if (key === "waiting" || key === "oldest") {
        read = read.eq(`${key}.lifecycle`, "lead").eq(`${key}.replied`, false).not(`${key}.last_activity_at`, "is", null);
      } else if (key === "found") {
        read = read.in(`${key}.lifecycle`, ["lead", "later"]).eq(`${key}.source`, "found");
      } else {
        read = read.in(`${key}.lifecycle`, ["lead", "later"]);
      }
    }
    for (const { key, values } of SOURCES) {
      if (key === "found") continue;
      read = read.gte(`${key}.created_at`, start).in(`${key}.source`, values);
    }
    return read
      .gte("hand.created_at", start)
      .not("hand.source", "in", `(${SOURCES.flatMap((bucket) => bucket.values).join(",")})`)
      .not("revisit.later_until", "is", null)
      .is("not_contacted.messages", null)
      .order("last_activity_at", { referencedTable: "oldest" })
      .limit(1, { referencedTable: "oldest" })
      .single<LeadCounts>();
  });
  const people = query<Row[]>(() => {
    let request = supabase.from("contacts")
      .select("id, name, source, lifecycle, last_activity_at, created_at, notes, later_until, replied, company:companies(name), messages()")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("archived_at", null);
    request = tab === "waiting"
      ? request.eq("lifecycle", "lead").eq("replied", false).not("last_activity_at", "is", null)
      : request.in("lifecycle", ["lead", "later"]);
    if (tab === "revisit") request = request.not("later_until", "is", null);
    if (tab === "not_contacted") request = request.is("messages", null);
    if (tab === "found") request = request.eq("source", "found");
    return request.order("created_at", { ascending: false }).order("id", { ascending: false })
      .range((page - 1) * LEAD_PAGE_SIZE, page * LEAD_PAGE_SIZE - 1);
  });

  const [counts, rows] = await Promise.all([summary, people]);
  if (!counts.ok) return counts;
  if (!rows.ok) return rows;
  const total = (key: string) => counts.data[key]?.[0]?.count ?? 0;
  const buckets = SOURCE_ORDER.map((key) => ({ key, count: total(key) })).filter((entry) => entry.count > 0);
  const grouped = new Map<string, LeadItem[]>();
  for (const row of rows.data) {
    const key = sourceBucket(row.source).key;
    const list = grouped.get(key) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      href: `/contacts/${row.id}`,
      company: companyName(row.company),
      cameWords: cameWords(row.created_at, timeZone, now),
      note: oneLine(row.notes),
      revisitWords: revisitWords(row.later_until),
      waiting: row.lifecycle === "lead" && !row.replied && row.last_activity_at !== null,
    });
    grouped.set(key, list);
  }
  const groups = SOURCE_ORDER.flatMap((key) => {
    const items = grouped.get(key);
    return items ? [{ key, label: sourceBucket(key).label, count: items.length, rows: items }] : [];
  });
  return {
    ok: true,
    data: {
      band: {
        weekTotal: buckets.reduce((sum, bucket) => sum + bucket.count, 0),
        buckets,
        waiting: total("waiting"),
        oldestWaitDays: waitDays(counts.data.oldest[0]?.last_activity_at ?? null, now),
      },
      tabs: {
        all: total("all"),
        waiting: total("waiting"),
        revisit: total("revisit"),
        not_contacted: total("not_contacted"),
        found: total("found"),
      },
      groups,
    },
  };
}

/** The band sentence: the week's leads, then each source that brought one. */
export function bandSentence(band: LeadsBand): string {
  const parts = band.buckets.map(
    (bucket) =>
      `${bucket.count} ${sourceBucket(bucket.key).phrase}`,
  );
  const head = `${band.weekTotal} new ${band.weekTotal === 1 ? "lead" : "leads"}`;
  return parts.length ? `This week: ${head}, ${parts.join(", ")}.` : `This week: ${head}.`;
}

export function waitSentence(band: LeadsBand): string {
  if (band.waiting === 0) return LEADS_EMPTY.waiting;
  const days = band.oldestWaitDays;
  const oldest =
    days === null ? "" : days === 0 ? ", the oldest since today" : days === 1 ? ", the oldest for 1 day" : `, the oldest for ${days} days`;
  return `${band.waiting} ${band.waiting === 1 ? "is" : "are"} waiting for a first reply${oldest}.`;
}
