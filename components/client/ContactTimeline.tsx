import { ActionStrip, TimelinePanel } from "@/components/shared/TimelinePanel";
import {
  CONTACT_TIMELINE_EMPTY,
  CONTACT_TIMELINE_MAX_PAGE,
  type ContactTimelineData,
} from "@/lib/db/contact-timeline";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import type { ActionStripCell, TimelineMoney } from "@/lib/timeline";

function moneyTotals(rows: TimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

export function ContactTimelinePanel({
  data,
  timeZone,
  baseHref,
}: {
  data: ContactTimelineData;
  timeZone: string;
  baseHref: string;
}) {
  const { actions } = data;
  const openOwed = moneyTotals(actions.openOwed);
  const overdueOwed = moneyTotals(actions.overdueOwed);
  const showStrip = data.showVisits || data.showInvoices;
  const nextVisitDetail = actions.nextVisit
    ? `${actions.nextVisit.service} · ${actions.nextVisit.statusWords}`
    : null;
  const openDetail = actions.openInvoiceCount
    ? openOwed
      ? `${openOwed} owed`
      : "Nothing owed"
    : "No open invoice";
  const overdueDetail = actions.overdueCount
    ? `${actions.overdueCount} overdue invoice${actions.overdueCount === 1 ? "" : "s"}`
    : "No invoice is overdue";
  const cells: ActionStripCell[] = [];
  if (data.showVisits) {
    cells.push({
      label: "Next visit",
      value: actions.nextVisit ? actions.nextVisit.until : "No visit booked",
      detail: actions.nextVisit ? nextVisitDetail : "No upcoming visit",
      href: actions.nextVisit?.href ?? actions.visitsHref,
    });
  }
  if (data.showInvoices) {
    cells.push(
      {
        label: "Open invoices",
        value: `${actions.openInvoiceCount} open`,
        detail: openDetail,
        href: actions.invoicesHref,
      },
      {
        label: "Overdue amount",
        value: actions.overdueCount ? overdueOwed : "Nothing overdue",
        detail: overdueDetail,
        href: actions.invoicesHref,
      },
    );
  }

  return (
    <div className="mb-4 grid gap-4">
      {showStrip ? <ActionStrip cells={cells} /> : null}
      <TimelinePanel
        entries={data.entries}
        hasMore={data.hasMore}
        page={data.page}
        timeZone={timeZone}
        baseHref={baseHref}
        description="Notes, visits, invoices, emails and deals, newest first."
        emptyTitle={CONTACT_TIMELINE_EMPTY}
        maxPage={CONTACT_TIMELINE_MAX_PAGE}
      />
    </div>
  );
}
