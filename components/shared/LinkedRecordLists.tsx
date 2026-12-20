import Link from "next/link";
import { ArrowRight, FileText, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/shared/EmptyState";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
    >
      {children}
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

function quoteTone(statusWords: string): "ok" | "danger" | "neutral" {
  if (statusWords === "Accepted") return "ok";
  if (statusWords === "Declined" || statusWords === "Expired") return "danger";
  return "neutral";
}

export type LinkedQuoteItem = {
  id: string;
  number: string;
  title: string;
  href: string;
  statusWords: string;
  totalCents: number;
  currency: string;
  at?: string | null;
};

export type LinkedInvoiceItem = {
  id: string;
  number: string;
  href: string;
  stateWord: string;
  totalCents: number;
  owedCents: number;
  currency: string;
  overdue: boolean;
  at?: string | null;
};

export function LinkedQuoteList({
  quotes,
  emptyLine,
  timeZone = "UTC",
  showDate = false,
}: {
  quotes: LinkedQuoteItem[];
  emptyLine: string;
  timeZone?: string;
  showDate?: boolean;
}) {
  if (quotes.length === 0) {
    return <EmptyState compact icon={FileText} title={emptyLine} />;
  }
  return (
    <ul className="divide-y divide-hairline">
      {quotes.map((quote) => (
        <li key={quote.id}>
          <Row href={quote.href}>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{quote.number}</span>
                <Badge tone={quoteTone(quote.statusWords)}>{quote.statusWords}</Badge>
              </span>
              <span className="mt-0.5 block text-xs tabular-nums text-muted">
                {quote.title} · {invoiceMoneyWords(quote.totalCents, quote.currency)}
                {showDate && quote.at ? ` · ${formatDate(quote.at, timeZone)}` : ""}
              </span>
            </span>
          </Row>
        </li>
      ))}
    </ul>
  );
}

export function LinkedInvoiceList({
  invoices,
  emptyLine,
  emptyAction,
  timeZone = "UTC",
  showDate = false,
}: {
  invoices: LinkedInvoiceItem[];
  emptyLine: string;
  emptyAction?: React.ReactNode;
  timeZone?: string;
  showDate?: boolean;
}) {
  if (invoices.length === 0) {
    return <EmptyState compact icon={ReceiptText} title={emptyLine} action={emptyAction} />;
  }
  return (
    <ul className="divide-y divide-hairline">
      {invoices.map((invoice) => (
        <li key={invoice.id}>
          <Row href={invoice.href}>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{invoice.number}</span>
                <Badge
                  tone={
                    invoice.overdue
                      ? "danger"
                      : invoice.stateWord === "Paid"
                        ? "ok"
                        : "neutral"
                  }
                >
                  {invoice.stateWord}
                </Badge>
              </span>
              <span className="mt-0.5 block text-xs tabular-nums text-muted">
                {invoice.owedCents > 0
                  ? `${invoiceMoneyWords(invoice.owedCents, invoice.currency)} owed`
                  : "Nothing owed"}
                {invoice.stateWord === "Paid" || invoice.stateWord === "Void"
                  ? ` · ${invoiceMoneyWords(invoice.totalCents, invoice.currency)} total`
                  : ""}
                {showDate && invoice.at ? ` · ${formatDate(invoice.at, timeZone)}` : ""}
              </span>
            </span>
          </Row>
        </li>
      ))}
    </ul>
  );
}
