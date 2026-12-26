import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  History,
  ListChecks,
  Wallet,
} from "lucide-react";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import {
  COMPANY_OVERVIEW_EMPTY,
  type CompanyOverview,
} from "@/lib/db/company-overview";
import { COMPANY_MONEY, lastSpokeWords, oldestLateWords } from "@/lib/company-money";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDateTime } from "@/lib/utils/format";

function countWords(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function EmptyLine({ children }: { children: string }) {
  return <p className="text-sm text-muted">{children}</p>;
}

function WorkRow({ href, children }: { href: string; children: React.ReactNode }) {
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

export function CompanyOverviewCards({
  overview,
  timeZone,
  showActivity,
  now,
}: {
  overview: CompanyOverview;
  timeZone: string;
  showActivity: boolean;
  now: Date;
}) {
  const { money, visits, tasks, activity } = overview;
  const currency = money.currency;

  return (
    <section aria-label="Company overview" className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader
          title={COMPANY_MONEY.title}
          icon={<Wallet className="size-4" aria-hidden />}
          description={COMPANY_MONEY.description}
          action={
            <Link
              href="/invoices"
              className="inline-flex min-h-11 items-center text-xs text-accent hover:underline"
            >
              Open invoices
            </Link>
          }
        />
        <CardBody className="border-t border-hairline">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {money.quoteCount > 0 ? (
              <Stat
                label={COMPANY_MONEY.openQuotes}
                value={`${countWords(money.quoteCount, "quote", "quotes")} · ${invoiceMoneyWords(money.quoteValueCents, currency)}`}
              />
            ) : (
              <div className="min-w-0">
                <dt className="text-xs text-muted">{COMPANY_MONEY.openQuotes}</dt>
                <dd className="mt-0.5">
                  <EmptyLine>{COMPANY_OVERVIEW_EMPTY.quotes}</EmptyLine>
                </dd>
              </div>
            )}
            {money.unpaidInvoiceCount > 0 ? (
              <Stat
                label={COMPANY_MONEY.stillOwed}
                value={`${countWords(money.unpaidInvoiceCount, "invoice", "invoices")} · ${invoiceMoneyWords(money.unpaidInvoiceCents, currency)}`}
              />
            ) : (
              <div className="min-w-0">
                <dt className="text-xs text-muted">{COMPANY_MONEY.stillOwed}</dt>
                <dd className="mt-0.5">
                  <EmptyLine>{COMPANY_MONEY.nothingOwed}</EmptyLine>
                </dd>
              </div>
            )}
            <div className="min-w-0">
              <dt className="text-xs text-muted">{COMPANY_MONEY.oldestLate}</dt>
              <dd className="mt-0.5 text-sm tabular-nums text-ink wrap-anywhere">
                {oldestLateWords(money.oldestLateDays)}
              </dd>
            </div>
            {money.paidThisYearCents > 0 ? (
              <Stat
                label={COMPANY_MONEY.paidThisYear}
                value={invoiceMoneyWords(money.paidThisYearCents, currency)}
              />
            ) : (
              <div className="min-w-0">
                <dt className="text-xs text-muted">{COMPANY_MONEY.paidThisYear}</dt>
                <dd className="mt-0.5">
                  <EmptyLine>{COMPANY_MONEY.noPayment}</EmptyLine>
                </dd>
              </div>
            )}
          </dl>
          <p className="mt-4 border-t border-hairline pt-3 text-sm text-muted wrap-anywhere">
            {lastSpokeWords(overview.lastActivityAt, now)}
          </p>
        </CardBody>
      </Card>

      <Card className={showActivity ? undefined : "lg:col-span-2"}>
        <CardHeader
          title="Work"
          icon={<BriefcaseBusiness className="size-4" aria-hidden />}
          description="Upcoming visits and open tasks for people at this company."
        />
        <CardBody className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-5 border-t border-hairline md:grid-cols-2">
          <section className="min-w-0">
            <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
              <CalendarDays aria-hidden className="size-4 shrink-0 text-muted" />
              Upcoming visits
            </h3>
            {visits.length === 0 ? (
              <div className="py-2">
                <EmptyLine>{COMPANY_OVERVIEW_EMPTY.visits}</EmptyLine>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {visits.map((visit) => (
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
          </section>

          <section className="min-w-0">
            <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
              <ListChecks aria-hidden className="size-4 shrink-0 text-muted" />
              Open tasks
            </h3>
            {tasks.length === 0 ? (
              <div className="py-2">
                <EmptyLine>{COMPANY_OVERVIEW_EMPTY.tasks}</EmptyLine>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {tasks.map((task) => (
                  <li key={task.id}>
                    <WorkRow href={task.href}>
                      <span className="block font-medium text-ink wrap-anywhere">{task.title}</span>
                      <span className="mt-0.5 block text-xs tabular-nums text-muted">
                        {task.dueWords} · {task.dueLabel}
                      </span>
                    </WorkRow>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardBody>
      </Card>

      {showActivity ? (
        <Card>
          <CardHeader
            title="Activity"
            icon={<History className="size-4" aria-hidden />}
            description="The last changes written to the company activity log."
            action={
              <Link
                href="/activity"
                className="inline-flex min-h-11 items-center text-xs text-accent hover:underline"
              >
                Open activity log
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {activity.length === 0 ? (
              <EmptyLine>{COMPANY_OVERVIEW_EMPTY.activity}</EmptyLine>
            ) : (
              <ul className="divide-y divide-hairline">
                {activity.map((entry) => (
                  <li key={entry.id} className="py-2 text-sm">
                    <p className="text-ink wrap-anywhere">{entry.sentence}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted">
                      {formatDateTime(entry.at, timeZone)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
    </section>
  );
}
