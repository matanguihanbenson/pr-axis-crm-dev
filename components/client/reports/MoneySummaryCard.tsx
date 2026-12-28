import Link from "next/link";
import { Wallet } from "lucide-react";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { refundedLineWords } from "@/lib/refund-period";
import { REPORT_KEPT } from "@/lib/report-kept";
import {
  leftOverLine,
  moneyCountLine,
  moneyWords,
  REPORT_MONEY,
  type ReportMoneyTotals,
} from "@/lib/report-money";

function PressLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="touch-target mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
    >
      {children}
    </Link>
  );
}

function StatLines({
  label,
  cents,
  currency,
  line,
  extraLine,
  href,
  linkWords,
}: {
  label: string;
  cents: number;
  currency: string;
  line: string;
  extraLine?: string | null;
  href?: string;
  linkWords?: string;
}) {
  return (
    <Stat
      label={label}
      value={
        <>
          {moneyWords(cents, currency)}
          <p className="mt-1 text-xs font-normal text-muted">{line}</p>
          {extraLine ? <p className="text-xs font-normal text-muted">{extraLine}</p> : null}
          {href && linkWords ? <PressLink href={href}>{linkWords}</PressLink> : null}
        </>
      }
    />
  );
}

export function MoneySummaryCard({
  title,
  rows,
  paymentsHref,
  expensesHref,
  refundedWhen,
}: {
  title: string;
  rows: ReadonlyArray<ReportMoneyTotals>;
  paymentsHref: string;
  expensesHref: string;
  refundedWhen: string;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        icon={<Wallet className="size-4" aria-hidden />}
        description="Payments received, expenses recorded and what is left over."
        info={
          <InfoPopover
            title={REPORT_MONEY.infoTitle}
            label={title}
            body={REPORT_MONEY.infoBody}
          />
        }
      />
      <CardBody className="border-t border-hairline">
        {rows.length === 0 ? (
          <>
            <p className="text-sm text-muted">{REPORT_MONEY.noActivity}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4">
              <PressLink href={paymentsHref}>{REPORT_MONEY.paymentsLink}</PressLink>
              <PressLink href={expensesHref}>{REPORT_MONEY.expensesLink}</PressLink>
            </div>
          </>
        ) : (
          rows.map((row, index) => (
            <section
              key={row.currency}
              aria-label={`${title} in ${row.currency}`}
              className={index === 0 ? "" : "mt-4 border-t border-hairline pt-4"}
            >
              {rows.length > 1 ? (
                <h3 className="mb-2 text-xs font-semibold text-ink">{row.currency}</h3>
              ) : null}
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatLines
                  label={REPORT_MONEY.moneyIn}
                  cents={row.inCents}
                  currency={row.currency}
                  line={moneyCountLine(row.inCount, "payment")}
                  extraLine={refundedLineWords(row.refundedCents, row.currency, refundedWhen)}
                  href={paymentsHref}
                  linkWords={REPORT_MONEY.paymentsLink}
                />
                <StatLines
                  label={REPORT_MONEY.spending}
                  cents={row.outCents}
                  currency={row.currency}
                  line={moneyCountLine(row.outCount, "expense")}
                  href={expensesHref}
                  linkWords={REPORT_MONEY.expensesLink}
                />
                <StatLines
                  label={REPORT_MONEY.kept}
                  cents={row.leftCents}
                  currency={row.currency}
                  line={leftOverLine(row.leftCents)}
                />
              </dl>
              <p className="mt-2 text-xs text-muted">{REPORT_KEPT.note}</p>
            </section>
          ))
        )}
      </CardBody>
    </Card>
  );
}
