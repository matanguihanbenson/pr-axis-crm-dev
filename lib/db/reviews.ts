import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { query, type Result } from "./result";

export type ReviewTab = "all" | "answered" | "waiting";

export const REVIEW_TABS: ReadonlyArray<{ value: ReviewTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "answered", label: "Left a review" },
  { value: "waiting", label: "No review yet" },
];

/**
 * The app stores two review facts per person: the day the request went out and
 * whether a review came back. There is no rating, review text or reply column,
 * so this page never shows one and never guesses one.
 */
export type ReviewRequest = {
  id: string;
  name: string;
  href: string;
  company: string | null;
  askedAt: string;
  askedWords: string;
  answered: boolean;
};

export type ReviewCounts = {
  asked: number;
  answered: number;
  waiting: number;
  askedThisMonth: number;
};

export type ReviewsContent = {
  tab: ReviewTab;
  rows: ReviewRequest[];
  counts: ReviewCounts;
  summary: string;
  followUp: ReviewRequest[];
};

export const REVIEW_EMPTY = {
  // The help article quotes this sentence, so it stays as the reader sees it.
  page: "No review requests yet.",
  answered: "No one has left a review yet.",
  waiting: "Everyone you asked has left a review.",
  followUp: "No one is waiting for an answer to a review request.",
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_ROWS = 50;

/** "Today", "Yesterday", "12 days ago", from the day the request went out. */
export function relativeWords(iso: string, now: Date): string {
  const utcDay = (value: Date) =>
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  const days = Math.round((utcDay(now) - utcDay(new Date(iso))) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export function reviewSummary(counts: Pick<ReviewCounts, "answered" | "askedThisMonth" | "waiting">): string {
  const reviews = `${counts.answered} review${counts.answered === 1 ? "" : "s"}`;
  return `${reviews}, ${counts.askedThisMonth} asked this month, ${counts.waiting} waiting for an answer.`;
}

export function tabLabel(tab: ReviewTab, count: number): string {
  const label = REVIEW_TABS.find((entry) => entry.value === tab)?.label ?? "All";
  return `${label} (${count})`;
}

export function tabEmpty(tab: ReviewTab): string {
  if (tab === "answered") return REVIEW_EMPTY.answered;
  if (tab === "waiting") return REVIEW_EMPTY.waiting;
  return REVIEW_EMPTY.page;
}

type Row = {
  id: string;
  name: string;
  review_left: boolean;
  review_link_sent_at: string;
  company: { id: string; name: string } | { id: string; name: string }[] | null;
};

function toRow(row: Row, now: Date): ReviewRequest {
  const company = Array.isArray(row.company) ? (row.company[0] ?? null) : row.company;
  return {
    id: row.id,
    name: row.name,
    href: `/contacts/${row.id}`,
    company: company?.name ?? null,
    askedAt: row.review_link_sent_at,
    askedWords: relativeWords(row.review_link_sent_at, now),
    answered: row.review_left,
  };
}

function monthBounds(now: Date, timeZone: string): { start: Date; end: Date } {
  const month = dateInZone(now, timeZone).slice(0, 7);
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const next = index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, "0")}`;
  return {
    start: zonedTimeToUtc(`${month}-01`, "00:00", timeZone),
    end: zonedTimeToUtc(`${next}-01`, "00:00", timeZone),
  };
}

/**
 * Five reads for the whole page: the rows of the chosen tab, three counts taken
 * by the database, and the follow-up list oldest first. Every read names the
 * business, so another business's rows never appear.
 */
export async function getReviewsContent(
  supabase: SupabaseClient,
  tenantId: string,
  tab: ReviewTab,
  timeZone: string,
  now = new Date(),
): Promise<Result<ReviewsContent>> {
  const asked = () =>
    supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .not("review_link_sent_at", "is", null);

  const { start, end } = monthBounds(now, timeZone);

  const [rows, askedCount, answeredCount, monthCount, followUp] = await Promise.all([
    query<Row[]>(() => {
      let request = supabase
        .from("contacts")
        .select("id, name, review_left, review_link_sent_at, company:companies(id, name)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("review_link_sent_at", "is", null)
        .order("review_link_sent_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_ROWS);
      if (tab === "answered") request = request.eq("review_left", true);
      if (tab === "waiting") request = request.eq("review_left", false);
      return request;
    }),
    query<number>(async () => {
      const { count, error } = await asked();
      return { data: error ? null : (count ?? 0), error };
    }),
    query<number>(async () => {
      const { count, error } = await asked().eq("review_left", true);
      return { data: error ? null : (count ?? 0), error };
    }),
    query<number>(async () => {
      const { count, error } = await asked()
        .gte("review_link_sent_at", start.toISOString())
        .lt("review_link_sent_at", end.toISOString());
      return { data: error ? null : (count ?? 0), error };
    }),
    query<Row[]>(() =>
      supabase
        .from("contacts")
        .select("id, name, review_left, review_link_sent_at, company:companies(id, name)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("review_link_sent_at", "is", null)
        .eq("review_left", false)
        .order("review_link_sent_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE_ROWS),
    ),
  ]);

  if (!rows.ok) return rows;
  if (!askedCount.ok) return askedCount;
  if (!answeredCount.ok) return answeredCount;
  if (!monthCount.ok) return monthCount;
  if (!followUp.ok) return followUp;

  const counts: ReviewCounts = {
    asked: askedCount.data,
    answered: answeredCount.data,
    waiting: askedCount.data - answeredCount.data,
    askedThisMonth: monthCount.data,
  };

  return {
    ok: true,
    data: {
      tab,
      rows: rows.data.map((row) => toRow(row, now)),
      counts,
      summary: reviewSummary(counts),
      followUp: followUp.data.map((row) => toRow(row, now)),
    },
  };
}
