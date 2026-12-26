/**
 * Shared constants, copy and ordering for the client's global record search.
 * The record groups are the five lists a person can open, so a result always
 * has a matching page with the same filter.
 */

export const RECORD_SEARCH_MIN = 2;
export const RECORD_SEARCH_MAX_QUERY = 120;
export const RECORD_SEARCH_GROUP_LIMIT = 3;
export const RECORD_SEARCH_DEBOUNCE_MS = 250;

export const RECORD_SEARCH_PROMPT = "Type a name or a number.";
export const RECORD_SEARCH_PLACEHOLDER =
  "Search companies, people, invoices, quotes, expenses and payments";
export const RECORD_SEARCH_LOADING = "Searching...";
export const RECORD_SEARCH_FAILED = "Search could not load. Try again.";
export const RECORD_SEARCH_SESSION_ENDED = "Your session ended. Sign in and try again.";
export const RECORD_SEARCH_CONFIG_MISSING = "The app is not configured. Contact pr-axis.";

/** The empty line names the word that found nothing and what to try instead. */
export function recordSearchEmpty(query: string): string {
  return `Nothing matched "${query}". Try a company, a person, an invoice or quote number, an expense or a payment.`;
}

/** The small heading above one kind: "Contacts, 3". */
export function recordGroupTitle(label: string, total: number): string {
  return `${label}, ${total}`;
}

/** The plain link under a group that opens the full filtered list. */
export function recordSeeAllLabel(label: string): string {
  return `See all ${label.toLowerCase()}`;
}

export type RecordSearchGroupKey =
  | "companies"
  | "contacts"
  | "invoices"
  | "quotes"
  | "expenses"
  | "payments"
  | "leads"
  | "projects";

export type RecordSearchItem = {
  id: string;
  title: string;
  /** The line that tells this record apart from the others. */
  detail: string | null;
  /** The amount in the business currency, ready to show. Null when hidden or none. */
  money: string | null;
  href: string;
};

export type RecordSearchGroup = {
  key: RecordSearchGroupKey;
  label: string;
  total: number;
  items: RecordSearchItem[];
  /** The group's own list page, filtered by the same word. */
  seeAllHref: string;
};

export type RecordSearch = {
  query: string;
  groups: RecordSearchGroup[];
  total: number;
};

export type RecordSearchResponse =
  | { ok: true; data: RecordSearch }
  | { ok: false; error: string };

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Closest matches first: a title that starts with the word beats one that only
 * contains it, and each band keeps the reader order the database gave, which is
 * newest first.
 */
export function sortRecordItems<T extends { title: string }>(
  items: readonly T[],
  query: string,
): T[] {
  const word = normalize(query);
  if (!word) return [...items];
  const band = (item: T) => {
    const title = normalize(item.title);
    if (title.startsWith(word)) return 0;
    if (title.includes(word)) return 1;
    return 2;
  };
  return items
    .map((item, index) => ({ item, index, band: band(item) }))
    .sort((left, right) => left.band - right.band || left.index - right.index)
    .map((entry) => entry.item);
}

/** The list page for one group, with the same word in its own search field. */
export function recordSeeAllHref(key: RecordSearchGroupKey, query: string): string {
  const word = encodeURIComponent(query.trim());
  if (key === "companies") return `/companies?q=${word}`;
  if (key === "leads") return `/leads?tab=all&q=${word}`;
  if (key === "contacts") return `/contacts?q=${word}`;
  if (key === "invoices") return `/invoices?q=${word}`;
  if (key === "quotes") return `/quotes?q=${word}`;
  if (key === "expenses") return `/expenses?q=${word}`;
  if (key === "payments") return `/payments?q=${word}`;
  return `/projects?q=${word}`;
}
