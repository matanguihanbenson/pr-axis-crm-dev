import Link from "next/link";
import { Wallet } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { MONEY, companyMoneyWords } from "@/lib/money-words";

export function CompanyMoneyBlock({
  companyId,
  owedCents,
  owedCount,
  hasInvoices,
  currency,
}: {
  companyId: string;
  owedCents: number;
  owedCount: number;
  hasInvoices: boolean;
  currency: string | null;
}) {
  return (
    <Card>
      <CardHeader
        title={MONEY.title}
        icon={<Wallet className="size-4" aria-hidden />}
        info={
          <InfoPopover
            title={MONEY.infoTitle}
            label={MONEY.title}
            body={MONEY.infoBody}
            align="end"
          />
        }
        action={
          <Link
            href={`/invoices?company=${companyId}`}
            className="inline-flex min-h-11 items-center text-xs text-accent hover:underline sm:min-h-0"
          >
            {MONEY.openInvoices}
          </Link>
        }
      />
      <CardBody className="border-t border-hairline">
        <p className="text-sm text-muted">
          {companyMoneyWords(owedCents, owedCount, hasInvoices, currency)}
        </p>
      </CardBody>
    </Card>
  );
}
