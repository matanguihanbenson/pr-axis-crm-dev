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
      title="Invoice history"
      description="Sent, payments and reminders, newest first."
      emptyTitle={INVOICE_DETAIL_EMPTY.history}
      entries={entries}
      timeZone={timeZone}
    />
  );
}
