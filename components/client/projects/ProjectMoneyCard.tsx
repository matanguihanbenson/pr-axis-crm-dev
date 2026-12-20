import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { PROJECTS_EMPTY, type ProjectMoney } from "@/lib/projects";

export function ProjectMoneyCard({
  money,
  invoicesHref = "/invoices",
}: {
  money: ProjectMoney;
  invoicesHref?: string;
}) {
  const rows: Array<[string, number]> = [
    ["Total invoiced", money.totalInvoicedCents],
    ["Total paid", money.totalPaidCents],
    ["Still owed", money.owedCents],
  ];
  return (
    <Card>
      <CardHeader
        title="Money"
        icon={<ReceiptText className="size-4" aria-hidden />}
        description="Invoices linked to this project by company or client."
      />
      <CardBody className="border-t border-hairline">
        {money.invoiceCount === 0 ? (
          <p className="text-sm text-muted">{PROJECTS_EMPTY.invoices}</p>
        ) : (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            {rows.map(([label, cents]) => {
              const words = invoiceTotalWords(cents, money.currency);
              return (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-0.5 text-sm font-medium">
                    <Link
                      href={invoicesHref}
                      aria-label={`${label}: ${words}`}
                      className="inline-flex min-h-11 items-center tabular-nums text-accent underline-offset-2 hover:underline"
                    >
                      {words}
                    </Link>
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardBody>
    </Card>
  );
}
