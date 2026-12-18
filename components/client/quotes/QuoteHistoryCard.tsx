import { RecordHistoryCard } from "@/components/shared/RecordHistoryCard";
import { QUOTE_DETAIL_EMPTY } from "@/lib/quotes-words";
import type { QuoteHistoryEntry } from "@/lib/quote-history";

export function QuoteHistoryCard({
  entries,
  timeZone,
}: {
  entries: QuoteHistoryEntry[];
  timeZone: string;
}) {
  return (
    <RecordHistoryCard
      title="Quote history"
      description="Created, sent and answers, newest first."
      emptyTitle={QUOTE_DETAIL_EMPTY.history}
      entries={entries}
      timeZone={timeZone}
    />
  );
}
