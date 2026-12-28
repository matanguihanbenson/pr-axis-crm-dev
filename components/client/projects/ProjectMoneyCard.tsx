import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { PROJECT_MONEY, projectMoneyBlock, type ProjectMoney } from "@/lib/projects";

/**
 * The one Money block on a project: what the job is worth, what went out, what
 * came in, what it cost, and what is left. Left for you is Paid minus Costs.
 */
export function ProjectMoneyCard({
  money,
  valueCents,
  currency,
  expenses,
  costsEnabled,
  invoicesHref = "/invoices",
  expensesHref = "/expenses",
}: {
  money: ProjectMoney;
  valueCents: number | null;
  currency: string | null;
  expenses: ReadonlyArray<{ amountCents: number; currency: string }>;
  costsEnabled: boolean;
  invoicesHref?: string;
  expensesHref?: string;
}) {
  const block = projectMoneyBlock({ valueCents, money, expenses, currency, costsEnabled });
  const code = (currency ?? money.currency ?? "USD").toUpperCase();
  const words = (cents: number) => invoiceTotalWords(cents, code);

  if (block.empty) {
    return (
      <Card>
        <CardHeader title={PROJECT_MONEY.title} icon={<ReceiptText className="size-4" aria-hidden />} />
        <CardBody className="border-t border-hairline">
          <p className="text-sm text-muted">{PROJECT_MONEY.empty}</p>
        </CardBody>
      </Card>
    );
  }

  const valueWords =
    block.valueCents == null ? PROJECT_MONEY.noValue : words(block.valueCents);
  const invoiceRows: Array<[string, string]> = [
    [PROJECT_MONEY.invoiced, words(block.invoicedCents)],
    [PROJECT_MONEY.paid, words(block.paidCents)],
    [PROJECT_MONEY.owed, words(block.owedCents)],
  ];

  return (
    <Card>
      <CardHeader
        title={PROJECT_MONEY.title}
        icon={<ReceiptText className="size-4" aria-hidden />}
        description={PROJECT_MONEY.description}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted">{PROJECT_MONEY.value}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink wrap-anywhere">
              {valueWords}
            </dd>
          </div>
          {invoiceRows.map(([label, lineWords]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium wrap-anywhere">
                <Link
                  href={invoicesHref}
                  aria-label={`${label}: ${lineWords}`}
                  className="inline-flex min-h-11 items-center tabular-nums text-accent underline-offset-2 hover:underline"
                >
                  {lineWords}
                </Link>
              </dd>
            </div>
          ))}
          <div className="min-w-0">
            <dt className="text-xs text-muted">{PROJECT_MONEY.costs}</dt>
            <dd className="mt-0.5 text-sm font-medium wrap-anywhere">
              {block.costsCents == null ? (
                <span className="text-muted">{PROJECT_MONEY.notCounted}</span>
              ) : (
                <Link
                  href={expensesHref}
                  aria-label={`${PROJECT_MONEY.costs}: ${words(block.costsCents)}`}
                  className="inline-flex min-h-11 items-center tabular-nums text-accent underline-offset-2 hover:underline"
                >
                  {words(block.costsCents)}
                </Link>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">{PROJECT_MONEY.left}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink wrap-anywhere">
              {block.leftCents == null ? (
                <span className="text-muted">{PROJECT_MONEY.notCounted}</span>
              ) : (
                words(block.leftCents)
              )}
            </dd>
          </div>
        </dl>
        {block.costsCents == null ? (
          <p className="text-xs text-muted">{PROJECT_MONEY.costsOff}</p>
        ) : (
          <p className="text-xs text-muted">
            {PROJECT_MONEY.left} is {PROJECT_MONEY.paid} minus {PROJECT_MONEY.costs}. It does not
            pay your own hours.
          </p>
        )}
        {block.otherInvoices ? (
          <p className="text-xs text-muted">{block.otherInvoices}</p>
        ) : null}
        {block.otherCosts.map((row) => (
          <p key={row.currency} className="text-xs text-muted">
            {PROJECT_MONEY.notCountedCosts(invoiceTotalWords(row.amountCents, row.currency), row.currency)}
          </p>
        ))}
      </CardBody>
    </Card>
  );
}
