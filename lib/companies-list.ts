/**
 * The Companies list filters and orders, in words and in links. One place, so
 * the control, the empty line and the count line cannot drift apart.
 */

export const COMPANY_FILTERS = ["all", "owes", "quiet", "new"] as const;
export type CompanyFilter = (typeof COMPANY_FILTERS)[number];

export const COMPANY_SORTS = ["newest", "name", "owed"] as const;
export type CompanySort = (typeof COMPANY_SORTS)[number];

export const COMPANY_FILTER_LABEL: Record<CompanyFilter, string> = {
  all: "Every company",
  owes: "Owes you money",
  quiet: "No contact in 30 days",
  new: "Added this month",
};

export const COMPANY_SORT_LABEL: Record<CompanySort, string> = {
  newest: "Newest first",
  name: "Name A to Z",
  owed: "Money owed, biggest first",
};

export const COMPANY_LIST_EMPTY: Record<CompanyFilter, { title: string; how: string }> = {
  all: {
    title: "No companies yet.",
    how: "Add a company, or clear the search to see them all.",
  },
  owes: {
    title: "No company owes you money right now.",
    how: "Clear the filter to see every company.",
  },
  quiet: {
    title: "Someone has spoken with every company in the last 30 days.",
    how: "Clear the filter to see every company.",
  },
  new: {
    title: "No company was added this month.",
    how: "Clear the filter to see every company.",
  },
};

/** The one short line when the money order cannot apply. */
export const COMPANY_SORT_FALLBACK =
  "Money owed sorts the owes view only, so this list is newest first.";

export function companyFilter(value: string | undefined): CompanyFilter {
  return (COMPANY_FILTERS as readonly string[]).includes(value ?? "")
    ? (value as CompanyFilter)
    : "all";
}

export function companySort(value: string | undefined): CompanySort {
  return (COMPANY_SORTS as readonly string[]).includes(value ?? "")
    ? (value as CompanySort)
    : "newest";
}

/** "12 companies owe you money, $4,300 in total." or the singular forms. */
export function companyOwedCountWords(
  count: number,
  owedCents: number,
  money: string,
): string {
  if (count === 1) return `1 company owes you money, ${money} in total.`;
  return `${count.toLocaleString("en-US")} companies owe you money, ${money} in total.`;
}

/** "Payments in EUR are not counted." for invoices left out of the sum. */
export function companyOtherCurrencyWords(codes: readonly string[]): string | null {
  const list = codes.filter((code) => code.length > 0);
  if (list.length === 0) return null;
  if (list.length === 1) return `Invoices in ${list[0]} are not counted.`;
  return `Invoices in ${list.slice(0, -1).join(", ")} and ${list.at(-1)} are not counted.`;
}

/** One link keeps the search word and the order. */
export function companiesListHref(options: {
  q?: string;
  filter?: CompanyFilter;
  sort?: CompanySort;
}): string {
  const params = new URLSearchParams();
  if (options.q?.trim()) params.set("q", options.q.trim());
  if (options.filter && options.filter !== "all") params.set("filter", options.filter);
  if (options.sort && options.sort !== "newest") params.set("sort", options.sort);
  const text = params.toString();
  return text ? `/companies?${text}` : "/companies";
}
