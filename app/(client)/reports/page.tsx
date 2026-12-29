import type { Metadata } from "next";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChartColumn,
  FileText,
  ReceiptText,
  Users,
  Wallet,
  Wrench,
  BellRing,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { MoneySummaryCard } from "@/components/client/reports/MoneySummaryCard";
import { ComingUpCard } from "@/components/client/reports/ComingUpCard";
import { getReportsComingUp } from "@/lib/db/reports-coming-up";
import { ReportTimeTab } from "@/components/client/reports/ReportTimeTab";
import { TimeByClientCard } from "@/components/client/reports/TimeByClientCard";
import { ClientWorthCard } from "@/components/client/reports/ClientWorthCard";
import { getClientWorth } from "@/lib/db/client-worth";
import { TaxSetAsideCard } from "@/components/client/reports/TaxSetAsideCard";
import { PayLateTable } from "@/components/client/reports/PayLateTable";
import { TopClientsCard } from "@/components/client/reports/TopClientsCard";
import { buildPayLate } from "@/lib/pay-late";
import { buildTopClients, topClientsWhen } from "@/lib/top-clients";
import { readRangePayments } from "@/lib/db/range-payments";
import { OwedReminderButton } from "@/components/client/reports/OwedReminderButton";
import { readOwedReminderTargets } from "@/lib/db/owed-reminders";
import { OWED_REMINDER, owedBandTargets, type OwedReminderMap } from "@/lib/owed-reminders";
import { LEAD_SOURCE_REPORTS_LINK } from "@/lib/lead-source-summary";
import { MonthPageCard } from "@/components/client/reports/MonthPageCard";
import { YearPageCard } from "@/components/client/reports/YearPageCard";
import { ExpenseCategoriesCard } from "@/components/client/reports/ExpenseCategoriesCard";
import { SpendingView } from "@/components/client/reports/SpendingView";
import { SPENDING, buildSpending, isSpendingStretch } from "@/lib/report-spending";
import { listExpenseMonthTotals } from "@/lib/db/expenses";
import { getExpenseCategories } from "@/lib/db/report-expense-categories";
import {
  REPORT_EXPENSE_CATEGORIES_DAYS,
} from "@/lib/report-expense-categories";
import { readReceivedByQuarter, readReceivedCents, readTaxPercent } from "@/lib/db/tax-set-aside";
import { TAX_QUARTERS, TAX_SET_ASIDE_DAYS, taxQuarterOf } from "@/lib/tax-set-aside";
import { taxPackYearFor } from "@/lib/tax-pack";
import { CLIENT_WORTH_DAYS } from "@/lib/client-worth";
import { getTimeByClient } from "@/lib/db/reports-time-clients";
import { TIME_BY_CLIENT_DAYS } from "@/lib/report-time-clients";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { requireModuleEnabled } from "@/lib/auth/modules";

import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { featureKey } from "@/lib/modules";
import { can, canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
import { QuoteFollowUpButton } from "@/components/client/quotes/QuoteFollowUpButton";
import { getCustomerInvoiceReminderMode } from "@/lib/db/customer-invoice-reminders";
import { getOpenChase, type OpenChaseData } from "@/lib/db/open-chase";
import { otherCurrencyLine } from "@/lib/follow-up-nudges";
import { chaseCountHeading, REPORT_CHASE } from "@/lib/report-chase";
import {
  averageLateWords,
  daysLateWords,
  invoiceCountWords,
  owedAgeHref,
  owedAgeOldestWords,
  REPORT_OWED,
  REPORT_OWED_AGE,
  type OwedBandKey,
} from "@/lib/report-owed";
import {
  getReportOwed,
  getReportOwedAge,
  OWED_MAX_ROWS,
  OWED_PAGE_SIZE,
  getOldestOwedInvoice,
  type OldestOwedInvoice,
  type ReportOwedAge,
  type ReportOwedData,
} from "@/lib/db/reports-owed";
import { getReportTime } from "@/lib/db/reports-time";
import { addDays, dateInZone } from "@/lib/booking";
import { getReportMoney } from "@/lib/db/reports-money";
import { getYearMonths } from "@/lib/db/year-months";
import { YearMonthsCard } from "@/components/client/reports/YearMonthsCard";
import { buildYearMonths } from "@/lib/year-months";
import {
  getReportClients,
  getReports,
  moneyReportLine,
  rangeDates,
  reportRange,
  REPORT_EMPTY,
  REPORT_RANGES,
  type ReportData,
} from "@/lib/db/reports";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import {
  clientCapLine,
  clientShareLine,
  REPORT_CLIENT_EMPTY,
  type ReportClientsData,
} from "@/lib/report-clients";
import {
  parseReportRangeSlug,
  reportInvoicesHref,
  reportKeyForSlug,
  reportPipelineHref,
  reportRangeTitle,
  reportSlugForKey,
  reportVisitsHref,
  type ReportRangeSlug,
} from "@/lib/report-links";
import {
  reportMoneyExpensesHref,
  reportMoneyPaymentsHref,
  reportMoneyTitle,
  type ReportMoneyTotals,
  reportMoneyRefundedWhen,
} from "@/lib/report-money";
import {
  keptCents,
  keptCompareWords,
  overspentWords,
  REPORT_KEPT,
} from "@/lib/report-kept";
import { getKeptLastMonth } from "@/lib/db/reports-kept";
import {
  incomeInvoiceWords,
  incomeOthersWords,
  incomeShareWords,
  otherCurrencyWords,
  REPORT_INCOME,
} from "@/lib/report-income";
import {
  quoteWaitingWords,
  quoteWinWords,
  REPORT_QUOTE_WIN,
} from "@/lib/report-quotes";
import { REPORT_TIME_COPY, reportTimeLimit, reportTimeRange } from "@/lib/report-time";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports" };

const rangeKey = z
  .enum(["this_month", "last_month", "this_quarter", "this_year"])
  .catch("this_month");

function money(cents: number, currency: string | null): string {
  return invoiceMoneyWords(cents, currency);
}

function dealCountWords(count: number, word: "won" | "lost"): string {
  if (count === 0) return `No deal ${word}`;
  return count === 1 ? `1 deal ${word}` : `${count} deals ${word}`;
}

function openCountWords(count: number): string {
  if (count === 0) return "No open deal";
  return count === 1 ? "1 open deal" : `${count} open deals`;
}

function acceptedCountWords(count: number): string {
  if (count === 0) return "No accepted quote";
  return count === 1 ? "1 accepted quote" : `${count} accepted quotes`;
}

function ReportActionLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="touch-target inline-flex items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
    >
      {children}
    </Link>
  );
}

function MoneyInCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  const { moneyIn, currency } = data;
  return (
    <Card>
      <CardHeader
        title="Money in by month"
        icon={<Wallet className="size-4" aria-hidden />}
        description="Payments received in this range, month by month. The range total is in Money this month."
      />
      <CardBody className="border-t border-hairline">
        {moneyIn.totalCents === 0 ? (
          <EmptyState compact icon={ChartColumn} title={REPORT_EMPTY.moneyIn} />
        ) : (
          <ComparisonBars
            label="Money in by month"
            rows={moneyIn.months.map((month) => ({
              key: month.key,
              label: month.label,
              count: month.amountCents,
            }))}
            formatValue={(cents) => money(cents, currency)}
          />
        )}
        <div className="mt-4 border-t border-hairline pt-2">
          <ReportActionLink href={reportInvoicesHref(rangeSlug, "payments")}>
            View payments
          </ReportActionLink>
        </div>
      </CardBody>
    </Card>
  );
}

function KeptCard({
  data,
  moneyRows,
  lastMonthKept,
  showCompare,
}: {
  data: ReportData;
  moneyRows: ReportMoneyTotals[];
  lastMonthKept: number | null;
  showCompare: boolean;
}) {
  const { currency } = data;
  const inCents = data.moneyIn.totalCents;
  const outCents = moneyRows.find((row) => row.currency === currency)?.outCents ?? 0;
  const kept = keptCents(inCents, outCents);
  const empty = !currency || (inCents === 0 && outCents === 0);
  const overspent = overspentWords(inCents, outCents, currency);
  const compare = showCompare ? keptCompareWords(kept, lastMonthKept, currency) : null;
  return (
    <Card>
      <CardHeader
        title={REPORT_KEPT.title}
        icon={<Wallet className="size-4" aria-hidden />}
        description={REPORT_KEPT.description}
      />
      <CardBody className="border-t border-hairline">
        {empty ? (
          <EmptyState
            compact
            icon={Wallet}
            title={currency ? REPORT_KEPT.empty : REPORT_KEPT.noCurrency}
          />
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Stat label={REPORT_KEPT.moneyIn} value={money(inCents, currency)} />
              <Stat label={REPORT_KEPT.moneyOut} value={money(outCents, currency)} />
              <Stat label={REPORT_KEPT.kept} value={money(kept, currency)} />
            </dl>
            {overspent ? <p className="mt-3 text-sm text-ink">{overspent}</p> : null}
            {compare ? <p className="mt-1 text-sm tabular-nums text-muted">{compare}</p> : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function StillOwedCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  const { stillOwed, currency } = data;
  const unpaidHref = reportInvoicesHref(rangeSlug, "unpaid");
  const buckets = [
    {
      key: "not-due",
      label: "Not yet due",
      count: stillOwed.notYetDueCount,
      cents: stillOwed.notYetDueCents,
    },
    {
      key: "late-1-30",
      label: "1 to 30 days late",
      count: stillOwed.late1To30Count,
      cents: stillOwed.late1To30Cents,
    },
    {
      key: "late-over-30",
      label: "More than 30 days late",
      count: stillOwed.lateOver30Count,
      cents: stillOwed.lateOver30Cents,
    },
  ];
  return (
    <Card>
      <CardHeader
        title="Still owed"
        icon={<ReceiptText className="size-4" aria-hidden />}
        description="Sent invoices with a balance, as of today."
        action={
          <strong className="text-lg tabular-nums text-ink">
            {money(stillOwed.totalCents, currency)}
          </strong>
        }
      />
      <CardBody className="border-t border-hairline">
        <ul className="divide-y divide-hairline">
          {buckets.map((bucket) => (
            <li key={bucket.key}>
              <Link
                href={unpaidHref}
                className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="min-w-0 text-ink">
                  <span className="block font-medium">{bucket.label}</span>
                  <span className="block text-xs text-muted">
                    {bucket.count === 0
                      ? "No invoice"
                      : bucket.count === 1
                        ? "1 invoice"
                        : `${bucket.count} invoices`}
                  </span>
                </span>
                <span className="shrink-0 text-right font-medium tabular-nums text-ink">
                  {money(bucket.cents, currency)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {stillOwed.totalCents === 0 ? (
          <div className="mt-4">
            <EmptyState compact icon={ReceiptText} title={REPORT_EMPTY.stillOwed} />
          </div>
        ) : null}
        <div className="mt-4 border-t border-hairline pt-2">
          <ReportActionLink href={unpaidHref}>View unpaid invoices</ReportActionLink>
        </div>
      </CardBody>
    </Card>
  );
}

function OwedByAgeCard({ data, currency }: { data: ReportOwedAge; currency: string | null }) {
  return (
    <Card>
      <CardHeader
        title={REPORT_OWED_AGE.title}
        icon={<ReceiptText className="size-4" aria-hidden />}
        description={REPORT_OWED_AGE.description}
        action={
          <strong className="text-lg tabular-nums text-ink">
            {money(data.owedCents, currency)}
          </strong>
        }
      />
      <CardBody className="border-t border-hairline">
        {data.count === 0 ? (
          <EmptyState compact icon={ReceiptText} title={REPORT_OWED_AGE.none} />
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {data.bands.map((band) => (
                <li key={band.key}>
                  <Link
                    href={owedAgeHref(band.key)}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span className="min-w-0 text-ink">
                      <span className="block font-medium">{band.label}</span>
                      <span className="block text-xs text-muted">
                        {invoiceCountWords(band.count)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right font-medium tabular-nums text-ink">
                      {money(band.owedCents, currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">
              {owedAgeOldestWords(data.oldestDaysLate)}
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function ChaseCard({
  data,
  canWrite,
  canRemind,
  today,
  timeZone,
}: {
  data: OpenChaseData;
  canWrite: boolean;
  canRemind: boolean;
  today: string;
  timeZone: string;
}) {
  const nothing = data.invoiceCount === 0 && data.quoteCount === 0;
  const otherLine = otherCurrencyLine(data.otherCurrencies);
  return (
    <Card>
      <CardHeader
        title={REPORT_CHASE.title}
        icon={<BellRing className="size-4" aria-hidden />}
        description={REPORT_CHASE.description}
      />
      <CardBody className="border-t border-hairline">
        {nothing ? (
          <EmptyState compact icon={BellRing} title={REPORT_CHASE.empty} />
        ) : (
          <div className="space-y-4">
            <section>
              <h3 className="text-sm font-medium text-ink">
                {chaseCountHeading(REPORT_CHASE.lateInvoices, data.invoiceCount)}
              </h3>
              {data.invoices.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{REPORT_CHASE.emptyInvoices}</p>
              ) : (
                <ul className="mt-1 divide-y divide-hairline">
                  {data.invoices.map((invoice) => (
                    <li key={invoice.id} className="py-2">
                      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
                        <span className="min-w-0">
                          <Link
                            href={`/invoices/${invoice.id}`}
                            className="block min-h-11 truncate text-sm font-medium text-ink underline-offset-2 hover:underline"
                          >
                            {invoice.client ?? "No client"} · {invoice.number}
                          </Link>
                          <span className="block text-xs tabular-nums text-muted">
                            {money(invoice.owedCents, invoice.currency)} ·{" "}
                            {daysLateWords(invoice.daysLate)}
                          </span>
                        </span>
                        <InvoiceReminderSendButton
                          invoiceId={invoice.id}
                          canWrite={canWrite}
                          canRemind={canRemind}
                          contactId={invoice.contactId}
                          contactEmail={invoice.contactEmail}
                          currency={invoice.currency}
                          owedCents={invoice.owedCents}
                          timeZone={timeZone}
                          variant="row"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="border-t border-hairline pt-4">
              <h3 className="text-sm font-medium text-ink">
                {chaseCountHeading(REPORT_CHASE.quietQuotes, data.quoteCount)}
              </h3>
              {data.quotes.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{REPORT_CHASE.emptyQuotes}</p>
              ) : (
                <ul className="mt-1 divide-y divide-hairline">
                  {data.quotes.map((quote) => (
                    <li key={quote.id} className="py-2">
                      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
                        <span className="min-w-0">
                          <Link
                            href={`/quotes/${quote.id}`}
                            className="block min-h-11 truncate text-sm font-medium text-ink underline-offset-2 hover:underline"
                          >
                            {quote.client ?? "No client"} · {quote.number}
                          </Link>
                          <span className="block text-xs tabular-nums text-muted">
                            {quote.amountWords} · {quote.waitWords}
                          </span>
                        </span>
                        <QuoteFollowUpButton
                          quoteId={quote.id}
                          variant="row"
                          number={quote.number}
                          contactEmail={quote.contactEmail}
                          lastChasedAt={quote.lastChasedAt}
                          canRemind={canRemind}
                          today={today}
                          timeZone={timeZone}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        {otherLine ? <p className="mt-3 text-xs text-muted">{otherLine}</p> : null}
      </CardBody>
    </Card>
  );
}

function QuoteWinCard({ data }: { data: ReportData }) {
  const { quoteWin, currency } = data;
  return (
    <Card>
      <CardHeader
        title={REPORT_QUOTE_WIN.title}
        icon={<FileText className="size-4" aria-hidden />}
        description={REPORT_QUOTE_WIN.description}
      />
      <CardBody className="border-t border-hairline">
        {quoteWin.sentCount === 0 ? (
          <EmptyState compact icon={FileText} title={REPORT_QUOTE_WIN.empty} />
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Stat label={REPORT_QUOTE_WIN.sent} value={quoteWin.sentCount.toLocaleString("en-US")} />
              <Stat
                label={REPORT_QUOTE_WIN.accepted}
                value={quoteWin.acceptedCount.toLocaleString("en-US")}
              />
            </dl>
            <p className="mt-4 text-sm font-medium tabular-nums text-ink">
              {quoteWinWords(quoteWin.acceptedCount, quoteWin.sentCount)}
            </p>
            <p className="mt-1 text-sm tabular-nums text-muted">
              {quoteWin.waitingCount === 0
                ? REPORT_QUOTE_WIN.noWaiting
                : quoteWaitingWords(quoteWin.waitingCents, quoteWin.waitingCount, currency)}
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function QuotesAndMoneyCard({ data }: { data: ReportData }) {
  const { quotes, collected, currency } = data;
  return (
    <Card>
      <CardHeader
        title="Quotes and money"
        icon={<FileText className="size-4" aria-hidden />}
        description="The average and total accepted value, and money collected in this range."
      />
      <CardBody className="border-t border-hairline">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat
            label="Average accepted value"
            value={
              quotes.averageAcceptedCents === null ? (
                <span className="text-sm font-normal text-muted">
                  {REPORT_EMPTY.acceptedQuotes}
                </span>
              ) : (
                money(quotes.averageAcceptedCents, currency)
              )
            }
          />
          <Stat
            label="Total accepted value"
            value={
              <>
                {money(quotes.acceptedValueCents, currency)}
                <p className="mt-1 text-xs font-normal text-muted">
                  {acceptedCountWords(data.quoteWin.acceptedCount)}
                </p>
              </>
            }
          />
        </dl>
        <div className="mt-4 border-t border-hairline pt-4">
          <Stat label="Collected this range" value={money(collected.totalCents, currency)} />
        </div>
      </CardBody>
    </Card>
  );
}

function VisitsCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  const { visits, currency } = data;
  return (
    <Card>
      <CardHeader
        title="Visits"
        icon={<CalendarDays className="size-4" aria-hidden />}
        description="Completed visits in this range, valued at the price saved on each visit."
      />
      <CardBody className="border-t border-hairline">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat
            label="Completed visits"
            value={visits.completedCount.toLocaleString("en-US")}
          />
          <Stat label="Booking value" value={money(visits.bookingValueCents, currency)} />
        </dl>
        {visits.completedCount === 0 ? (
          <div className="mt-4">
            <EmptyState compact icon={CalendarDays} title={REPORT_EMPTY.visits} />
          </div>
        ) : null}
        <div className="mt-4 border-t border-hairline pt-2">
          <ReportActionLink href={reportVisitsHref(rangeSlug)}>View visits</ReportActionLink>
        </div>
      </CardBody>
    </Card>
  );
}

function DealsCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  const { deals, currency } = data;
  return (
    <Card>
      <CardHeader
        title="Deals"
        icon={<BriefcaseBusiness className="size-4" aria-hidden />}
        description="Won and lost in this range, and open pipeline at the end of the range."
      />
      <CardBody className="border-t border-hairline">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat
            label="Won"
            value={
              <>
                {money(deals.wonValueCents, currency)}
                <p className="mt-1 text-xs font-normal text-muted">
                  {dealCountWords(deals.wonCount, "won")}
                </p>
              </>
            }
          />
          <Stat
            label="Lost"
            value={
              <>
                {money(deals.lostValueCents, currency)}
                <p className="mt-1 text-xs font-normal text-muted">
                  {dealCountWords(deals.lostCount, "lost")}
                </p>
              </>
            }
          />
          <Stat
            label="Open pipeline"
            value={
              <>
                {money(deals.openValueCents, currency)}
                <p className="mt-1 text-xs font-normal text-muted">
                  {openCountWords(deals.openCount)}
                </p>
              </>
            }
          />
        </dl>
        {deals.wonCount === 0 && deals.lostCount === 0 ? (
          <div className="mt-4">
            <EmptyState compact icon={BriefcaseBusiness} title={REPORT_EMPTY.deals} />
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline pt-2">
          <ReportActionLink href={reportPipelineHref(rangeSlug, "won")}>
            View won deals
          </ReportActionLink>
          <ReportActionLink href={reportPipelineHref(rangeSlug, "lost")}>
            View lost deals
          </ReportActionLink>
        </div>
      </CardBody>
    </Card>
  );
}

function TopServicesCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  return (
    <Card>
      <CardHeader
        title="Top services"
        icon={<Wrench className="size-4" aria-hidden />}
        description="The five services with the most completed visit value in this range."
      />
      <CardBody className="border-t border-hairline">
        {data.topServices.length === 0 ? (
          <EmptyState compact icon={Wrench} title={REPORT_EMPTY.topServices} />
        ) : (
          <ol className="divide-y divide-hairline">
            {data.topServices.map((service) => (
              <li
                key={service.serviceId}
                className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
              >
                <Link
                  href={reportVisitsHref(rangeSlug, service.serviceId)}
                  className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                >
                  {service.name}
                </Link>
                <span className="shrink-0 text-right tabular-nums text-muted">
                  <span className="block text-ink">{money(service.valueCents, data.currency)}</span>
                  <span className="block text-xs">
                    {service.completedCount.toLocaleString("en-US")}{" "}
                    {service.completedCount === 1 ? "visit" : "visits"}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}

function IncomeCard({ data }: { data: ReportData }) {
  const { topClients, topClientIncome, currency } = data;
  return (
    <Card>
      <CardHeader
        title={REPORT_INCOME.title}
        icon={<Users className="size-4" aria-hidden />}
        description={REPORT_INCOME.description}
      />
      <CardBody className="border-t border-hairline">
        {topClients.length === 0 ? (
          <EmptyState compact icon={Users} title={REPORT_INCOME.empty} />
        ) : (
          <>
            <ol className="divide-y divide-hairline">
              {topClients.map((client) => (
                <li
                  key={`${client.kind}-${client.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <Link
                      href={client.href}
                      className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                    >
                      {client.name}
                    </Link>
                    <span className="block text-xs text-muted">
                      {incomeInvoiceWords(client.invoiceCount)} ·{" "}
                      {incomeShareWords(client.amountCents, topClientIncome.totalCents)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-medium tabular-nums text-ink">
                    {money(client.amountCents, currency)}
                  </span>
                </li>
              ))}
            </ol>
            {topClientIncome.othersClientCount > 0 ? (
              <p className="mt-3 border-t border-hairline pt-3 text-xs tabular-nums text-muted">
                {incomeOthersWords(
                  topClientIncome.othersPaidCents,
                  topClientIncome.othersClientCount,
                  currency,
                )}
              </p>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function ClientsTab({
  data,
  currency,
}: {
  data: ReportClientsData;
  currency: string | null;
}) {
  const capLine = clientCapLine(data.rows.length, data.clientCount);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <p className="text-sm text-ink">{clientShareLine(data)}</p>
      <Card>
        <CardHeader
          title="Clients"
          icon={<Users className="size-4" aria-hidden />}
          description="Money paid in the last 12 months, money still owed, and how many invoices each client has. Sorted by money paid, highest first."
        />
        <CardBody className="border-t border-hairline">
          {data.rows.length === 0 ? (
            <p className="text-sm text-muted">{REPORT_CLIENT_EMPTY.table}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    <th scope="col" className="px-1 py-2 text-left font-medium">
                      Client
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-medium">
                      Paid in the last 12 months
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-medium">
                      Still owed
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-medium">
                      Invoices
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.rows.map((client) => (
                    <tr key={client.id}>
                      <td className="px-1 py-2">
                        <Link
                          href={client.href}
                          className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                        >
                          {client.name}
                        </Link>
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-ink">
                        {money(client.paidCents, currency)}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-ink">
                        {money(client.owedCents, currency)}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-muted">
                        {client.invoiceCount.toLocaleString("en-US")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {capLine ? <p className="mt-2 text-xs text-muted">{capLine}</p> : null}
        </CardBody>
      </Card>
      {data.owing.length > 0 ? (
        <Card>
          <CardHeader
            title="Owing money, with nothing paid yet"
            icon={<ReceiptText className="size-4" aria-hidden />}
            description="Clients with no paid invoice in the last 12 months and a balance still owed."
          />
          <CardBody className="border-t border-hairline">
            <ul className="divide-y divide-hairline">
              {data.owing.map((client) => (
                <li
                  key={client.id}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
                >
                  <Link
                    href={client.href}
                    className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                  >
                    {client.name}
                  </Link>
                  <span className="shrink-0 text-right tabular-nums text-ink">
                    {money(client.owedCents, currency)}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

function OwedTab({
  data,
  currency,
  slug,
  limit,
  oldest,
  reminders,
  bandTargets,
  today,
}: {
  data: ReportOwedData;
  currency: string | null;
  slug: ReportRangeSlug;
  limit: number;
  oldest: OldestOwedInvoice | null;
  reminders: OwedReminderMap;
  bandTargets: Partial<Record<OwedBandKey, string>>;
  today: string;
}) {
  const showMoreLimit = Math.min(OWED_MAX_ROWS, limit + OWED_PAGE_SIZE);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <Card>
        <CardHeader
          title="Owed to you"
          icon={<ReceiptText className="size-4" aria-hidden />}
          description="Every sent invoice with a balance, aged by its due date in your business day."
        />
        <CardBody className="border-t border-hairline">
          {data.count === 0 ? (
            <EmptyState
              compact
              icon={ReceiptText}
              title={REPORT_OWED.empty}
            />
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Stat label={REPORT_OWED.total} value={money(data.owedCents, currency)} />
                <Stat
                  label={REPORT_OWED.late}
                  value={
                    <>
                      {money(data.lateCents, currency)}
                      <p className="mt-1 text-xs font-normal text-muted">
                        {invoiceCountWords(data.lateCount)}
                      </p>
                    </>
                  }
                />
                <Stat
                  label={REPORT_OWED.averageLate}
                  value={averageLateWords(data.averageLateDays)}
                />
              </dl>

              <section className="mt-4 space-y-2 border-t border-hairline pt-3">
                <h2 className="text-sm font-semibold text-ink">{REPORT_OWED.ageTitle}</h2>
                {/* A phone cannot hold four columns and the button, so this
                    table scrolls like the invoice table under it. */}
                <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th scope="col" className="py-1 pr-2 font-medium">
                        Age
                      </th>
                      <th scope="col" className="py-1 pr-2 text-right font-medium">
                        Invoices
                      </th>
                      <th scope="col" className="py-1 text-right font-medium">
                        Amount
                      </th>
                      <th scope="col" className="py-1 pl-2 text-right font-medium">
                        {OWED_REMINDER.column}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline border-t border-hairline">
                    {data.bands.map((band) => {
                      const target = bandTargets[band.key] ?? null;
                      return (
                      <tr key={band.key}>
                        <td className="py-2 pr-2 text-ink wrap-anywhere">
                          <span className="font-medium">{band.label}</span>
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums text-muted">
                          {band.count === 0 ? REPORT_OWED.ageNone : band.count}
                        </td>
                        <td className="py-2 text-right font-medium tabular-nums text-ink">
                          {band.count === 0 ? REPORT_OWED.ageNone : money(band.owedCents, currency)}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          {target ? (
                            <OwedReminderButton
                              invoiceId={target}
                              today={today}
                              lastReminderDay={reminders[target]?.lastReminderDay ?? null}
                            />
                          ) : null}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                <p className="text-xs text-muted">{REPORT_OWED.ageSum}</p>
                {/* The oldest debt is named whatever band it falls in, so a
                    young late invoice is still called out. */}
                {oldest ? (
                  <p className="text-xs text-muted wrap-anywhere">
                    {REPORT_OWED.oldest(
                      oldest.client ?? REPORT_OWED.noInvoices,
                      money(oldest.owedCents, currency),
                      oldest.daysLate,
                    )}
                  </p>
                ) : null}
              </section>

              <div className="mt-4 overflow-x-auto border-t border-hairline pt-4">
                <table className="w-full min-w-[34rem] border-collapse text-sm">
                  <thead>
                    <tr className="text-xs text-muted">
                      <th scope="col" className="px-1 py-2 text-left font-medium">
                        Client
                      </th>
                      <th scope="col" className="px-1 py-2 text-left font-medium">
                        Invoice
                      </th>
                      <th scope="col" className="px-1 py-2 text-left font-medium">
                        Due
                      </th>
                      <th scope="col" className="px-1 py-2 text-right font-medium">
                        Late
                      </th>
                      <th scope="col" className="px-1 py-2 text-right font-medium">
                        Still owed
                      </th>
                      <th scope="col" className="px-1 py-2 text-right font-medium">
                        {OWED_REMINDER.column}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.rows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-1 py-2">
                          <Link
                            href={row.href}
                            className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                          >
                            {row.name ?? REPORT_OWED.noInvoices}
                          </Link>
                        </td>
                        <td className="px-1 py-2 text-muted">{row.number}</td>
                        <td className="px-1 py-2 tabular-nums text-muted">
                          {row.dueDate ?? "No due date"}
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-muted">
                          {daysLateWords(row.daysLate)}
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-ink">
                          {money(row.owedCents, currency)}
                        </td>
                        <td className="px-1 py-2 text-right">
                          {reminders[row.id]?.hasEmail ? (
                            <OwedReminderButton
                              invoiceId={row.id}
                              today={today}
                              lastReminderDay={reminders[row.id]?.lastReminderDay ?? null}
                            />
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.hasMore ? (
                <div className="mt-4 border-t border-hairline pt-2">
                  <Button
                    href={`/reports?range=${slug}&view=owed&show=${showMoreLimit}`}
                    variant="secondary"
                    className="touch-target min-h-11"
                  >
                    {REPORT_OWED.showMore}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
      {data.count === 0 ? (
        <ReportActionLink href="/invoices">{REPORT_OWED.emptyLink}</ReportActionLink>
      ) : null}
    </div>
  );
}

function BookingsPipelineCard({ data, rangeSlug }: { data: ReportData; rangeSlug: ReportRangeSlug }) {
  const { visits, bookings, deals, currency } = data;
  const isEmpty =
    visits.completedCount === 0 && bookings.madeCount === 0 && deals.openValueCents === 0;
  return (
    <Card>
      <CardHeader
        title="Bookings and pipeline"
        icon={<CalendarDays className="size-4" aria-hidden />}
        description="Completed visits, bookings made and open pipeline in this range."
      />
      <CardBody className="border-t border-hairline">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat
            label="Completed visits"
            value={visits.completedCount.toLocaleString("en-US")}
          />
          <Stat
            label="Bookings made"
            value={bookings.madeCount.toLocaleString("en-US")}
          />
          <Stat
            label="Open pipeline"
            value={
              <>
                {money(deals.openValueCents, currency)}
                <p className="mt-1 text-xs font-normal text-muted">
                  {openCountWords(deals.openCount)}
                </p>
              </>
            }
          />
        </dl>
        {isEmpty ? (
          <div className="mt-4">
            <EmptyState compact icon={CalendarDays} title={REPORT_EMPTY.bookingsPipeline} />
          </div>
        ) : null}
        <div className="mt-4 border-t border-hairline pt-2">
          <ReportActionLink href={reportVisitsHref(rangeSlug)}>
            View completed visits
          </ReportActionLink>
        </div>
      </CardBody>
    </Card>
  );
}

function owedLimit(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return OWED_PAGE_SIZE;
  return Math.min(OWED_MAX_ROWS, Math.max(OWED_PAGE_SIZE, Math.ceil(value / OWED_PAGE_SIZE) * OWED_PAGE_SIZE));
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    range?: string;
    view?: string;
    show?: string;
    time?: string;
    from?: string;
    to?: string;
    showProjects?: string;
    showPeople?: string;
    spend?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "reports" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireModuleEnabled(tenant.id, "core_crm");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  const params = await searchParams;
  const parsedSlug = parseReportRangeSlug(params.range);
  const key = parsedSlug ? reportKeyForSlug(parsedSlug) : rangeKey.parse(params.range);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(new Date(), timeZone);
  const features = await getEnabledFeatureKeys(tenant.id);
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const projectsOn = features.includes(featureKey("core_crm", "projects"));
  const expensesOn = features.includes(featureKey("expenses", "expenses"));
  const spendingStretch = isSpendingStretch(params.spend) ? params.spend : "this_month";
  const view =
    params.view === "clients"
      ? "clients"
      : params.view === "owed" && invoicesOn
        ? "owed"
        : params.view === "time" && projectsOn
          ? "time"
          : params.view === "spending" && expensesOn && canSeeMoney(role)
            ? "spending"
            : "overview";
  const limit = owedLimit(params.show);
  const timeKey = z
    .enum(["this_week", "last_month", "custom"])
    .catch("this_week")
    .parse(params.time);
  const timeRange = reportTimeRange(timeKey, today, { from: params.from, to: params.to });
  const projectLimit = reportTimeLimit(params.showProjects);
  const personLimit = reportTimeLimit(params.showPeople);
  const owedResult = view === "owed" ? await getReportOwed(supabase, tenant.id, { today, limit }) : null;
  const oldestOwedResult =
    view === "owed" && canSeeMoney(role)
      ? await getOldestOwedInvoice(supabase, tenant.id, { today })
      : null;
  if (oldestOwedResult && !oldestOwedResult.ok) {
    await logPageFailure(oldestOwedResult.error, { tenantId: tenant.id, module: "reports" });
  }
  if (owedResult && !owedResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(owedResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }
  const clientsResult =
    view === "clients"
      ? await getReportClients(supabase, tenant.id, { today, timeZone })
      : null;
  if (clientsResult && !clientsResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(clientsResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }
  const timeResult =
    view === "time"
      ? await getReportTime(supabase, {
          range: timeRange,
          projectLimit,
          personLimit,
        })
      : null;
  const clientWorthResult =
    view === "clients"
      ? await getClientWorth(
          supabase,
          tenant.id,
          { from: addDays(today, -(CLIENT_WORTH_DAYS - 1)), to: today },
          {
            hourlyRateCents: tenant.hourly_rate_cents ?? null,
            currency: tenant.currency_code ?? null,
          },
        )
      : null;

  const payLateResult =
    view === "clients" && canSeeMoney(role)
      ? await readRangePayments(
          supabase,
          tenant.id,
          reportRange(key, today, timeZone),
          tenant.currency_code ?? null,
        )
      : null;
  if (payLateResult && !payLateResult.ok) {
    await logPageFailure(payLateResult.error, { tenantId: tenant.id, module: "reports" });
  }
  const rangePayments = payLateResult?.ok ? payLateResult.data : null;
  const payLate = rangePayments ? buildPayLate(rangePayments) : null;
  const topClients = rangePayments ? buildTopClients(rangePayments) : null;

  const taxPercentResult =
    view === "clients"
      ? await readTaxPercent(supabase, tenant.id)
      : { ok: true as const, data: null };
  const taxPercent = taxPercentResult.ok ? taxPercentResult.data : null;
  const taxWindow = { from: addDays(today, -(TAX_SET_ASIDE_DAYS - 1)), to: today };
  const taxQuarterResult =
    view === "clients" && taxPercent !== null
      ? await readReceivedByQuarter(
          supabase,
          tenant.id,
          Number(today.slice(0, 4)),
          tenant.currency_code ?? null,
        )
      : null;
  const taxQuarterRows =
    taxQuarterResult?.ok && taxPercent !== null
      ? TAX_QUARTERS.map((quarter, index) => ({
          key: quarter.key,
          label: quarter.label,
          receivedCents: taxQuarterResult.data.quarters[index] ?? 0,
          isCurrent: taxQuarterOf(today) === index + 1,
        }))
      : [];

  const taxReceivedResult =
    view === "clients" && taxPercent !== null
      ? await readReceivedCents(supabase, tenant.id, taxWindow)
      : null;

  const timeByClientResult =
    view === "time"
      ? await getTimeByClient(
          supabase,
          tenant.id,
          { from: addDays(today, -(TIME_BY_CLIENT_DAYS - 1)), to: today },
          {
            hourlyRateCents: tenant.hourly_rate_cents ?? null,
            currency: tenant.currency_code ?? null,
          },
        )
      : null;

  if (timeResult && !timeResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(timeResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  const slug = reportSlugForKey(key);
  const [result, moneyResult, ageResult, keptLastMonthResult, chaseResult, reminderModeResult] =
    view !== "overview"
      ? [null, null, null, null, null, null]
      : await (async () => {
          const range = reportRange(key, today, timeZone);
          return Promise.all([
            getReports(supabase, tenant.id, {
              key,
              today,
              timeZone,
              currency: tenant.currency_code,
            }),
            getReportMoney(supabase, tenant.id, {
              from: range.from,
              to: range.to,
              currency: tenant.currency_code,
            }),
            getReportOwedAge(supabase, tenant.id, { today }),
            getKeptLastMonth(supabase, tenant.id, {
              today,
              timeZone,
              currency: tenant.currency_code,
            }),
            getOpenChase(supabase, tenant.id, {
              today,
              currency: tenant.currency_code,
            }),
            getCustomerInvoiceReminderMode(supabase, tenant.id),
          ]);
        })();

  if (result && !result.ok) {
    return (
      <PanelError
        failure={await logPageFailure(result.error, { tenantId: tenant.id, module: "reports" })}
      />
    );
  }
  if (moneyResult && !moneyResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(moneyResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  if (ageResult && !ageResult.ok) {
    await logPageFailure(ageResult.error, { tenantId: tenant.id, module: "reports" });
  }

  if (keptLastMonthResult && !keptLastMonthResult.ok) {
    await logPageFailure(keptLastMonthResult.error, {
      tenantId: tenant.id,
      module: "reports",
    });
  }

  if (chaseResult && !chaseResult.ok) {
    await logPageFailure(chaseResult.error, { tenantId: tenant.id, module: "reports" });
  }

  const data = result?.data ?? null;
  const yearMonths =
    data && key === "this_year" && view === "overview" && canSeeMoney(role)
      ? await getYearMonths(
          supabase,
          tenant.id,
          data.range.months.map((month) => ({ key: month.key, label: month.fullLabel })),
          tenant.currency_code ?? null,
        )
      : null;
  if (yearMonths && !yearMonths.ok) {
    await logPageFailure(yearMonths.error, { tenantId: tenant.id, module: "reports" });
  }
  const moneyRows = moneyResult?.ok ? moneyResult.data : [];
  const comingUpResult =
    view === "overview" && canSeeMoney(role)
      ? await getReportsComingUp(supabase, tenant.id, {
          today,
          currency: tenant.currency_code ?? null,
          invoices: invoicesOn,
          repeats: invoicesOn,
          bills: features.includes(featureKey("expenses", "expenses")),
        })
      : null;
  if (comingUpResult && !comingUpResult.ok) {
    await logPageFailure(comingUpResult.error, { tenantId: tenant.id, module: "reports" });
  }
  const owedAge = ageResult?.ok ? ageResult.data : null;
  const chase = chaseResult?.ok ? chaseResult.data : null;
  const canWrite = can(role, "contacts.write");
  const expenseCategoriesResult =
    view === "overview" &&
    canSeeMoney(role) &&
    features.includes(featureKey("expenses", "expenses"))
      ? await getExpenseCategories(
          supabase,
          tenant.id,
          {
            from: addDays(today, -(REPORT_EXPENSE_CATEGORIES_DAYS - 1)),
            to: today,
          },
          tenant.currency_code ?? null,
        )
      : null;
  if (expenseCategoriesResult && !expenseCategoriesResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(expenseCategoriesResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }
  const spendingResult =
    view === "spending" ? await listExpenseMonthTotals(supabase, tenant.id) : null;
  if (spendingResult && !spendingResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(spendingResult.error, {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }
  const spending = spendingResult?.ok
    ? buildSpending(
        spendingResult.data.map((row) => ({
          monthStart: row.spentOn,
          category: row.category,
          currency: row.currency,
          amountCents: row.amountCents,
        })),
        { today, stretch: spendingStretch, currency: tenant.currency_code ?? null },
      )
    : null;
  const reminderMode = reminderModeResult?.ok ? reminderModeResult.data : "off";
  const canRemind = canWrite && reminderMode !== "off";
  const owedReminderResult =
    view === "owed" && canRemind
      ? await readOwedReminderTargets(supabase, tenant.id, today)
      : null;
  if (owedReminderResult && !owedReminderResult.ok) {
    await logPageFailure(owedReminderResult.error, { tenantId: tenant.id, module: "reports" });
  }
  const owedReminderMap = owedReminderResult?.ok ? owedReminderResult.data.map : {};
  const owedBandTargetList = owedReminderResult?.ok
    ? owedBandTargets(owedReminderResult.data.invoices, owedReminderResult.data.map)
    : {};
  const otherCurrenciesText = data ? otherCurrencyWords(data.moneyIn.otherCurrencies) : null;
  return (
    <>
      <PageHeader
        title="Reports"
        description="Money, visits and deals from your records for the range you pick."
        info={
          <InfoPopover
            title="Reports"
            label="Reports"
            body="Every block reads the records for this business. The range changes quotes sent and accepted, money collected, money in, money out, who your money comes from, completed visits, bookings made, top services, open pipeline and won or lost deals. Money this month shows money in from your payments, money out from your expenses and what is left over, each currency on its own. Still owed shows sent invoices with a balance as of today, split by how late each one is. What you kept is the payments you recorded minus the expenses you recorded in the range, in your business currency, with a line against last month when this month is chosen. Open pipeline value is rebuilt at the end of the range. The Clients tab shows the same clients over the last 12 months, sorted by money paid, the share the top five bring in, and the clients who owe money with nothing paid."
          />
        }
      />
      <section aria-label="Reports" className="grid min-w-0 grid-cols-1 gap-4">
        <ViewSwitcher
          label="Report views"
          items={[
            {
              value: "overview",
              label: "Overview",
              href: `/reports?range=${slug}`,
              isActive: view === "overview",
            },
            {
              value: "clients",
              label: "Clients",
              href: `/reports?range=${slug}&view=clients`,
              isActive: view === "clients",
            },
            ...(invoicesOn
              ? [
                  {
                    value: "owed",
                    label: REPORT_OWED.tab,
                    href: `/reports?range=${slug}&view=owed`,
                    isActive: view === "owed",
                  },
                ]
              : []),
            ...(projectsOn
              ? [
                  {
                    value: "time",
                    label: REPORT_TIME_COPY.tab,
                    href: `/reports?range=${slug}&view=time`,
                    isActive: view === "time",
                  },
                ]
              : []),
            ...(expensesOn && canSeeMoney(role)
              ? [
                  {
                    value: "spending",
                    label: SPENDING.tab,
                    href: `/reports?range=${slug}&view=spending&spend=${spendingStretch}`,
                    isActive: view === "spending",
                  },
                ]
              : []),
          ]}
        />

        {view === "spending" && spending ? (
          <SpendingView
            summary={spending}
            stretch={spendingStretch}
            currency={tenant.currency_code ?? null}
            rangeSlug={slug}
          />
        ) : null}

        {view === "clients" && clientsResult?.ok ? (
          <ClientsTab data={clientsResult.data} currency={tenant.currency_code} />
        ) : null}

        {view === "clients" && clientWorthResult?.ok ? (
          <ClientWorthCard data={clientWorthResult.data} />
        ) : null}

        {view === "clients" && payLate ? (
          <PayLateTable rows={payLate.rows} more={payLate.more} empty={payLate.empty} />
        ) : null}

        {view === "clients" && topClients ? (
          <TopClientsCard
            facts={topClients}
            currency={tenant.currency_code}
            when={topClientsWhen(slug)}
          />
        ) : null}

        {view === "clients" && taxPercent !== null && taxReceivedResult?.ok ? (
          <TaxSetAsideCard
            percent={taxPercent}
            receivedCents={taxReceivedResult.data}
            currency={tenant.currency_code}
            quarters={taxQuarterResult?.ok ? taxQuarterRows : []}
            otherCurrencies={taxQuarterResult?.ok ? taxQuarterResult.data.otherCurrencies : []}
            downloadHref={`/reports/tax-pack/pdf?year=${taxPackYearFor(slug, today)}`}
          />
        ) : null}

        {view === "clients" ? (
          <MonthPageCard today={today} canDownload={canSeeMoney(role)} />
        ) : null}

        {view === "clients" ? (
          <YearPageCard today={today} canDownload={canSeeMoney(role)} />
        ) : null}

        {view === "clients" ? (
          <Card>
            <CardBody className="p-0">
              <Link
                href={LEAD_SOURCE_REPORTS_LINK.href}
                className="flex min-h-11 flex-wrap items-center justify-between gap-1 px-4 py-3 text-ink hover:bg-raised"
              >
                <span className="text-sm font-medium">{LEAD_SOURCE_REPORTS_LINK.title}</span>
                <span className="text-xs text-muted wrap-anywhere">{LEAD_SOURCE_REPORTS_LINK.line}</span>
              </Link>
            </CardBody>
          </Card>
        ) : null}

        {view === "owed" && owedResult?.ok ? (
          <OwedTab
            data={owedResult.data}
            currency={tenant.currency_code}
            slug={slug}
            limit={limit}
            oldest={oldestOwedResult?.ok ? oldestOwedResult.data : null}
            reminders={owedReminderMap}
            bandTargets={owedBandTargetList}
            today={today}
          />
        ) : null}

        {view === "time" && timeByClientResult?.ok ? (
          <TimeByClientCard data={timeByClientResult.data} />
        ) : null}

        {view === "time" && timeResult?.ok ? (
          <ReportTimeTab
            data={timeResult.data}
            rangeSlug={slug}
            projectLimit={projectLimit}
            personLimit={personLimit}
          />
        ) : null}

        {view === "overview" && data ? (
          <>
            {/* Two currencies never become one amount: the page names the one
                it leaves out. */}
            <header className="flex flex-wrap items-center justify-between gap-2">
              <ViewSwitcher
                label="Report range"
                items={REPORT_RANGES.map((range) => ({
                  value: range.key,
                  label: range.label,
                  href: `/reports?range=${reportSlugForKey(range.key)}`,
                  isActive: range.key === key,
                }))}
              />
              <p className="text-xs tabular-nums text-muted">{rangeDates(data.range)}</p>
            </header>

            {otherCurrenciesText ? (
              <p className="text-xs text-muted">{otherCurrenciesText}</p>
            ) : null}

            <p className="text-sm text-ink">
              {moneyReportLine({
                sentCount: data.quoteWin.sentCount,
                acceptedCount: data.quoteWin.acceptedCount,
                collectedWords: money(data.collected.totalCents, data.currency),
              })}
            </p>

            <MoneySummaryCard
              title={reportMoneyTitle(reportRangeTitle(slug))}
              rows={moneyRows}
              paymentsHref={reportMoneyPaymentsHref(slug)}
              expensesHref={reportMoneyExpensesHref(slug)}
              refundedWhen={reportMoneyRefundedWhen(slug)}
            />

            {comingUpResult?.ok ? (
              <ComingUpCard
                facts={comingUpResult.data.facts}
                sentence={comingUpResult.data.sentence}
                rows={comingUpResult.data.rows}
                currency={tenant.currency_code ?? null}
              />
            ) : null}

            {yearMonths?.ok ? (
              <YearMonthsCard
                data={buildYearMonths(
                  data.range.months.map((month) => ({ key: month.key, label: month.fullLabel })),
                  yearMonths.data,
                  data.currency,
                )}
              />
            ) : null}

            {expenseCategoriesResult?.ok ? (
              <ExpenseCategoriesCard
                data={expenseCategoriesResult.data}
                currency={tenant.currency_code ?? null}
              />
            ) : null}

            <KeptCard
              data={data}
              moneyRows={moneyRows}
              lastMonthKept={keptLastMonthResult?.ok ? keptLastMonthResult.data : null}
              showCompare={key === "this_month"}
            />

            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <QuotesAndMoneyCard data={data} />
              <StillOwedCard data={data} rangeSlug={slug} />
            </div>
            {owedAge ? (
              <div className="grid min-w-0 grid-cols-1 items-start gap-4">
                <OwedByAgeCard data={owedAge} currency={data.currency} />
              </div>
            ) : null}
            {chase ? (
              <div className="grid min-w-0 grid-cols-1 items-start gap-4">
                <ChaseCard
                  data={chase}
                  canWrite={canWrite}
                  canRemind={canRemind}
                  today={today}
                  timeZone={timeZone}
                />
              </div>
            ) : null}
            <div className="grid min-w-0 grid-cols-1 items-start gap-4">
              <QuoteWinCard data={data} />
            </div>
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <MoneyInCard data={data} rangeSlug={slug} />
              <VisitsCard data={data} rangeSlug={slug} />
            </div>
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <DealsCard data={data} rangeSlug={slug} />
              <BookingsPipelineCard data={data} rangeSlug={slug} />
            </div>
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <IncomeCard data={data} />
              <TopServicesCard data={data} rangeSlug={slug} />
            </div>
          </>
        ) : null}
      </section>
    </>
  );
}
