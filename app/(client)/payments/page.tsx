import { Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { invoiceTotalWords, type InvoicePaymentMethod } from "@/lib/invoice-words";
import { z } from "zod";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { PaymentsFilters } from "@/components/client/payments/PaymentsFilters";
import { StillOwingCard } from "@/components/client/payments/StillOwingCard";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListSummaryStrip, type ListSummaryTile } from "@/components/shared/ListSummaryStrip";
import { Pagination } from "@/components/shared/Pagination";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import {
  listPayments,
  PAYMENT_PAGE_SIZE,
  readPaymentInvoiceNumber,
  readPaymentsOverdue,
  readPaymentsStrip,
} from "@/lib/db/customer-payments";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { listCountLine } from "@/lib/list-count";
import {
  PAYMENT_LIST_EMPTY,
  PAYMENT_STRIP_COPY,
  parsePaymentDate,
  parsePaymentMethod,
  parsePaymentMonth,
  parsePaymentRange,
  parsePaymentSearch,
  paymentListHref,
  paymentMonthBounds,
  paymentMonthOptions,
  paymentRangeBounds,
  paymentRangeLabel,
  paymentShowingWords,
  paymentStripTiles,
  paymentSummaryWords,
} from "@/lib/payment-list";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    range?: string;
    from?: string;
    to?: string;
    method?: string;
    invoice?: string;
    month?: string;
    page?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "quotes" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }

  const params = await searchParams;
  const query = parsePaymentSearch(params.q);
  const range = parsePaymentRange(params.range);
  // The business currency, with the Expenses page's fallback, so a business
  // without one still sees its own money instead of zeros.
  const currency = tenant.currency_code ?? "USD";
  const today = dateInZone(new Date(), tenant.timezone ?? "Asia/Manila");
  const thisMonth = paymentRangeBounds("month", today);
  const lastMonth = paymentRangeBounds("last-month", today);
  const shown = paymentRangeBounds(range, today);
  const month = parsePaymentMonth(params.month);
  const monthDates = month ? paymentMonthBounds(month) : null;
  // A chosen month wins over a named range, which wins over the two date boxes.
  const from = monthDates ? monthDates.from : range ? shown.from : parsePaymentDate(params.from);
  const to = monthDates ? monthDates.to : range ? shown.to : parsePaymentDate(params.to);
  const method = parsePaymentMethod(params.method);
  const invoiceId = z.uuid().safeParse(params.invoice).success ? params.invoice : undefined;
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const showMoney = canSeeMoney(role);

  const [payments, invoiceNumber, strip, overdue] = await Promise.all([
    listPayments(supabase, tenant.id, {
      query,
      from,
      to,
      method,
      invoiceId,
      page,
    }),
    readPaymentInvoiceNumber(supabase, tenant.id, invoiceId),
    readPaymentsStrip(supabase, tenant.id, {
      currency,
      thisFrom: thisMonth.from,
      thisTo: thisMonth.to,
      lastFrom: lastMonth.from,
      lastTo: lastMonth.to,
    }),
    readPaymentsOverdue(supabase, tenant.id, today),
  ]);
  if (!payments.ok) {
    return (
      <PanelError
        failure={await logPageFailure(payments.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!invoiceNumber.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoiceNumber.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  if (!strip.ok) {
    await logPageFailure(strip.error, { tenantId: tenant.id, module: "quotes" });
  }
  if (!overdue.ok) {
    await logPageFailure(overdue.error, { tenantId: tenant.id, module: "quotes" });
  }
  const stripData = strip.ok ? strip.data : null;
  const overdueData = overdue.ok ? overdue.data : null;

  const total = payments.data.total;
  const pages = Math.ceil(total / PAYMENT_PAGE_SIZE);
  const hrefFor = (nextPage: number) =>
    paymentListHref({ query, from, to, method, invoiceId, range, month, page: nextPage });
  if (page > 1 && page > pages) redirect(hrefFor(Math.max(1, pages)));

  const rows = payments.data.rows;
  const hasFilter = Boolean(query || from || to || method || invoiceId || month);
  const hasOnlyDates = Boolean((from || to) && !query && !method && !invoiceId);
  const countLine = listCountLine({ shown: total, total, one: "payment", many: "payments" });
  const summaryLine = showMoney
    ? paymentSummaryWords(total, payments.data.totalCents, currency)
    : PAYMENT_STRIP_COPY.hiddenMoney;
  const emptyTitle = hasFilter
    ? invoiceId
      ? PAYMENT_LIST_EMPTY.invoice
      : hasOnlyDates
        ? PAYMENT_LIST_EMPTY.range
        : PAYMENT_LIST_EMPTY.filtered
    : PAYMENT_LIST_EMPTY.none;
  const emptyDescription = hasFilter
    ? invoiceId
      ? PAYMENT_LIST_EMPTY.invoiceDetail
      : hasOnlyDates
        ? PAYMENT_LIST_EMPTY.rangeDetail
        : PAYMENT_LIST_EMPTY.filteredDetail
    : PAYMENT_LIST_EMPTY.noneDetail;

  const tiles: ListSummaryTile[] = paymentStripTiles(stripData, { showMoney, currency });

  return (
    <>
      <PageHeader
        title="Payments"
        description="Money received on your invoices, with who recorded it."
        actions={
          <Button href="/invoices" variant="secondary" size="sm">
            Invoices
          </Button>
        }
      />
      <div className="space-y-4">
        <ListSummaryStrip tiles={tiles} />
        <StillOwingCard overdue={overdueData} currency={currency} showMoney={showMoney} />
        <p role="status" aria-live="polite" className="text-sm text-ink">
          <span className="font-medium">{paymentShowingWords(range, month)}</span>
          <span className="font-medium tabular-nums"> · {summaryLine}</span>
          {hasFilter ? (
            <Link
              href="/payments"
              className="ml-2 inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Clear
            </Link>
          ) : null}
        </p>
        <Card>
          <header className="space-y-3 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
                {countLine}
                <span className="font-normal text-muted"> · Newest first</span>
              </p>
              <DownloadCsvButton
                kind="payments"
                params={{
                  q: query,
                  from,
                  to,
                  method: method || undefined,
                  invoice: invoiceId,
                }}
              />
            </div>
            {invoiceId ? (
              <div className="flex flex-wrap items-center gap-x-1 text-sm">
                <span className="inline-flex max-w-full items-center rounded-control border border-hairline bg-raised px-2.5 py-1 text-xs text-ink wrap-anywhere">
                  For invoice {invoiceNumber.data ?? "this invoice"}
                </span>
                <Link
                  href="/payments"
                  className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent underline-offset-2 hover:underline"
                >
                  Clear
                </Link>
              </div>
            ) : null}
            <PaymentsFilters
              query={query}
              method={method as InvoicePaymentMethod | ""}
              from={parsePaymentDate(params.from)}
              to={parsePaymentDate(params.to)}
              range={range}
              month={month}
              monthOptions={paymentMonthOptions(today, month)}
              hasFilter={hasFilter}
            />
          </header>
          <CardBody flush className="border-t border-hairline">
            {rows.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title={emptyTitle}
                headingLevel={2}
                description={emptyDescription}
                action={
                  hasFilter ? (
                    <Button href="/payments" className="min-h-11">
                      Clear filters
                    </Button>
                  ) : (
                    <Button href="/invoices" className="min-h-11">
                      Invoices
                    </Button>
                  )
                }
              />
            ) : (
              <DataTable
                embedded
                rowHref={(payment) => `/invoices/${payment.invoiceId}`}
                rows={rows}
                getRowKey={(payment) => payment.id}
                columns={[
                  {
                    key: "paidOn",
                    header: "Date",
                    className: "text-muted tabular-nums",
                    render: (payment) => formatDate(payment.paidOn, "UTC"),
                  },
                  {
                    key: "contact",
                    header: "Client",
                    className: "text-muted wrap-anywhere",
                    render: (payment) => payment.contactName ?? "No contact",
                  },
                  {
                    key: "invoice",
                    header: "Invoice",
                    render: (payment) => (
                      <Link
                        href={`/invoices/${payment.invoiceId}`}
                        className="inline-flex min-h-11 items-center font-medium tabular-nums text-ink underline-offset-2 hover:underline focus-visible:underline"
                      >
                        {payment.invoiceNumber}
                      </Link>
                    ),
                  },
                  ...(showMoney
                    ? [
                        {
                          key: "amount",
                          header: "Amount",
                          numeric: true,
                          className: "font-medium tabular-nums text-ink wrap-anywhere",
                          render: (payment: (typeof rows)[number]) =>
                            invoiceTotalWords(payment.amountCents, payment.currency),
                        },
                      ]
                    : []),
                  {
                    key: "method",
                    header: "Method",
                    className: "text-muted",
                    render: (payment) => payment.methodWords,
                  },
                  {
                    key: "reference",
                    header: "Reference",
                    className: "text-muted wrap-anywhere",
                    render: (payment) => payment.reference?.trim() || PAYMENT_STRIP_COPY.referenceNone,
                  },
                  {
                    key: "company",
                    header: "Company",
                    className: "text-muted wrap-anywhere",
                    render: (payment) => payment.companyName ?? "No company",
                  },
                  {
                    key: "recordedBy",
                    header: "Recorded by",
                    className: "text-muted wrap-anywhere",
                    render: (payment) => payment.recordedByName?.trim() || "Team member",
                  },
                ]}
              />
            )}
          </CardBody>
          {pages > 1 && (
            <footer className="flex justify-center border-t border-hairline py-3 text-xs">
              <Pagination page={page} pages={pages} href={hrefFor} />
            </footer>
          )}
        </Card>
      </div>
    </>
  );
}
