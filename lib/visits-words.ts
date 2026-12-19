import { dateInZone } from "@/lib/booking";
import { moneyWords } from "@/lib/db/contact-visits";
import { visitMomentWords } from "@/lib/visit-repeat";
import { DEFAULT_WORK_WORD, WORK_WORD_EMPTY, workCountWords, workWords } from "@/lib/visit-words";

export type VisitsView = "upcoming" | "past";
export type VisitStatusFilter = "completed" | "upcoming" | "cancelled";

export const VISITS_PAGE_SIZE = 25;
export const VISITS_SEARCH_MAX_LENGTH = 120;
export const VISIT_STATUS_FILTERS: readonly VisitStatusFilter[] = [
  "completed",
  "upcoming",
  "cancelled",
];
export const VISIT_RANGE_OPTIONS = [
  { value: "", label: "All dates" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "this-quarter", label: "This quarter" },
  { value: "this-year", label: "This year" },
] as const;

export function parseVisitStatusFilter(
  value: string | string[] | null | undefined,
): VisitStatusFilter | null {
  if (Array.isArray(value) || typeof value !== "string") return null;
  if (value === "coming-up") return "upcoming";
  return (VISIT_STATUS_FILTERS as readonly string[]).includes(value)
    ? (value as VisitStatusFilter)
    : null;
}

export function visitStatusFilterLabel(filter: VisitStatusFilter): string {
  if (filter === "completed") return "Completed visits";
  if (filter === "upcoming") return "Visits coming up";
  return "Cancelled visits";
}

export function visitsEmptyFilterLine({
  statusFilter,
  serviceSelected,
  contactSelected,
  rangeActive,
  workWord = DEFAULT_WORK_WORD,
}: {
  statusFilter?: VisitStatusFilter | null;
  serviceSelected?: boolean;
  contactSelected?: boolean;
  rangeActive?: boolean;
  workWord?: unknown;
}): string | null {
  const word = workWords(workWord);
  if (contactSelected) return `No ${word.lowerMany} for this contact.`;
  const tail = rangeActive ? " in this range." : ".";
  if (statusFilter === "upcoming") return `No ${word.lowerMany} coming up${tail}`;
  if (statusFilter === "completed") return `No ${word.lowerMany} completed${tail}`;
  if (statusFilter === "cancelled") return `No cancelled ${word.lowerMany}${tail}`;
  if (serviceSelected) return `No ${word.lowerMany} for this service${tail}`;
  return null;
}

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
  contactId = null,
  page = 1,
  rangeSlug = null,
  status = null,
  statusFilter = null,
}: {
  view: VisitsView;
  q?: string;
  staffUserId?: string | null;
  serviceId?: string | null;
  contactId?: string | null;
  page?: number;
  rangeSlug?: string | null;
  status?: string | null;
  statusFilter?: VisitStatusFilter | null;
}): string {
  const search = new URLSearchParams();
  if (view === "past") search.set("view", "past");
  if (q) search.set("q", q);
  if (staffUserId) search.set("staff", staffUserId);
  if (serviceId) search.set("service", serviceId);
  if (contactId) search.set("contact", contactId);
  if (rangeSlug) search.set("range", rangeSlug);
  const chosenStatus = statusFilter ?? status;
  if (chosenStatus) search.set("status", chosenStatus);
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
    allStatuses: "All statuses",
    allDates: "All dates",
    statusLabel: "Status",
    dateRangeLabel: "Date range",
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
  allStatuses: "All statuses",
  allDates: "All dates",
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
