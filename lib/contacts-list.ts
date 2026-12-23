import { addDays, zonedTimeToUtc } from "@/lib/booking";
import { isValidDateString } from "@/lib/time-entries";
import { formatMoney } from "@/lib/utils/money";
import type { Contact } from "./db/types";

export const CONTACTS_PAGE_SIZE = 50;

export const CONTACTS_LIST_EMPTY = {
  contacts: "No contacts yet.",
  new: "No contacts are new in the last 30 days.",
  owed: "No contacts owe money.",
  "no-tags": "No contacts without tags.",
} as const;

export const CONTACTS_STRIP = [
  { key: "contacts", label: "Contacts in" },
  { key: "new", label: "New this 30 days" },
  { key: "owed", label: "Owed by contacts" },
  { key: "no-tags", label: "No tags yet" },
] as const;

export type ContactStripFilter = (typeof CONTACTS_STRIP)[number]["key"];

export const CONTACT_STRIP_FILTERS = [
  "contacts",
  "new",
  "owed",
  "no-tags",
] as const;

export function isContactStripFilter(value: unknown): value is ContactStripFilter {
  return typeof value === "string" && (CONTACT_STRIP_FILTERS as readonly string[]).includes(value);
}

export function contactStripLabel(filter: ContactStripFilter): string {
  return CONTACTS_STRIP.find((entry) => entry.key === filter)?.label ?? "";
}

export function contactStripEmptyLine(filter: ContactStripFilter): string {
  return CONTACTS_LIST_EMPTY[filter];
}

export function contactCompanyWords(count: number): string {
  return count === 1 ? "1 company" : `${count.toLocaleString("en-US")} companies`;
}

export type ContactStripWindow = {
  startIso: string;
  endIso: string;
  previousStartIso: string;
  previousEndIso: string;
};

/**
 * The last 30 calendar days in the business time zone, including today, and
 * the 30 days before that. A day starts at midnight in the business's own zone.
 */
export function contactStripWindow(today: string, timeZone: string): ContactStripWindow {
  const safe = isValidDateString(today) ? today : "1970-01-01";
  const startDate = addDays(safe, -29);
  const previousStartDate = addDays(safe, -59);
  const startIso = zonedTimeToUtc(startDate, "00:00", timeZone).toISOString();
  return {
    startIso,
    endIso: zonedTimeToUtc(addDays(safe, 1), "00:00", timeZone).toISOString(),
    previousStartIso: zonedTimeToUtc(previousStartDate, "00:00", timeZone).toISOString(),
    previousEndIso: startIso,
  };
}

export function contactStripChangeLine(current: number, previous: number): string {
  const diff = current - previous;
  if (diff === 0) return "Same as the 30 days before";
  const amount = Math.abs(diff).toLocaleString("en-US");
  return diff > 0
    ? `${amount} more than the 30 days before`
    : `${amount} fewer than the 30 days before`;
}

export type ContactsStripOwedRow = {
  currency: string;
  owedCents: number;
};

export type ContactsStripRaw = {
  contacts?: number | string | null;
  companies?: number | string | null;
  noTags?: number | string | null;
  newContacts?: number | string | null;
  previousContacts?: number | string | null;
  owedByCurrency?: Array<{
    currency?: string | null;
    owedCents?: number | string | null;
  }> | null;
  owedContactIds?: string[] | null;
};

export type ContactsStripSummary = {
  contactCount: number;
  companyCount: number;
  newCount: number;
  previousCount: number;
  changeLine: string;
  noTagCount: number;
  owed: ContactsStripOwedRow[];
  owedContactIds: string[];
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function count(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

export function buildContactsStripSummary(raw: ContactsStripRaw): ContactsStripSummary {
  const newCount = count(raw.newContacts);
  const previousCount = count(raw.previousContacts);
  const owed: ContactsStripOwedRow[] = [];
  for (const row of raw.owedByCurrency ?? []) {
    const currency = (row.currency ?? "").trim().toUpperCase();
    const owedCents = whole(row.owedCents);
    if (currency && owedCents > 0) owed.push({ currency, owedCents });
  }
  owed.sort((left, right) => left.currency.localeCompare(right.currency));
  const owedContactIds = [
    ...new Set((raw.owedContactIds ?? []).filter((id): id is string => typeof id === "string")),
  ];
  return {
    contactCount: count(raw.contacts),
    companyCount: count(raw.companies),
    newCount,
    previousCount,
    changeLine: contactStripChangeLine(newCount, previousCount),
    noTagCount: count(raw.noTags),
    owed,
    owedContactIds,
  };
}

export function contactStripOwedValues(
  owed: ReadonlyArray<ContactsStripOwedRow>,
  currency: string | null | undefined,
): string[] {
  const rows = owed.length > 0 ? owed : [{ currency: currency || "USD", owedCents: 0 }];
  return rows.map((row) => formatMoney(row.owedCents / 100, row.currency));
}

/** A strip press filters the list; a second press on the active filter clears it. */
export function contactStripHref({
  filter,
  active,
}: {
  filter: ContactStripFilter;
  active: boolean;
}): string {
  return active ? "/contacts" : `/contacts?filter=${encodeURIComponent(filter)}`;
}

export type ContactsListQuery = {
  q: string;
  company: string;
  tag: string;
  showDeleted: boolean;
  filter: ContactStripFilter | null;
  page: number;
};

export type ArchivedContactsQuery = {
  q: string;
  page: number;
};

export type ContactsListData = {
  rows: Contact[];
  total: number;
  allTotal: number;
};

/** Old bookmarked archived links now open the Archived contacts page. */
export function contactsArchivedRedirect(params: { archived?: string }): string | null {
  return params.archived === "on" ? "/contacts/archived" : null;
}
