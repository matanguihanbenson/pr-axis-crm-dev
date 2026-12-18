import Link from "next/link";
import { Building2, FileText, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { CustomerInvoiceDetail } from "@/lib/db/customer-invoices";
import {
  INVOICE_DETAIL_EMPTY,
  INVOICE_STATE_TONE,
  invoiceTotalWords,
} from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

type InvoiceHeaderData = Pick<
  CustomerInvoiceDetail,
  | "id"
  | "number"
  | "state"
  | "stateWords"
  | "issueDate"
  | "dueDate"
  | "currency"
  | "totalCents"
  | "owedCents"
  | "contactId"
  | "contactName"
  | "companyId"
  | "companyName"
  | "quoteId"
  | "quoteNumber"
  | "quoteTitle"
>;

function LinkedRecord({
  label,
  href,
  icon,
  children,
}: {
  label: string;
  href: string | null;
  icon: React.ReactNode;
  children: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      {href ? (
        <Link
          href={href}
          className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm text-accent underline-offset-2 hover:underline focus-visible:underline"
        >
          <span aria-hidden className="shrink-0">
            {icon}
          </span>
          <span className="wrap-anywhere">{children}</span>
        </Link>
      ) : (
        <p className="flex min-h-11 items-center text-sm text-muted">{children}</p>
      )}
    </div>
  );
}

export function InvoiceHeaderCard({
  invoice,
  paidCents,
  overdueWords,
}: {
  invoice: InvoiceHeaderData;
  paidCents: number;
  overdueWords: string | null;
}) {
  const contactHref =
    invoice.contactId && invoice.contactName ? `/contacts/${invoice.contactId}` : null;
  const companyHref =
    invoice.companyId && invoice.companyName ? `/companies/${invoice.companyId}` : null;
  const quoteHref = invoice.quoteId ? `/quotes/${invoice.quoteId}` : null;
  const quoteWords = invoice.quoteId
    ? [invoice.quoteNumber ?? "View quote", invoice.quoteTitle].filter(Boolean).join(" · ")
    : INVOICE_DETAIL_EMPTY.quote;

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold wrap-anywhere text-ink">{invoice.number}</h1>
            <p className="mt-0.5 text-xs tabular-nums text-muted">
              Issued {formatDate(invoice.issueDate, "UTC")} · Due{" "}
              {formatDate(invoice.dueDate, "UTC")}
            </p>
          </div>
          <Badge tone={INVOICE_STATE_TONE[invoice.state]}>{invoice.stateWords}</Badge>
        </div>

        {overdueWords ? <p className="text-xs text-danger">{overdueWords}</p> : null}

        <dl className="grid grid-cols-1 gap-3 border-t border-hairline pt-3 sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Total</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums wrap-anywhere text-ink">
              {invoiceTotalWords(invoice.totalCents, invoice.currency)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Amount paid</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums wrap-anywhere text-ink">
              {invoiceTotalWords(paidCents, invoice.currency)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Remaining balance</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums wrap-anywhere text-ink">
              {invoiceTotalWords(invoice.owedCents, invoice.currency)}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-hairline pt-3">
          <LinkedRecord
            label="Contact"
            href={contactHref}
            icon={<UserRound className="size-4" />}
          >
            {contactHref ? (invoice.contactName ?? "") : INVOICE_DETAIL_EMPTY.contact}
          </LinkedRecord>
          <LinkedRecord
            label="Company"
            href={companyHref}
            icon={<Building2 className="size-4" />}
          >
            {companyHref ? (invoice.companyName ?? "") : INVOICE_DETAIL_EMPTY.company}
          </LinkedRecord>
          <LinkedRecord
            label="From quote"
            href={quoteHref}
            icon={<FileText className="size-4" />}
          >
            {quoteWords}
          </LinkedRecord>
        </div>
      </CardBody>
    </Card>
  );
}
