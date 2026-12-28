import { formatDate } from "@/lib/utils/format";
import {
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";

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

/** The won sentence from spec 2.3: the year only when it is not this year. */
export function leadWonLine(wonAt: string | null, timeZone = "UTC", now = new Date()): string {
  if (!wonAt) return "Won. Added to Contacts.";
  const year = (value: Date) =>
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(value);
  const withYear = year(new Date(wonAt)) !== year(now);
  const label = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone,
  }).format(new Date(wonAt));
  return `Won on ${label}. Added to Contacts on ${label}.`;
}

/** The short won date on the list. The year appears only in another year. */
export function leadWonShort(wonAt: string | null, timeZone = "UTC", now = new Date()): string {
  if (!wonAt) return "";
  const year = (value: Date) =>
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(value);
  const label = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(year(new Date(wonAt)) !== year(now) ? { year: "numeric" } : {}),
    timeZone,
  }).format(new Date(wonAt));
  return `Won on ${label}`;
}

export type LeadEmptyKind = "none" | "view" | "search" | "later" | "won" | "lost";

/**
 * The one set of words for a lead list with nothing to show. The owner gave the
 * sentences; the short titles are the reason the sentence opens with.
 */
export const LEAD_EMPTY_COPY: Record<LeadEmptyKind, { title: string; description: string }> = {
  none: {
    title: "No leads yet",
    description: "No leads yet. When someone fills your form or calls, they appear here.",
  },
  view: {
    title: "No leads in this view",
    description: "No leads in this view. Choose All to see every lead.",
  },
  search: {
    title: "No lead matches that search",
    description: "No lead matches that search. Try a name, a phone number, an email or a company.",
  },
  later: {
    title: "Nothing is set for later",
    description: "Nothing is set for later. A lead comes back here when you pick a date.",
  },
  won: {
    title: "No won leads yet",
    description: "No won leads yet. Move a lead to Won when they say yes.",
  },
  lost: {
    title: "No lost leads yet",
    description: "No lost leads yet. When you mark a lead lost, we keep the reason here.",
  },
};

/** The reason the list is empty, in the order the reader is likely to look. */
export function leadEmptyKind({
  tab,
  searching,
  filtered,
  allCount,
}: {
  tab: LeadTab;
  searching: boolean;
  filtered: boolean;
  allCount: number;
}): LeadEmptyKind {
  if (searching) return "search";
  if (allCount === 0) return "none";
  if (tab === "later") return "later";
  if (tab === "won") return "won";
  if (tab === "lost") return "lost";
  return "view";
}

export const LEAD_LOST_REASONS = [
  "Price",
  "No answer",
  "Chose a competitor",
  "Not ready",
  "Out of area",
  "Other",
] as const;

export type LeadLostReason = (typeof LEAD_LOST_REASONS)[number];

export type LeadFieldErrors = Partial<Record<"name" | "phone" | "email", string>>;

/** The one check for the Add panel and the Edit dialog, so the sentences match. */
export function leadFieldErrors(fields: {
  name: string;
  phone: string;
  email: string;
}): LeadFieldErrors {
  const errors: LeadFieldErrors = {};
  if (!fields.name.trim()) errors.name = "Add a name for this lead.";
  const digits = fields.phone.replace(/\D/g, "");
  if (!fields.phone.trim()) errors.phone = "Add a phone number for this lead.";
  else if (/[A-Za-z]/.test(fields.phone) || digits.length < 7) {
    errors.phone = "Use digits only, with at least 7 digits.";
  }
  if (fields.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) {
    errors.email = "Add a full email address, like name@example.com.";
  }
  return errors;
}

export type LeadAddDuplicate = { id: string; name: string; lifecycle: string };

/**
 * The Add lead panel's one answer. `refused` always carries the reason on
 * screen, so a panel that closes can only ever mean a lead was made.
 */
export type LeadAddResult = {
  status: "created" | "duplicate" | "refused";
  message: string;
  duplicate?: LeadAddDuplicate;
};

export const LEAD_NOT_ADDED = "The lead was not added. Nothing changed. Try again.";

export function leadRefused(message: string): LeadAddResult {
  return { status: "refused", message };
}

/**
 * Reads whatever the action sent back. An unknown or partial answer is a
 * refusal, never a success, because the panel may only close on a made lead.
 */
export function leadAddOutcome(result: unknown): LeadAddResult {
  if (!result || typeof result !== "object") return leadRefused(LEAD_NOT_ADDED);
  const value = result as Partial<LeadAddResult>;
  if (value.status === "created" && typeof value.message === "string") {
    return { status: "created", message: value.message };
  }
  if (
    value.status === "duplicate" &&
    value.duplicate &&
    typeof value.duplicate.id === "string" &&
    value.duplicate.id !== ""
  ) {
    return {
      status: "duplicate",
      message: typeof value.message === "string" ? value.message : "This person is already on your list.",
      duplicate: value.duplicate,
    };
  }
  return leadRefused(typeof value.message === "string" && value.message ? value.message : LEAD_NOT_ADDED);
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

/** The press from a lead to its one quote, and what is missing when it cannot start. */
export const LEAD_QUOTE = {
  make: "Make a quote",
  open: "Open the quote",
  quoteBadge: (number: string) => `Quote ${number}`,
  newHref: (leadId: string) => `/quotes/new?lead=${encodeURIComponent(leadId)}`,
  noEmail: "Add an email to this lead before you make a quote.",
  noEmailTitle: "This lead has no email.",
  noEmailBody:
    "A quote is sent to the person's email, and this lead has none. Add an email on the lead, then make the quote.",
  seedTitleTooLong: "The quote title was shortened to 200 characters.",
  accepted: "Mark won",
  acceptedToast: "The quote is accepted. Mark the lead won when you are ready.",
  startProject: "Start a project from the quote",
  cardTitle: "Quote",
} as const;

export type LeadQuoteFacts = {
  number: string;
  status: QuoteStatus;
  validUntil: string | null;
  sentAt: string | null;
  answerSource: QuoteAnswerSource | null;
};

/**
 * One line for where the lead's quote stands. It reads the stored status and the
 * end date through the same quote view the quote page uses, and it moves nothing:
 * the lead stays on its stage until the owner presses Mark won.
 */
export function leadQuoteLine(
  quote: LeadQuoteFacts,
  today: string,
): { sentence: string; status: QuoteStatus } {
  const view = quoteView(quote.status, quote.validUntil, today, quote.answerSource);
  if (view.status === "accepted") {
    return { sentence: `Quote ${quote.number} is accepted.`, status: view.status };
  }
  if (view.status === "declined") {
    return { sentence: `Quote ${quote.number} was declined.`, status: view.status };
  }
  if (view.status === "expired") {
    return { sentence: `Quote ${quote.number} has expired.`, status: view.status };
  }
  if (view.status === "sent") {
    return { sentence: `Quote ${quote.number} is waiting.`, status: view.status };
  }
  return { sentence: `Quote ${quote.number} is a draft.`, status: view.status };
}
