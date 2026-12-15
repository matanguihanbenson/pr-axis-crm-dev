import { dateInZone } from "@/lib/booking";
import { VISITS_EMPTY, moneyWords } from "@/lib/db/contact-visits";
import { visitMomentWords } from "@/lib/visit-repeat";

export type VisitsView = "upcoming" | "past";

export const VISITS_PAGE_SIZE = 25;

export const VISITS_COPY = {
  emptyBusiness: VISITS_EMPTY.none,
  emptyFilter: "No visits match that. Clear the filters to see all of them.",
  emptyUpcoming: "No visits in Upcoming. Visits for today and later will show here.",
  emptyPast: "No visits in Past. Visits before today will show here.",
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
}: {
  view: VisitsView;
  count: number;
  totalCents: number;
  currency: string | null;
  marker: string | null;
  timeZone: string;
}): string {
  const people = `${count} ${count === 1 ? "visit" : "visits"}`;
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

/** Opens the visit on the calendar for its day, in the existing visit form. */
export function visitCalendarHref(startsAt: string, visitId: string, timeZone: string): string {
  const day = dateInZone(new Date(startsAt), timeZone);
  const week = calendarWeekStart(day);
  const search = new URLSearchParams({ week, day, edit: visitId });
  return `/calendar?${search.toString()}`;
}
