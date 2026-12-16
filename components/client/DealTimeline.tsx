import { ActionStrip, TimelinePanel } from "@/components/shared/TimelinePanel";
import {
  DEAL_TIMELINE_EMPTY,
  DEAL_TIMELINE_MAX_PAGE,
  type DealTimelineData,
} from "@/lib/db/deal-timeline";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import type { ActionStripCell, TimelineMoney } from "@/lib/timeline";

function moneyTotals(rows: TimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

export function DealTimelinePanel({
  data,
  timeZone,
  baseHref,
}: {
  data: DealTimelineData;
  timeZone: string;
  baseHref: string;
}) {
  const { actions } = data;
  const openOwed = moneyTotals(actions.openOwed);
  const overdueOwed = moneyTotals(actions.overdueOwed);
  const openPart = actions.openInvoiceCount
    ? openOwed
      ? `${openOwed} owed`
      : "Nothing owed"
    : "No open invoice";
  const overduePart = actions.overdueCount
    ? `${overdueOwed} overdue`
    : "Nothing overdue";

  const cells: ActionStripCell[] = [
    {
      label: "Amount",
      value: actions.amount.value,
      detail: actions.amount.detail,
      href: null,
    },
    {
      label: "Stage",
      value: actions.stage.value,
      detail: actions.stage.detail,
      href: null,
    },
  ];
  if (data.showVisits) {
    cells.push({
      label: "Next visit",
      value: actions.nextVisit ? actions.nextVisit.until : "No visit booked",
      detail: actions.nextVisit
        ? `${actions.nextVisit.service} · ${actions.nextVisit.statusWords}`
        : "No upcoming visit",
      href: actions.nextVisit?.href ?? actions.visitsHref,
    });
  }
  if (data.showInvoices) {
    cells.push({
      label: "Open invoices",
      value: `${actions.openInvoiceCount} open`,
      detail: `${openPart} · ${overduePart}`,
      href: actions.invoicesHref,
    });
  }

  return (
    <div className="mb-4 grid gap-4">
      <ActionStrip cells={cells} />
      <TimelinePanel
        entries={data.entries}
        hasMore={data.hasMore}
        page={data.page}
        timeZone={timeZone}
        baseHref={baseHref}
        description="Stage moves, notes, quotes, invoices, payments, visits and emails, newest first."
        emptyTitle={DEAL_TIMELINE_EMPTY}
        maxPage={DEAL_TIMELINE_MAX_PAGE}
      />
    </div>
  );
}
