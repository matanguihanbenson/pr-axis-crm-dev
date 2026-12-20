import { RecordHistoryCard } from "@/components/shared/RecordHistoryCard";
import { INVOICE_DETAIL_EMPTY } from "@/lib/invoice-words";
import type { InvoiceHistoryEntry } from "@/lib/invoice-history";

export function InvoiceHistoryCard({
  entries,
  timeZone,
}: {
  entries: InvoiceHistoryEntry[];
  timeZone: string;
}) {
  return (
    <RecordHistoryCard
      title="Recent activity"
      description="Invoice history: created, sent, paid, part paid, reminded and cancelled, newest first."
      emptyTitle={INVOICE_DETAIL_EMPTY.history}
      entries={entries}
      timeZone={timeZone}
    />
  );
}
