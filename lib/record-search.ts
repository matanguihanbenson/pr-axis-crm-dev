/** Shared constants and types for the client's global record search. */

export const RECORD_SEARCH_MIN = 2;
export const RECORD_SEARCH_MAX_QUERY = 120;
export const RECORD_SEARCH_GROUP_LIMIT = 5;
export const RECORD_SEARCH_DEBOUNCE_MS = 250;

export const RECORD_SEARCH_EMPTY = "No records match that search.";
export const RECORD_SEARCH_PROMPT = "Search contacts, companies, deals, invoices, quotes and services.";
export const RECORD_SEARCH_SHORT = "Type at least 2 characters to search.";
export const RECORD_SEARCH_LOADING = "Searching...";
export const RECORD_SEARCH_FAILED = "Search could not load. Try again.";
export const RECORD_SEARCH_SESSION_ENDED = "Your session ended. Sign in and try again.";
export const RECORD_SEARCH_CONFIG_MISSING = "The app is not configured. Contact pr-axis.";

export type RecordSearchGroupKey =
  | "contacts"
  | "companies"
  | "deals"
  | "invoices"
  | "quotes"
  | "services";

export type RecordSearchItem = {
  id: string;
  title: string;
  detail: string | null;
  href: string;
};

export type RecordSearchGroup = {
  key: RecordSearchGroupKey;
  label: string;
  total: number;
  items: RecordSearchItem[];
};

export type RecordSearch = {
  query: string;
  groups: RecordSearchGroup[];
  total: number;
};

export type RecordSearchResponse =
  | { ok: true; data: RecordSearch }
  | { ok: false; error: string };
