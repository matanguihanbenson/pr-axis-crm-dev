import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { BusinessLogo } from "@/components/shared/BusinessLogo";
import { CONTACT_STATEMENT, type ContactStatement } from "@/lib/contact-statement";

/** The statement a customer reads, in the business's own words and money format. */
export function ContactStatementView({ statement }: { statement: ContactStatement }) {
  return (
    <article className="space-y-5 text-sm text-ink">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <BusinessLogo logoUrl={statement.logoUrl} businessName={statement.businessName} />
          <h1 className="text-xl font-semibold wrap-anywhere text-ink">
            {statement.businessName}
          </h1>
          <p className="mt-1 text-muted wrap-anywhere">
            {CONTACT_STATEMENT.forCustomer(statement.contactName)}
          </p>
        </div>
        <div className="min-w-0 sm:text-right">
          <p className="text-xs text-muted">{CONTACT_STATEMENT.title}</p>
          <p className="text-sm font-medium tabular-nums text-ink">
            {statement.totalOwedWords}
          </p>
        </div>
      </header>

      {statement.rows.length === 0 ? (
        <p className="rounded-card border border-hairline bg-surface p-4 text-muted">
          {CONTACT_STATEMENT.empty}
        </p>
      ) : (
        <ul className="divide-y divide-hairline border-y border-hairline">
          {statement.rows.map((row) => (
            <li key={row.id} className="min-w-0 py-3">
              <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                <div className="min-w-0">
                  <p className="font-medium tabular-nums text-ink">
                    {row.href ? (
                      <Link
                        href={row.href}
                        className="touch-target inline-flex min-h-11 items-center text-accent wrap-anywhere hover:underline focus-visible:underline"
                      >
                        {row.number}
                      </Link>
                    ) : (
                      row.number
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="tabular-nums">
                      {CONTACT_STATEMENT.issueDate}: {row.issueDateWords}
                    </span>
                    <span className="tabular-nums">
                      {CONTACT_STATEMENT.dueDate}: {row.dueDateWords}
                    </span>
                    {row.overdueWords ? <Badge tone="warn">{row.overdueWords}</Badge> : null}
                  </div>
                </div>
                <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs sm:justify-end sm:text-right">
                  <div className="min-w-0">
                    <dt className="text-muted">{CONTACT_STATEMENT.total}</dt>
                    <dd className="tabular-nums text-ink wrap-anywhere">{row.totalWords}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted">{CONTACT_STATEMENT.paid}</dt>
                    <dd className="tabular-nums text-ink wrap-anywhere">{row.paidWords}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted">{CONTACT_STATEMENT.stillOwed}</dt>
                    <dd className="font-medium tabular-nums text-ink wrap-anywhere">
                      {row.owedWords}
                    </dd>
                  </div>
                </dl>
              </div>
            </li>
          ))}
        </ul>
      )}

      {statement.refunds.length > 0 ? (
        <section className="space-y-2" aria-label={CONTACT_STATEMENT.refunds}>
          <p className="text-xs font-medium text-muted">{CONTACT_STATEMENT.refunds}</p>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {statement.refunds.map((refund) => (
              <li
                key={refund.id}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm"
              >
                <span className="tabular-nums text-muted wrap-anywhere">
                  <time dateTime={refund.day}>{refund.lineWords}</time>
                </span>
                {refund.invoiceNumber ? (
                  <span className="text-xs text-muted wrap-anywhere">{refund.invoiceNumber}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="space-y-3 border-t border-hairline pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-ink">{CONTACT_STATEMENT.totalOwed}</p>
          <p className="text-xl leading-tight font-semibold tabular-nums text-ink wrap-anywhere">
            {statement.totalOwedWords}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs text-muted">
          <span className="wrap-anywhere">{statement.businessName}</span>
          <span>{CONTACT_STATEMENT.sentBy}</span>
        </div>
      </footer>
    </article>
  );
}
