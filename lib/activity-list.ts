import { addDays, dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { weekStartDate } from "@/lib/time-entries";
import type { ActivityTargetType } from "@/lib/activity";

export const ACTIVITY_PAGE_SIZE = 50;

export type ActivityTypeFilter = "all" | "money" | "contacts" | "projects" | "team";

export type ActivityTypeFilterEntry = {
  key: ActivityTypeFilter;
  label: string;
  targetTypes: readonly ActivityTargetType[];
};

export const ACTIVITY_TYPE_FILTERS: readonly ActivityTypeFilterEntry[] = [
  { key: "all", label: "All", targetTypes: [] },
  { key: "money", label: "Money", targetTypes: ["quote", "invoice", "expense"] },
  { key: "contacts", label: "Contacts", targetTypes: ["contact", "lead", "company"] },
  { key: "projects", label: "Projects", targetTypes: ["deal", "task"] },
  { key: "team", label: "Team", targetTypes: ["team", "plan", "module", "webhook"] },
];

export const ACTIVITY_COPY = {
  title: "Activity",
  description: "What happened across your business, newest first.",
  emptyTitle: "No activity yet.",
  emptyDescription: "It shows up here as you and your team work.",
  typeLabel: "Activity type",
  personLabel: "Person",
  anyPerson: "Any person",
  clearFilters: "Clear filters",
  recordsToday: "Records today",
  recordsThisWeek: "Records this week",
  lastThing: "Last thing that happened",
  noActivity: "No activity yet",
  countOne: "activity record",
  countMany: "activity records",
  infoTitle: "Activity",
  infoBody:
    "Activity shows what happened in this business, who did it, and when. It includes contacts, companies, deals, quotes, invoices, payments, expenses, the team, and plan or module changes. Entries are kept for 180 days. A background job shows as Automatic, and an action through a public link shows as Client link. An automation or workflow that sends mail, adds a note, or changes a record writes a row here, and the sentence names the rule. No card details, passwords, or full record contents are stored.",
} as const;

export function parseActivityType(value: unknown): ActivityTypeFilter {
  if (typeof value !== "string") return "all";
  return ACTIVITY_TYPE_FILTERS.find((entry) => entry.key === value)?.key ?? "all";
}

export function activityTypeTargetTypes(type: ActivityTypeFilter): ActivityTargetType[] | null {
  const entry = ACTIVITY_TYPE_FILTERS.find((item) => item.key === type);
  if (!entry || entry.targetTypes.length === 0) return null;
  return [...entry.targetTypes];
}

export function parseActivityPerson(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 200);
}

export function activityListHref(input: {
  type?: ActivityTypeFilter;
  person?: string | null;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (input.type && input.type !== "all") params.set("type", input.type);
  const person = parseActivityPerson(input.person);
  if (person) params.set("person", person);
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/activity?${query}` : "/activity";
}

const RECORD_ROUTES: Record<string, string> = {
  contact: "/contacts",
  lead: "/leads",
  company: "/companies",
  deal: "/pipeline",
  task: "/tasks",
  quote: "/quotes",
  invoice: "/invoices",
};

/** The record page a row opens, or null when the row has no target id or no record page. */
export function activityHref(row: {
  target_type: string;
  target_id: string | null;
}): string | null {
  if (!row.target_id) return null;
  const base = RECORD_ROUTES[row.target_type];
  return base ? `${base}/${row.target_id}` : null;
}

export type ActivityWindows = {
  todayFrom: string;
  todayTo: string;
  weekFrom: string;
  weekTo: string;
};

/** Local day and Monday-to-today week boundaries as UTC instants. */
export function activityWindows(now: Date, timeZone: string): ActivityWindows {
  const today = dateInZone(now, timeZone);
  const dayFrom = zonedTimeToUtc(today, "00:00", timeZone);
  const dayTo = zonedTimeToUtc(addDays(today, 1), "00:00", timeZone);
  const weekFrom = zonedTimeToUtc(weekStartDate(today), "00:00", timeZone);
  return {
    todayFrom: dayFrom.toISOString(),
    todayTo: dayTo.toISOString(),
    weekFrom: weekFrom.toISOString(),
    weekTo: dayTo.toISOString(),
  };
}

/** One line for the summary strip, kept short enough for a narrow screen. */
export function activitySummaryLine(value: string, limit = 120): string {
  const flat = value.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}
