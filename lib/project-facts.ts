import { lastSpokeWords } from "@/lib/company-money";
import { invoiceMoneyWords } from "@/lib/invoice-words";

/** The filter control above the Projects list, in the words the rest of the app uses. */
export type ProjectView = "all" | "in_progress" | "done" | "owes";

export const PROJECT_VIEWS: readonly ProjectView[] = ["all", "in_progress", "done", "owes"];

export const PROJECT_VIEW_LABEL: Record<ProjectView, string> = {
  all: "All projects",
  in_progress: "In progress",
  done: "Done",
  owes: "Owes you money",
};

export type ProjectSort = "newest" | "name" | "start";

export const PROJECT_SORTS: readonly ProjectSort[] = ["newest", "name", "start"];

export const PROJECT_SORT_LABEL: Record<ProjectSort, string> = {
  newest: "Newest first",
  name: "Name A to Z",
  start: "Starting soonest",
};

export const PROJECT_VIEW_EMPTY: Record<ProjectView, { title: string; how: string }> = {
  all: {
    title: "No projects yet.",
    how: "Add a project with the button above to see it here.",
  },
  in_progress: {
    title: "No project is in progress.",
    how: "A project shows here while its stage is In progress. Clear the filter to see them all.",
  },
  done: {
    title: "No project is done yet.",
    how: "A project shows here when its stage is Done. Clear the filter to see them all.",
  },
  owes: {
    title: "No project has money owed.",
    how: "A project shows here when its client has a sent invoice with a balance. Clear the filter to see them all.",
  },
};

export function projectView(stage: string | null | undefined, filter: string | null | undefined): ProjectView {
  if (filter === "owes") return "owes";
  if (stage === "done") return "done";
  if (stage === "in_progress") return "in_progress";
  return "all";
}

export function projectSort(value: unknown): ProjectSort {
  return value === "name" || value === "start" ? value : "newest";
}

export function projectViewHref({
  q,
  view,
  sort,
  page,
}: {
  q?: string | null;
  view?: ProjectView;
  sort?: ProjectSort;
  page?: number;
}): string {
  const search = new URLSearchParams();
  if (q?.trim()) search.set("q", q.trim());
  if (view === "in_progress" || view === "done") search.set("stage", view);
  if (view === "owes") search.set("filter", "owes");
  if (sort && sort !== "newest") search.set("sort", sort);
  if (page && page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `/projects?${query}` : "/projects";
}

/** "3 invoices past their due day, $1,200 owed, oldest 9 days late", or the plain line. */
export function projectOwedWords(input: {
  count: number;
  cents: number;
  oldestDays: number;
  currency: string | null;
}): string {
  if (input.count === 0 || input.cents <= 0) return "Nothing is owed on this project";
  const invoices =
    input.count === 1 ? "1 invoice past its due day" : `${input.count} invoices past their due day`;
  const days = input.oldestDays === 1 ? "oldest 1 day late" : `oldest ${input.oldestDays} days late`;
  return `${invoices}, ${invoiceMoneyWords(input.cents, input.currency)} owed, ${days}`;
}

/** "Last spoke 6 days ago", or "No contact yet". */
export function projectActivityWords(at: string | null, now: Date): string {
  return lastSpokeWords(at, now);
}

/** "4 projects have money owed, $2,400 in total." */
export function projectOwedCountWords(
  count: number,
  cents: number,
  moneyWords: string,
): string {
  if (count === 0) return "No project has money owed.";
  const projects = count === 1 ? "1 project has" : `${count} projects have`;
  return `${projects} money owed, ${moneyWords} in total.`;
}

/** "Invoices in EUR are not counted." */
export function projectOtherCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Invoices in ${codes[0]} are not counted.`;
  return `Invoices in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
}
