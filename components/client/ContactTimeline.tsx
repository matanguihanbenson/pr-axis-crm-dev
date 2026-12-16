import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  ExternalLink,
  History,
  Mail,
  ReceiptText,
  StickyNote,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  CONTACT_TIMELINE_EMPTY,
  CONTACT_TIMELINE_MAX_PAGE,
  type ContactTimelineData,
  type ContactTimelineEntry,
  type ContactTimelineKind,
  type ContactTimelineMoney,
} from "@/lib/db/contact-timeline";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDateTime } from "@/lib/utils/format";

const TIMELINE_ICONS: Record<ContactTimelineKind, LucideIcon> = {
  note: StickyNote,
  visit: CalendarDays,
  invoice: ReceiptText,
  email: Mail,
  deal: BriefcaseBusiness,
  pipeline: TrendingUp,
};

function moneyTotals(rows: ContactTimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

function entryDateWords(entry: ContactTimelineEntry, timeZone: string): string {
  return formatDateTime(entry.at, timeZone);
}

function StripCell({
  label,
  value,
  detail,
  href,
}: {
  label: string;
  value: string;
  detail: string | null;
  href: string | null;
}) {
  const body = (
    <>
      <span className="block text-xs text-muted">{label}</span>
      <span className="mt-0.5 block text-sm font-semibold tabular-nums wrap-anywhere text-ink">
        {value}
      </span>
      {detail ? <span className="mt-0.5 block text-xs wrap-anywhere text-muted">{detail}</span> : null}
    </>
  );
  return (
    <div className="min-w-0 sm:border-l sm:border-hairline sm:pl-4 sm:first:border-l-0 sm:first:pl-0">
      {href ? (
        <Link
          href={href}
          className="flex min-h-11 flex-col justify-center rounded-sm py-1 hover:text-accent"
        >
          {body}
        </Link>
      ) : (
        <div className="flex min-h-11 flex-col justify-center py-1">{body}</div>
      )}
    </div>
  );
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
  const showMoreHref =
    data.hasMore && data.page < CONTACT_TIMELINE_MAX_PAGE
      ? `${baseHref}?tl=${data.page + 1}#timeline`
      : null;

  return (
    <div className="mb-4 grid gap-4">
      {showStrip ? (
        <Card>
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {data.showVisits ? (
              <StripCell
                label="Next visit"
                value={actions.nextVisit ? actions.nextVisit.until : "No visit booked"}
                detail={actions.nextVisit ? nextVisitDetail : "No upcoming visit"}
                href={actions.nextVisit?.href ?? actions.visitsHref}
              />
            ) : null}
            {data.showInvoices ? (
              <>
                <StripCell
                  label="Open invoices"
                  value={`${actions.openInvoiceCount} open`}
                  detail={openDetail}
                  href={actions.invoicesHref}
                />
                <StripCell
                  label="Overdue amount"
                  value={actions.overdueCount ? overdueOwed : "Nothing overdue"}
                  detail={overdueDetail}
                  href={actions.invoicesHref}
                />
              </>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      <div id="timeline" className="min-w-0 scroll-mt-4">
        <Card>
          <CardHeader
            title="Timeline"
            icon={<History className="size-4" aria-hidden />}
            description="Notes, visits, invoices, emails and deals, newest first."
          />
          <CardBody flush className="border-t border-hairline">
            {data.entries.length === 0 ? (
              <div className="p-4">
                <EmptyState compact icon={History} title={CONTACT_TIMELINE_EMPTY} />
              </div>
            ) : (
              <>
                <ol className="divide-y divide-hairline">
                  {data.entries.map((entry) => {
                    const Icon = TIMELINE_ICONS[entry.kind];
                    return (
                      <li key={entry.key} className="flex items-start gap-3 px-4 py-2">
                        <span
                          className={`mt-2 flex size-7 shrink-0 items-center justify-center rounded-full border ${
                            entry.failed
                              ? "border-danger/30 bg-danger/5 text-danger"
                              : "border-hairline bg-surface text-muted"
                          }`}
                        >
                          <Icon className="size-3.5" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link
                              href={entry.href}
                              prefetch={false}
                              className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium text-ink hover:text-accent"
                            >
                              <span className="wrap-anywhere">{entry.title}</span>
                              <ArrowRight aria-hidden className="size-3.5 shrink-0" />
                            </Link>
                            {entry.state ? <Badge tone={entry.tone}>{entry.state}</Badge> : null}
                            <time
                              dateTime={entry.at}
                              className="ml-auto shrink-0 text-[0.6875rem] tabular-nums text-muted"
                            >
                              {entryDateWords(entry, timeZone)}
                            </time>
                          </div>
                          {entry.detail ? (
                            <p className="-mt-1 text-xs wrap-anywhere text-muted">{entry.detail}</p>
                          ) : null}
                          {entry.secondaryHref ? (
                            <Link
                              href={entry.secondaryHref.href}
                              prefetch={false}
                              className="inline-flex min-h-11 items-center gap-1 text-xs text-accent hover:underline"
                            >
                              {entry.secondaryHref.label}
                              <ExternalLink aria-hidden className="size-3" />
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {showMoreHref ? (
                  <nav aria-label="Timeline pagination" className="border-t border-hairline px-4 py-1">
                    <Link
                      href={showMoreHref}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center text-sm text-accent hover:underline"
                    >
                      Show more
                    </Link>
                  </nav>
                ) : null}
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
