import { formatDate } from "@/lib/utils/format";

export type LeadTab = "open" | "later" | "won" | "lost" | "all";

export type LeadGroupKey = "attention" | "none" | "week" | "later";

/** The Open tab reads in this order. */
export const LEAD_GROUP_ORDER: LeadGroupKey[] = ["attention", "none", "week", "later"];

export const LEAD_GROUP_LABELS: Record<LeadGroupKey, string> = {
  attention: "Needs attention",
  none: "No date",
  week: "Later this week",
  later: "Later",
};

/** A date is due when it is today or earlier in the tenant's own time zone. */
export function isDueTodayOrEarlier(due: string | null, today: string): boolean {
  return due !== null && due <= today;
}

export function leadGroupKey(due: string | null, today: string): LeadGroupKey {
  if (due === null) return "none";
  if (due <= today) return "attention";
  return due <= weekEnd(today) ? "week" : "later";
}

export function leadDueLabel(
  due: string | null,
  today: string,
  formatted: string,
): { text: string; tone: "danger" | "muted" } {
  if (due === null) return { text: "No date", tone: "muted" };
  if (due < today) return { text: "Overdue", tone: "danger" };
  return { text: formatted, tone: "muted" };
}

/** The state badge on the lead page. The page tab says Open; the row says lead. */
export function leadStateLabel(lifecycle: string): string {
  if (lifecycle === "later") return "Later";
  if (lifecycle === "won") return "Won";
  if (lifecycle === "lost") return "Lost";
  return "Open";
}

export type LeadStateCard = {
  lifecycle: string;
  later_until: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  won_at: string | null;
  created_at: string;
};

/**
 * The state card facts. An open lead has no state fact, because its stage sits
 * in its own row. A date the record does not hold reads as no date, never as a
 * warning.
 */
export function leadStateFacts(lead: LeadStateCard): Array<[string, string]> {
  if (lead.lifecycle === "later") {
    return [["Revisit date", lead.later_until ? formatDate(lead.later_until) : "No date"]];
  }
  if (lead.lifecycle === "lost") {
    return [
      ["Reason", lead.lost_reason ?? "Not recorded"],
      ["Lost on", lead.lost_at ? formatDate(lead.lost_at) : "No date"],
    ];
  }
  return [];
}

/** The won sentence: when the lead was won and when it reached Contacts. */
export function leadWonLine(wonAt: string | null): string {
  return wonAt
    ? `Won on ${formatDate(wonAt)} and added to Contacts.`
    : "Won and added to Contacts.";
}

export type LeadDetailTab = "overview" | "activity" | "bookings";

/** Bookings shows only when the booking page is part of the tenant's plan. */
export function leadTabs(bookingEnabled: boolean): Array<{ value: LeadDetailTab; label: string }> {
  const tabs: Array<{ value: LeadDetailTab; label: string }> = [
    { value: "overview", label: "Overview" },
    { value: "activity", label: "Activity" },
  ];
  if (bookingEnabled) tabs.push({ value: "bookings", label: "Bookings" });
  return tabs;
}

/** Seven days from today, inclusive, for the Later this week group. */
export function weekEnd(today: string): string {
  const week = new Date(`${today}T00:00:00Z`);
  week.setUTCDate(week.getUTCDate() + 7);
  return week.toISOString().slice(0, 10);
}
