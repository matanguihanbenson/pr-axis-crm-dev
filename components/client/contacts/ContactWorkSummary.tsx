import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  ListChecks,
  ReceiptText,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { ContactWorkSummary as ContactWorkData } from "@/lib/db/contact-work";
import { CONTACT_WORK_EMPTY } from "@/lib/db/contact-work";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { quoteTotalWords } from "@/lib/quotes-words";

function countWords(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function WorkPart({
  title,
  icon,
  viewHref,
  summary,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  viewHref: string | null;
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
          <span aria-hidden className="shrink-0 text-muted">{icon}</span>
          {title}
        </h3>
        {viewHref ? (
          <Link
            href={viewHref}
            className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent underline-offset-2 hover:underline"
          >
            View all
          </Link>
        ) : null}
      </div>
      {summary ? <div className="mb-1 space-y-0.5 text-xs tabular-nums text-muted">{summary}</div> : null}
      {children}
    </section>
  );
}

function WorkRow({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
    >
      <span className="min-w-0">{children}</span>
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

function EmptyLine({ children }: { children: string }) {
  return <p className="py-2 text-sm text-muted">{children}</p>;
}

export function ContactWorkSummary({
  summary,
  contactId,
  currency = null,
  showQuotes = true,
  showVisits = true,
  showTasks = true,
}: {
  summary: ContactWorkData;
  contactId: string;
  currency?: string | null;
  showQuotes?: boolean;
  showVisits?: boolean;
  showTasks?: boolean;
}) {
  if (!showQuotes && !showVisits && !showTasks) return null;
  const invoiceCurrency = summary.invoices.currency ?? currency;
  const quoteHref = `/quotes?contact=${contactId}`;
  const invoiceHref = `/invoices?contact=${contactId}`;
  const visitHref = `/visits?contact=${contactId}`;
  const taskHref = `/tasks?person=${contactId}`;

  return (
    <section aria-labelledby="contact-work-heading" className="mt-4 min-w-0">
      <Card>
        <CardHeader
          title={<span id="contact-work-heading">Work with this contact</span>}
          icon={<BriefcaseBusiness className="size-4" aria-hidden />}
          description="Quotes, invoices, upcoming visits and open tasks for this person."
        />
        <CardBody className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-5 border-t border-hairline md:grid-cols-2">
          {showQuotes ? (
            <WorkPart
              title="Quotes"
              icon={<FileText className="size-4" aria-hidden />}
              viewHref={quoteHref}
              summary={summary.quotes.count > 0 ? countWords(summary.quotes.count, "quote", "quotes") : null}
            >
              {summary.quotes.rows.length === 0 ? (
                <EmptyLine>{CONTACT_WORK_EMPTY.quotes}</EmptyLine>
              ) : (
                <ul className="divide-y divide-hairline">
                  {summary.quotes.rows.map((quote) => (
                    <li key={quote.id}>
                      <WorkRow href={quote.href}>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium tabular-nums text-ink">{quote.number}</span>
                          <Badge tone={quote.tone}>{quote.statusWords}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs text-muted wrap-anywhere">
                          {quote.title} · {quoteTotalWords(quote.totalCents, currency)} · {quote.dateLabel}
                        </span>
                      </WorkRow>
                    </li>
                  ))}
                </ul>
              )}
            </WorkPart>
          ) : null}

          {showQuotes ? (
            <WorkPart
              title="Invoices"
              icon={<ReceiptText className="size-4" aria-hidden />}
              viewHref={invoiceHref}
              summary={
                summary.invoices.count > 0 ? (
                  <>
                    <p className="text-sm font-medium text-ink">
                      {countWords(summary.invoices.count, "invoice", "invoices")}
                    </p>
                    <p className="flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>Total billed: {invoiceTotalWords(summary.invoices.totalBilledCents, invoiceCurrency)}</span>
                      <span>Still due: {invoiceTotalWords(summary.invoices.totalDueCents, invoiceCurrency)}</span>
                    </p>
                  </>
                ) : null
              }
            >
              {summary.invoices.rows.length === 0 ? (
                <EmptyLine>{CONTACT_WORK_EMPTY.invoices}</EmptyLine>
              ) : (
                <ul className="divide-y divide-hairline">
                  {summary.invoices.rows.map((invoice) => (
                    <li key={invoice.id}>
                      <WorkRow href={invoice.href}>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium tabular-nums text-ink">{invoice.number}</span>
                          <Badge tone={invoice.tone}>{invoice.stateWords}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted wrap-anywhere">
                          {invoiceTotalWords(invoice.totalCents, invoice.currency)} total
                          {invoice.owedCents > 0
                            ? ` · ${invoiceTotalWords(invoice.owedCents, invoice.currency)} due`
                            : ""}
                        </span>
                      </WorkRow>
                    </li>
                  ))}
                </ul>
              )}
            </WorkPart>
          ) : null}

          {showVisits ? (
            <WorkPart
              title="Upcoming visits"
              icon={<CalendarDays className="size-4" aria-hidden />}
              viewHref={visitHref}
            >
              {summary.visits.length === 0 ? (
                <EmptyLine>{CONTACT_WORK_EMPTY.visits}</EmptyLine>
              ) : (
                <ul className="divide-y divide-hairline">
                  {summary.visits.map((visit) => (
                    <li key={visit.id}>
                      <WorkRow href={visit.href}>
                        <span className="block font-medium tabular-nums text-ink">
                          {visit.day}, {visit.time}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted wrap-anywhere">
                          {visit.serviceName}
                        </span>
                      </WorkRow>
                    </li>
                  ))}
                </ul>
              )}
            </WorkPart>
          ) : null}

          {showTasks ? (
            <WorkPart
              title="Open tasks"
              icon={<ListChecks className="size-4" aria-hidden />}
              viewHref={taskHref}
              summary={summary.tasks.count > 0 ? countWords(summary.tasks.count, "open task", "open tasks") : null}
            >
              {summary.tasks.rows.length === 0 ? (
                <EmptyLine>{CONTACT_WORK_EMPTY.tasks}</EmptyLine>
              ) : (
                <ul className="divide-y divide-hairline">
                  {summary.tasks.rows.map((task) => (
                    <li key={task.id}>
                      <WorkRow href={task.href}>
                        <span className="block font-medium text-ink wrap-anywhere">{task.title}</span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted">{task.dueWords}</span>
                      </WorkRow>
                    </li>
                  ))}
                </ul>
              )}
            </WorkPart>
          ) : null}
        </CardBody>
      </Card>
    </section>
  );
}
