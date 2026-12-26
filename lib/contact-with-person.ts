export const CONTACT_WITH_PERSON_INITIAL = 10;
export const CONTACT_WITH_PERSON_MORE = 20;
export const CONTACT_WITH_PERSON_MAX_PAGE = 100;
export const CONTACT_WITH_PERSON_EMPTY = "Nothing has happened with this person yet.";
export const CONTACT_WITH_PERSON_FILTER_EMPTY = "Nothing here for this filter yet.";
export const CONTACT_WITH_PERSON_TITLE = "With this person";
export const CONTACT_WITH_PERSON_SHOW_MORE = "Show more";
export const CONTACT_WITH_PERSON_NOTE_LINK = "Add a note";

export type ContactEventGroup = "money" | "messages" | "visits" | "notes";
export type ContactEventFilter = "all" | ContactEventGroup;

export const CONTACT_WITH_PERSON_FILTERS: readonly {
  key: ContactEventFilter;
  label: string;
}[] = [
  { key: "all", label: "All" },
  { key: "money", label: "Money" },
  { key: "messages", label: "Messages" },
  { key: "visits", label: "Visits" },
  { key: "notes", label: "Notes" },
];

export function contactWithPersonFilter(value: unknown): ContactEventFilter {
  if (typeof value !== "string") return "all";
  return CONTACT_WITH_PERSON_FILTERS.find((item) => item.key === value)?.key ?? "all";
}

export type ContactWithPersonEntry = {
  key: string;
  group: ContactEventGroup;
  label: string;
  /** The moment it happened, as an ISO date and time. */
  at: string;
  line: string;
  amountCents: number | null;
  currency: string | null;
  href: string | null;
};

export function contactWithPersonLabels(canSeeMoney = true): readonly {
  key: ContactEventFilter;
  label: string;
}[] {
  return canSeeMoney
    ? CONTACT_WITH_PERSON_FILTERS
    : CONTACT_WITH_PERSON_FILTERS.filter((item) => item.key !== "money");
}

export function contactWithPersonLimit(page: number | undefined): {
  page: number;
  limit: number;
} {
  const safe = Math.max(
    1,
    Math.min(
      CONTACT_WITH_PERSON_MAX_PAGE,
      Math.trunc(Number.isFinite(page) ? (page as number) : 1),
    ),
  );
  return {
    page: safe,
    limit: CONTACT_WITH_PERSON_INITIAL + (safe - 1) * CONTACT_WITH_PERSON_MORE,
  };
}

export function contactWithPersonPageNumber(raw: unknown): number {
  return Math.min(
    CONTACT_WITH_PERSON_MAX_PAGE,
    Math.max(1, Number.parseInt(String(raw ?? "1"), 10) || 1),
  );
}

export function sortContactEvents(
  entries: readonly ContactWithPersonEntry[],
): ContactWithPersonEntry[] {
  return [...entries].sort((left, right) => {
    const leftAt = Date.parse(left.at);
    const rightAt = Date.parse(right.at);
    const gap = (Number.isNaN(rightAt) ? 0 : rightAt) - (Number.isNaN(leftAt) ? 0 : leftAt);
    if (gap !== 0) return gap;
    return right.key.localeCompare(left.key);
  });
}

/** Remove money rows and amounts for a role that cannot see money, then apply one chip. */
export function filterContactEvents(
  entries: readonly ContactWithPersonEntry[],
  filter: ContactEventFilter,
  canSeeMoney = true,
): ContactWithPersonEntry[] {
  const visible = canSeeMoney
    ? entries
    : entries
        .filter((entry) => entry.group !== "money")
        .map((entry) => ({ ...entry, amountCents: null, currency: null }));
  if (filter === "all") return [...visible];
  if (filter === "money" && !canSeeMoney) return [];
  return visible.filter((entry) => entry.group === filter);
}

export function buildContactWithPerson({
  entries,
  filter = "all",
  canSeeMoney = true,
  page = 1,
}: {
  entries: readonly ContactWithPersonEntry[];
  filter?: ContactEventFilter;
  canSeeMoney?: boolean;
  page?: number;
}) {
  const gated = canSeeMoney
    ? [...entries]
    : entries
        .filter((entry) => entry.group !== "money")
        .map((entry) => ({ ...entry, amountCents: null, currency: null }));
  const allTotal = gated.length;
  const filtered = filterContactEvents(entries, filter, canSeeMoney);
  const sorted = sortContactEvents(filtered);
  const { page: safePage, limit } = contactWithPersonLimit(page);
  const visible = sorted.slice(0, limit);
  return {
    entries: visible,
    total: sorted.length,
    allTotal,
    hasMore: sorted.length > visible.length,
    page: safePage,
    filter,
  };
}

export function contactWithPersonHref(
  contactId: string,
  options: { filter?: ContactEventFilter; page?: number } = {},
): string {
  const params = new URLSearchParams();
  const filter = contactWithPersonFilter(options.filter);
  if (filter !== "all") params.set("kind", filter);
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  if (page > 1) params.set("tl", String(page));
  const query = params.toString();
  return `/contacts/${contactId}${query ? `?${query}` : ""}#with-this-person`;
}

export const contactWithPersonCopy = {
  title: CONTACT_WITH_PERSON_TITLE,
  heading: (total: number) => `${CONTACT_WITH_PERSON_TITLE} (${total})`,
  description: "What has happened with this person, newest first.",
  empty: CONTACT_WITH_PERSON_EMPTY,
  filterEmpty: CONTACT_WITH_PERSON_FILTER_EMPTY,
  showMore: CONTACT_WITH_PERSON_SHOW_MORE,
  addNote: CONTACT_WITH_PERSON_NOTE_LINK,
  filterLabel: "With this person filters",
  labels: {
    quoteSent: "Quote sent",
    quoteAccepted: "Quote accepted",
    quoteDeclined: "Quote declined",
    invoiceSent: "Invoice sent",
    invoicePaid: "Invoice paid",
    payment: "Money received",
    appointment: "Appointment booked",
    task: "Task completed",
    email: "Email sent",
    note: "Note added",
  },
  lines: {
    quoteSent: (number: string, title: string) =>
      title.trim() ? `Quote ${number} sent: ${title.trim()}` : `Quote ${number} sent`,
    quoteAnswer: (number: string, answer: "accepted" | "declined", title: string) =>
      title.trim()
        ? `Quote ${number} ${answer}: ${title.trim()}`
        : `Quote ${number} ${answer}`,
    invoiceSent: (number: string) => `Invoice ${number} sent`,
    invoicePaid: (number: string) => `Invoice ${number} paid`,
    payment: (invoiceNumber: string) => `Payment received on invoice ${invoiceNumber}`,
    appointment: (title: string) => `Appointment booked: ${title}`,
    task: (title: string) => `Task completed: ${title}`,
    email: (subject: string) => `Email sent: ${subject}`,
    emailNoSubject: "Email sent",
    note: (preview: string) => `Note added: ${preview}`,
  },
} as const;
