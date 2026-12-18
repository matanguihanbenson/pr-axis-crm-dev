import type { QuoteAnswerSource, QuoteStatus } from "@/lib/quotes-words";
import {
  HISTORY_LIMIT,
  sortHistoryEntries,
  type HistoryEntry,
  type HistoryTone,
} from "@/lib/record-history";

export const QUOTE_HISTORY_LIMIT = HISTORY_LIMIT;

export type QuoteHistoryTone = HistoryTone;

export type QuoteHistoryEntry = HistoryEntry;

export type QuoteHistorySource = {
  status: QuoteStatus;
  createdAt: string;
  sentAt: string | null;
  answeredAt: string | null;
  answerSource: QuoteAnswerSource | null;
};

/**
 * The quote history uses stored dates only. A link view is not stored, and an
 * expired quote is read from its end date, so neither makes a row.
 */
export function buildQuoteHistory(
  source: QuoteHistorySource,
  limit = QUOTE_HISTORY_LIMIT,
): QuoteHistoryEntry[] {
  const entries: QuoteHistoryEntry[] = [];

  if (source.createdAt) {
    entries.push({
      key: "created",
      at: source.createdAt,
      title: "Quote created",
      detail: null,
      tone: "neutral",
    });
  }

  if (source.sentAt) {
    entries.push({
      key: "sent",
      at: source.sentAt,
      title: "Quote sent",
      detail: null,
      tone: "neutral",
    });
  }

  if (
    (source.status === "accepted" || source.status === "declined") &&
    source.answeredAt
  ) {
    const accepted = source.status === "accepted";
    entries.push({
      key: accepted ? "accepted" : "declined",
      at: source.answeredAt,
      title: accepted ? "Quote accepted" : "Quote declined",
      detail:
        source.answerSource === "customer"
          ? "The customer answered this quote."
          : source.answerSource === "owner"
            ? "You answered this quote."
            : null,
      tone: accepted ? "ok" : "danger",
    });
  }

  return sortHistoryEntries(entries, limit);
}
