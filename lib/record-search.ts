/**
 * Shared constants, copy and ordering for the client's global record search.
 * The record groups are the five lists a person can open, so a result always
 * has a matching page with the same filter.
 */

export const RECORD_SEARCH_MIN = 2;
export const RECORD_SEARCH_MAX_QUERY = 120;
export const RECORD_SEARCH_GROUP_LIMIT = 3;
export const RECORD_SEARCH_DEBOUNCE_MS = 250;
/** How many newest payments an amount search can read before it filters them. */
export const RECORD_SEARCH_AMOUNT_SCAN_LIMIT = 500;
/** How many newest matching invoices a client lookup can read for money records. */
export const RECORD_SEARCH_INVOICE_MATCH_LIMIT = 200;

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
  | "refunds"
  | "leads"
  | "projects";

export type RecordSearchItem = {
  id: string;
  title: string;
  /** The plain word for what this result is, such as Payment or Invoice. */
  kind: string;
  /** A second plain word when it changes the meaning, such as Refunded. */
  status?: string | null;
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
  /** One plain line when a cap cut the search for this group. */
  notice?: string | null;
  /** The group's own list page, filtered by the same word. */
  seeAllHref: string;
};

/** The plain line for a group cut by its read cap. */
export function recordCapNotice(
  subject: "payments" | "refunds",
  cuts: { amountCut: boolean; invoiceCut: boolean },
): string | null {
  const moneyCut =
    subject === "payments"
      ? "Only the newest 500 payments are searched."
      : "Only the newest 500 refunds are searched.";
  const invoiceCut = "Only the newest 200 invoices are searched.";
  if (cuts.amountCut && cuts.invoiceCut) {
    return subject === "payments"
      ? "Only the newest 500 payments and newest 200 invoices are searched."
      : "Only the newest 500 refunds and newest 200 invoices are searched.";
  }
  if (cuts.amountCut) return moneyCut;
  if (cuts.invoiceCut) return invoiceCut;
  return null;
}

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
  if (key === "refunds") return "/refunds";
  return `/projects?q=${word}`;
}

/** The payment method words a search can match, keyed by the stored value. */
const PAYMENT_METHOD_WORDS: ReadonlyArray<{ value: string; words: readonly string[] }> = [
  { value: "bank_transfer", words: ["bank transfer", "bank", "transfer"] },
  { value: "card", words: ["card", "cards"] },
  { value: "cash", words: ["cash"] },
  { value: "cheque", words: ["cheque", "check", "cheques", "checks"] },
  { value: "other", words: ["other"] },
];

/** The stored methods a typed word names, such as bank for bank_transfer. */
export function recordPaymentMethodMatches(rawQuery: string): string[] {
  const word = rawQuery.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (word.length < 2) return [];
  return PAYMENT_METHOD_WORDS.filter((method) =>
    method.words.some((candidate) => candidate.includes(word)),
  ).map((method) => method.value);
}

/**
 * A typed amount in plain form, or null when the word is not an amount. It
 * accepts a currency sign, commas and up to two decimal places, so 8000,
 * 8,000, ₱8000 and 8000.00 all mean the same digits.
 */
export function recordAmountQuery(rawQuery: string): string | null {
  const cleaned = rawQuery
    .trim()
    .replace(/[₱$€£¥₹]/g, "")
    .replace(/[\s,]/g, "");
  if (!/^\d+(?:\.\d{0,2})?$/.test(cleaned)) return null;
  if (cleaned.replace(/[^\d]/g, "").length < 2) return null;
  return cleaned;
}

/**
 * True when the typed amount is in or near the stored cents. The comparison is
 * on the plain major-unit span, so 8000 finds ₱8,000.00, ₱8,000.50 and
 * ₱18,000.00, but not ₱800.00.
 */
export function recordAmountMatches(
  amountCents: number | string | null | undefined,
  rawQuery: string,
): boolean {
  const query = recordAmountQuery(rawQuery);
  if (!query) return false;
  const cents = Number(amountCents);
  if (!Number.isFinite(cents) || cents <= 0) return false;
  const amount = (Math.round(cents) / 100).toFixed(2);
  return amount.includes(query);
}
