import Link from "next/link";
import { Building2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export function DealHeaderCard({
  title,
  stageName,
  valueAmount,
  valueCurrency,
  valueEmpty,
  owner,
  contact,
  company,
  expectedClose,
  createdAt,
  timeZone,
}: {
  title: string;
  stageName: string;
  valueAmount: number | null;
  valueCurrency: string | null;
  valueEmpty: string | null;
  owner: string | null;
  contact: { id: string; name: string } | null;
  company: { id: string; name: string; logoUrl: string | null } | null;
  expectedClose: string | null;
  createdAt: string;
  timeZone: string;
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
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-hairline pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Owner">{owner ?? DEAL_LINKED_EMPTY.owner}</Fact>
          <Fact label="Expected close">
            {expectedClose
              ? formatDate(`${expectedClose.slice(0, 10)}T12:00:00Z`, "UTC")
              : DEAL_LINKED_EMPTY.closeDate}
          </Fact>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Contact</dt>
            <dd className="mt-0.5 text-sm wrap-anywhere text-ink">
              {contact ? (
                <Link
                  href={`/contacts/${contact.id}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-accent underline-offset-2 hover:underline"
                >
                  <UserRound className="size-4 shrink-0" aria-hidden />
                  <span className="wrap-anywhere">{contact.name}</span>
                </Link>
              ) : (
                <span className="text-muted">{DEAL_LINKED_EMPTY.contact}</span>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Company</dt>
            <dd className="mt-0.5 text-sm wrap-anywhere text-ink">
              {company ? (
                <Link
                  href={`/companies/${company.id}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-2 text-accent underline-offset-2 hover:underline"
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
                <span className="text-muted">{DEAL_LINKED_EMPTY.company}</span>
              )}
            </dd>
          </div>
          <Fact label="Created">{formatDate(createdAt, timeZone)}</Fact>
        </dl>
      </CardBody>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}
