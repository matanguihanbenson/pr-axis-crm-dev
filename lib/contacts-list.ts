import { addDays, zonedTimeToUtc } from "@/lib/booking";
import { isValidDateString } from "@/lib/time-entries";
import { stripMoneyValues } from "@/lib/strip-money";
import type { Contact } from "./db/types";

export const CONTACTS_PAGE_SIZE = 50;

export const CONTACTS_LIST_EMPTY = {
  contacts: "No contacts yet.",
  new: "No contacts were added this month. Clear the filter to see them all.",
  owed: "No contact owes you money. Clear the filter to see them all.",
  quiet: "No contact has been quiet for 30 days. Clear the filter to see them all.",
  "no-tags": "No contacts without tags.",
} as const;

export const CONTACTS_STRIP = [
  { key: "contacts", label: "All contacts" },
  { key: "owed", label: "Owes you money" },
  { key: "quiet", label: "No contact in 30 days" },
  { key: "new", label: "Added this month" },
  { key: "no-tags", label: "No tags yet" },
] as const;

export type ContactStripFilter = (typeof CONTACTS_STRIP)[number]["key"];

export const CONTACT_STRIP_FILTERS = [
  "contacts",
  "owed",
  "quiet",
  "new",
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

/** The first day of the business's current month, at its own midnight. */
export function contactMonthStart(today: string, timeZone: string): string {
  const safe = isValidDateString(today) ? today : "1970-01-01";
  return zonedTimeToUtc(`${safe.slice(0, 7)}-01`, "00:00", timeZone).toISOString();
}

/** The day that starts the quiet window: today minus 30 days. */
export function contactQuietCutoff(today: string): string {
  const safe = isValidDateString(today) ? today : "1970-01-01";
  return addDays(safe, -30);
}

/** "7 contacts owe you money, $3,100 in total across 4 companies." */
export function contactOwedCountWords(input: {
  contacts: number;
  companies: number;
  moneyWords: string;
}): string {
  if (input.contacts === 0) return "No contact owes you money.";
  const companies = input.companies === 1 ? "1 company" : `${input.companies} companies`;
  const who = input.contacts === 1 ? "1 contact owes you money" : `${input.contacts} contacts owe you money`;
  return `${who}, ${input.moneyWords} in total across ${companies}.`;
}

/** "Invoices in EUR are not counted." */
export function contactOwedOtherCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Invoices in ${codes[0]} are not counted.`;
  return `Invoices in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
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
  quietCount: number;
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function count(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

export function buildContactsStripSummary(
  raw: ContactsStripRaw,
  quietCount = 0,
): ContactsStripSummary {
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
    quietCount: count(quietCount),
  };
}

export function contactStripOwedValues(
  owed: ReadonlyArray<ContactsStripOwedRow>,
  currency: string | null | undefined,
): string[] {
  return stripMoneyValues(
    owed.map((row) => ({ currency: row.currency, cents: row.owedCents })),
    currency,
  );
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
