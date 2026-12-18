import Link from "next/link";
import { Building2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import { formatMoney } from "@/lib/utils/money";

export function DealHeaderCard({
  title,
  stageName,
  valueAmount,
  valueCurrency,
  valueEmpty,
  contact,
  company,
}: {
  title: string;
  stageName: string;
  valueAmount: number | null;
  valueCurrency: string | null;
  valueEmpty: string | null;
  contact: { id: string; name: string } | null;
  company: { id: string; name: string; logoUrl: string | null } | null;
}) {
  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold wrap-anywhere text-ink">{title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge>{stageName}</Badge>
            <span className="text-sm tabular-nums text-ink">
              {valueEmpty ?? formatMoney(valueAmount, valueCurrency)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-hairline pt-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">Contact</p>
            {contact ? (
              <Link
                href={`/contacts/${contact.id}`}
                className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm text-accent underline-offset-2 hover:underline"
              >
                <UserRound className="size-4 shrink-0" aria-hidden />
                <span className="wrap-anywhere">{contact.name}</span>
              </Link>
            ) : (
              <p className="text-sm text-muted">{DEAL_LINKED_EMPTY.contact}</p>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted">Company</p>
            {company ? (
              <Link
                href={`/companies/${company.id}`}
                className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm text-accent underline-offset-2 hover:underline"
              >
                {company.logoUrl ? (
                  <img
                    src={company.logoUrl}
                    alt=""
                    loading="lazy"
                    className="size-6 shrink-0 rounded-sm object-contain"
                  />
                ) : (
                  <Building2 className="size-4 shrink-0" aria-hidden />
                )}
                <span className="wrap-anywhere">{company.name}</span>
              </Link>
            ) : (
              <p className="text-sm text-muted">{DEAL_LINKED_EMPTY.company}</p>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
