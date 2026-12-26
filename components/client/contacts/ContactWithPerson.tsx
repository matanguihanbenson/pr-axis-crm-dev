import Link from "next/link";
import { History } from "lucide-react";
import { ActionStrip } from "@/components/shared/TimelinePanel";
import { EmptyState } from "@/components/shared/EmptyState";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { ContactTimelineData } from "@/lib/db/contact-timeline";
import {
  contactWithPersonCopy,
  contactWithPersonHref,
  contactWithPersonLabels,
  type ContactWithPersonEntry,
} from "@/lib/contact-with-person";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import type { ActionStripCell, TimelineMoney } from "@/lib/timeline";
import { formatDate } from "@/lib/utils/format";

const ROW_CLASS = "flex min-h-11 items-center gap-3 px-4 py-1.5";
const LINK_ROW_CLASS =
  "hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent";

function moneyTotals(rows: TimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

function EventRow({
  entry,
  timeZone,
  showMoney,
}: {
  entry: ContactWithPersonEntry;
  timeZone: string;
  showMoney: boolean;
}) {
  const amount =
    showMoney && entry.amountCents != null
      ? invoiceMoneyWords(entry.amountCents, entry.currency)
      : null;
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs leading-4 font-medium text-muted">{entry.label}</span>
        <span className="text-sm leading-5 text-ink wrap-anywhere">{entry.line}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end text-right text-xs leading-4 text-muted">
        {amount ? (
          <span className="font-medium tabular-nums text-ink">{amount}</span>
        ) : null}
        <time dateTime={entry.at} className="tabular-nums">
          {formatDate(entry.at, timeZone)}
        </time>
      </span>
    </>
  );

  if (!entry.href) {
    return <div className={ROW_CLASS}>{body}</div>;
  }
  return (
    <Link href={entry.href} className={`${ROW_CLASS} ${LINK_ROW_CLASS}`}>
      {body}
    </Link>
  );
}

export function ContactWithPerson({
  data,
  contactId,
  timeZone,
}: {
  data: ContactTimelineData;
  contactId: string;
  timeZone: string;
}) {
  const { actions } = data;
  const openOwed = moneyTotals(actions.openOwed);
  const overdueOwed = moneyTotals(actions.overdueOwed);
  const showStrip = data.showVisits || (data.showInvoices && data.showMoney);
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
      href: actions.nextVisit?.href ?? actions.visitsHref ?? null,
    });
  }
  if (data.showInvoices && data.showMoney) {
    cells.push(
      {
        label: "Open invoices",
        value: `${actions.openInvoiceCount} open`,
        detail: openDetail,
        href: actions.invoicesHref ?? null,
      },
      {
        label: "Overdue amount",
        value: actions.overdueCount ? overdueOwed : "Nothing overdue",
        detail: overdueDetail,
        href: actions.invoicesHref ?? null,
      },
    );
  }

  const filters = contactWithPersonLabels(data.showMoney);
  const isEmptyPerson = data.allTotal === 0;
  const isEmptyFilter = !isEmptyPerson && data.entries.length === 0;

  return (
    <div className="mb-4 grid gap-4">
      {showStrip ? <ActionStrip cells={cells} /> : null}
      <section id="with-this-person" aria-labelledby="with-this-person-heading" className="min-w-0">
        <Card>
          <CardHeader
            title={
              <span id="with-this-person-heading">
                {contactWithPersonCopy.heading(data.total)}
              </span>
            }
            icon={<History className="size-4" aria-hidden />}
            description={contactWithPersonCopy.description}
          />
          <div className="border-t border-hairline px-4 py-3">
            <ViewSwitcher
              label={contactWithPersonCopy.filterLabel}
              items={filters.map((item) => ({
                value: item.key,
                label: item.label,
                href: contactWithPersonHref(contactId, { filter: item.key }),
                isActive: item.key === data.filter,
              }))}
            />
          </div>
          <CardBody flush className="border-t border-hairline">
            {isEmptyPerson ? (
              <div className="p-4">
                <EmptyState
                  compact
                  icon={History}
                  title={contactWithPersonCopy.empty}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      href={`/contacts/${contactId}#contact-note`}
                      className="touch-target min-h-11"
                    >
                      {contactWithPersonCopy.addNote}
                    </Button>
                  }
                />
              </div>
            ) : isEmptyFilter ? (
              <div className="p-4">
                <p className="text-sm text-muted">{contactWithPersonCopy.filterEmpty}</p>
                <Link
                  href={contactWithPersonHref(contactId)}
                  className="touch-target mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                >
                  Show all
                </Link>
              </div>
            ) : (
              <>
                <ul aria-label={`${contactWithPersonCopy.title}, newest first`}>
                  {data.entries.map((entry) => (
                    <li
                      key={entry.key}
                      className="relative after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-hairline last:after:hidden"
                    >
                      <EventRow entry={entry} timeZone={timeZone} showMoney={data.showMoney} />
                    </li>
                  ))}
                </ul>
                {data.hasMore ? (
                  <div className="border-t border-hairline px-4 py-1">
                    <Link
                      href={contactWithPersonHref(contactId, {
                        filter: data.filter,
                        page: data.page + 1,
                      })}
                      className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                    >
                      {contactWithPersonCopy.showMore}
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
