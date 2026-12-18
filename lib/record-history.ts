export const HISTORY_LIMIT = 8;

export type HistoryTone = "neutral" | "ok" | "warn" | "danger";

export type HistoryEntry = {
  key: string;
  at: string;
  title: string;
  detail: string | null;
  tone: HistoryTone;
};

export function sortHistoryEntries<T extends HistoryEntry>(
  entries: T[],
  limit = HISTORY_LIMIT,
): T[] {
  const sorted = entries
    .slice()
    .sort((left, right) => right.at.localeCompare(left.at) || left.key.localeCompare(right.key));
  const cap = Math.max(0, Math.trunc(limit));
  return sorted.slice(0, cap);
}
