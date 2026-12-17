import { dateInZone } from "@/lib/booking";
import { moneyWords } from "@/lib/db/contact-visits";
import { visitMomentWords } from "@/lib/visit-repeat";
import { DEFAULT_WORK_WORD, WORK_WORD_EMPTY, workCountWords, workWords } from "@/lib/visit-words";

export type VisitsView = "upcoming" | "past";

export const VISITS_PAGE_SIZE = 25;
export const VISITS_SEARCH_MAX_LENGTH = 120;

export function visitsSearchText(raw: string | undefined): string {
  return (raw ?? "").trim().slice(0, VISITS_SEARCH_MAX_LENGTH);
}

export function knownVisitFilterId(
  raw: string | undefined,
  allowedIds: readonly string[],
): string | null {
  if (!raw || !allowedIds.includes(raw)) return null;
  return raw;
}

export function visitsPageHref({
  view,
  q = "",
  staffUserId = null,
  serviceId = null,
  page = 1,
  rangeSlug = null,
  status = null,
}: {
  view: VisitsView;
  q?: string;
  staffUserId?: string | null;
  serviceId?: string | null;
  page?: number;
  rangeSlug?: string | null;
  status?: string | null;
}): string {
  const search = new URLSearchParams();
  if (view === "past") search.set("view", "past");
  if (q) search.set("q", q);
  if (staffUserId) search.set("staff", staffUserId);
  if (serviceId) search.set("service", serviceId);
  if (rangeSlug && status === "completed") {
    search.set("range", rangeSlug);
    search.set("status", "completed");
  }
  if (page > 1) search.set("page", String(page));
  const text = search.toString();
  return text ? `/visits?${text}` : "/visits";
}

export function visitsCopy(workWord: unknown = DEFAULT_WORK_WORD) {
  const word = workWords(workWord);
  return {
    title: word.many,
    description: `Every ${word.lowerOne} today and later, and every ${word.lowerOne} before today.`,
    emptyBusiness: WORK_WORD_EMPTY.none(workWord),
    emptyFilter: `No ${word.lowerMany} match that. Clear the filters to see all of them.`,
    emptyUpcoming: `No ${word.lowerMany} in Upcoming. ${word.many} for today and later will show here.`,
    emptyPast: `No ${word.lowerMany} in Past. ${word.many} before today will show here.`,
    clearFilters: "Clear filters",
    openCalendar: "Open calendar",
    everyone: "Everyone",
    allServices: "All services",
    noPrice: "No price",
    nobody: "Nobody yet",
    searchLabel: `Search ${word.lowerMany}`,
    searchPlaceholder: "Name or service",
    summary: (count: number) => workCountWords(count, workWord),
  };
}

/** Kept for callers of the original default-word copy. */
export const VISITS_COPY = {
  emptyBusiness: WORK_WORD_EMPTY.none(DEFAULT_WORK_WORD),
  emptyFilter: visitsCopy(DEFAULT_WORK_WORD).emptyFilter,
  emptyUpcoming: visitsCopy(DEFAULT_WORK_WORD).emptyUpcoming,
  emptyPast: visitsCopy(DEFAULT_WORK_WORD).emptyPast,
  clearFilters: "Clear filters",
  openCalendar: "Open calendar",
  everyone: "Everyone",
  allServices: "All services",
  noPrice: "No price",
  nobody: "Nobody yet",
  searchLabel: "Search visits",
  searchPlaceholder: "Name or service",
} as const;

export function visitsSummaryWords({
  view,
  count,
  totalCents,
  currency,
  marker,
  timeZone,
  workWord = DEFAULT_WORK_WORD,
}: {
  view: VisitsView;
  count: number;
  totalCents: number;
  currency: string | null;
  marker: string | null;
  timeZone: string;
  workWord?: unknown;
}): string {
  const people = workCountWords(count, workWord);
  const money = moneyWords(totalCents, currency);
  if (!marker) return `${people}, ${money} in all.`;
  const when = visitMomentWords(marker, timeZone).replace(", ", " at ");
  return `${people}, ${money} in all, ${view === "upcoming" ? "next on" : "last on"} ${when}.`;
}

export function cancelledVisitsWords(count: number): string {
  return `${count} ${count === 1 ? "was" : "were"} cancelled.`;
}

/** The Monday-first week key the calendar's week view takes for a day. */
export function calendarWeekStart(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const value = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1));
  const lead = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - lead);
  return value.toISOString().slice(0, 10);
}

/** Opens one entry on the calendar for its day, in the existing work form. */
export function visitCalendarHref(startsAt: string, visitId: string, timeZone: string): string {
  const day = dateInZone(new Date(startsAt), timeZone);
  const week = calendarWeekStart(day);
  const search = new URLSearchParams({ week, day, edit: visitId });
  return `/calendar?${search.toString()}`;
}
