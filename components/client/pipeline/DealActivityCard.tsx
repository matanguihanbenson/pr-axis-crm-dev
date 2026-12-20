import { RecordHistoryCard } from "@/components/shared/RecordHistoryCard";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import type { DealActivityItem } from "@/lib/db/deal-overview";

export function DealActivityCard({
  entries,
  timeZone,
}: {
  entries: DealActivityItem[];
  timeZone: string;
}) {
  return (
    <RecordHistoryCard
      title="Recent activity"
      description="The last five changes to this deal, newest first, with who made each one and when."
      emptyTitle={DEAL_LINKED_EMPTY.activity}
      entries={entries.map((entry) => ({
        key: entry.id,
        at: entry.at,
        title: entry.sentence,
        detail: null,
        tone: "neutral",
      }))}
      timeZone={timeZone}
    />
  );
}
