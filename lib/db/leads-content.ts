import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type LeadTabKey = "all" | "waiting" | "revisit" | "not_contacted";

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
} as const;

export const LEAD_TABS: LeadTabKey[] = ["all", "waiting", "revisit", "not_contacted"];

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

/** Each source reads in the owner's words: where the person actually came in. */
export function sourceBucket(source: string): { key: string; label: string; phrase: string } {
  switch (source) {
    case "booking":
      return { key: "booking", label: "From the booking page", phrase: "from the booking page" };
    case "text":
    case "email":
    case "webchat":
    case "social":
      return { key: "message", label: "From a message", phrase: "from a message" };
    case "form":
      return { key: "form", label: "From a form", phrase: "from a form" };
    case "phone":
      return { key: "phone", label: "From a call", phrase: "from a call" };
    case "import":
      return { key: "import", label: "Imported", phrase: "from an import" };
    default:
      return { key: "hand", label: "Added by hand", phrase: "by hand" };
  }
}

export const SOURCE_ORDER = ["booking", "message", "form", "phone", "import", "hand"];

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

function startOfWeek(now: Date, timeZone: string): Date {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  return new Date(new Date(`${day}T12:00:00Z`).getTime() - 6 * DAY_MS);
}

/**
 * The leads page in two reads whatever the number of rows: the open and later
 * people, then which of them has ever had a message. The band, the tab counts
 * and the groups all come from those rows, so no number can disagree.
 */
export async function getLeadsPage(
  supabase: SupabaseClient,
  tenantId: string,
  tab: LeadTabKey,
  timeZone: string,
  now = new Date(),
): Promise<Result<LeadsPage>> {
  const people = await query<Row[]>(() =>
    supabase
      .from("contacts")
      .select(
        "id, name, source, lifecycle, last_activity_at, created_at, notes, later_until, replied, company:companies(name)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .in("lifecycle", ["lead", "later"])
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(300),
  );
  if (!people.ok) return people;

  const ids = people.data.map((row) => row.id);
  const messages = ids.length
    ? await query<Array<{ contact_id: string }>>(() =>
        supabase
          .from("messages")
          .select("contact_id")
          .eq("tenant_id", tenantId)
          .in("contact_id", ids)
          .limit(1000),
      )
    : { ok: true as const, data: [] as Array<{ contact_id: string }> };
  if (!messages.ok) return messages;
  const contacted = new Set(messages.data.map((row) => row.contact_id));

  const weekStart = startOfWeek(now, timeZone).getTime();
  const buckets = new Map<string, number>();
  let weekTotal = 0;

  const items = people.data.map((row) => {
        const waiting = row.lifecycle === "lead" && row.replied === false && row.last_activity_at !== null;
        const created = new Date(row.created_at).getTime();
        if (created >= weekStart) {
          weekTotal += 1;
          const bucket = sourceBucket(row.source).key;
          buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
        }
        return {
          row,
          item: {
            id: row.id,
            name: row.name,
            href: `/contacts/${row.id}`,
            company: companyName(row.company),
            cameWords: cameWords(row.created_at, timeZone, now),
            note: oneLine(row.notes),
            revisitWords: revisitWords(row.later_until),
            waiting,
          } satisfies LeadItem,
        };
      });

  const waitingRows = items.filter(({ item }) => item.waiting);
  const revisits = items.filter(({ item }) => item.revisitWords !== null);
  const notContacted = items.filter(({ row }) => !contacted.has(row.id));

  const band: LeadsBand = {
    weekTotal,
    buckets: SOURCE_ORDER.filter((key) => (buckets.get(key) ?? 0) > 0).map((key) => ({
      key,
      count: buckets.get(key) ?? 0,
    })),
    waiting: waitingRows.length,
    oldestWaitDays: oldestWait(
      items.map(({ row, item }) => ({ lastActivityAt: row.last_activity_at, waiting: item.waiting })),
      now,
    ),
  };

  const visible =
    tab === "waiting"
      ? waitingRows
      : tab === "revisit"
        ? revisits
        : tab === "not_contacted"
          ? notContacted
          : items;

  const grouped = new Map<string, LeadItem[]>();
  for (const { row, item } of visible) {
    const key = sourceBucket(row.source).key;
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }

  const groups: LeadGroup[] = SOURCE_ORDER.filter((key) => (grouped.get(key)?.length ?? 0) > 0).map(
    (key) => ({
      key,
      label: sourceBucket(
        key === "booking" ? "booking" : key === "message" ? "text" : key === "form" ? "form" : key === "phone" ? "phone" : key === "import" ? "import" : "manual",
      ).label,
      count: grouped.get(key)?.length ?? 0,
      rows: grouped.get(key) ?? [],
    }),
  );

  return {
    ok: true,
    data: {
      band,
      tabs: {
        all: items.length,
        waiting: waitingRows.length,
        revisit: revisits.length,
        not_contacted: notContacted.length,
      },
      groups,
    },
  };
}

/** The band sentence: the week's leads, then each source that brought one. */
export function bandSentence(band: LeadsBand): string {
  const parts = band.buckets.map(
    (bucket) =>
      `${bucket.count} ${sourceBucket(
        bucket.key === "booking" ? "booking" : bucket.key === "message" ? "text" : bucket.key === "form" ? "form" : bucket.key === "phone" ? "phone" : bucket.key === "import" ? "import" : "manual",
      ).phrase}`,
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
