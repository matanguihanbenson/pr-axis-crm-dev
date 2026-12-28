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
import { RowNavigator } from "@/components/shared/RowNavigator";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { addDays, dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import {
  listPayments,
  PAYMENT_PAGE_SIZE,
  readPaymentContactName,
  readPaymentInvoiceNumber,
  readPaymentsOverdue,
  readPaymentsStrip,
  readPaymentsStripByContact,
} from "@/lib/db/customer-payments";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { listCountLine } from "@/lib/list-count";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import {
  PAYMENT_CONTACT_FILTER,
  PAYMENT_LIST_EMPTY,
  PAYMENT_STRIP_COPY,
  parsePaymentContact,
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
import type { PaymentListRow } from "@/lib/db/customer-payments";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import {
  PAYMENT_ORDERS,
  PAYMENT_ORDER_LABEL,
  PAYMENT_VIEWS,
  PAYMENT_VIEW_EMPTY,
  PAYMENT_VIEW_LABEL,
  clientPaymentsWords,
  paymentOrder,
  paymentOtherCurrencyWords,
  paymentView,
  paymentViewCountWords,
  paymentViewHref,
} from "@/lib/payments-views";
import { readPaymentsBiggest } from "@/lib/db/payments-sorted";
import { readPaymentsByClient } from "@/lib/db/payments-by-client";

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
    view?: string;
    order?: string;
    contact?: string;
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
  const contactId = parsePaymentContact(params.contact);
  // A client filter shows that client's payments, so the by-client roll-up
  // would list other clients and is not offered under the filter.
  const view = contactId ? ("all" as const) : paymentView(params.view, parsePaymentRange(params.range));
  const order = paymentOrder(params.order);
  const range =
    view === "this-month" ? parsePaymentRange("month") : view === "last-month" ? parsePaymentRange("last-month") : parsePaymentRange(params.range);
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

  const [payments, invoiceNumber, strip, overdue, byClient, contactName] = await Promise.all([
    view === "by-client"
      ? Promise.resolve({
          ok: true as const,
          data: {
            rows: [] as PaymentListRow[],
            total: 0,
            totalCents: 0,
            page: 1,
          },
        })
      : order === "biggest"
        ? readPaymentsBiggest(supabase, tenant.id, {
            currency,
            page,
            pageSize: PAYMENT_PAGE_SIZE,
            contactId: contactId || undefined,
          }).then((result) =>
            result.ok
              ? {
                  ok: true as const,
                  data: {
                    rows: result.data.rows,
                    total: result.data.count,
                    totalCents: result.data.totalCents,
                    page,
                  },
                }
              : result,
          )
        : listPayments(supabase, tenant.id, {
            query,
            from,
            to,
            method,
            invoiceId,
            contactId: contactId || undefined,
            page,
          }),
    readPaymentInvoiceNumber(supabase, tenant.id, invoiceId),
    contactId
      ? readPaymentsStripByContact(supabase, tenant.id, {
          contactId,
          currency,
          thisFrom: thisMonth.from,
          thisTo: thisMonth.to,
          lastFrom: lastMonth.from,
          lastTo: lastMonth.to,
        })
      : readPaymentsStrip(supabase, tenant.id, {
          currency,
          thisFrom: thisMonth.from,
          thisTo: thisMonth.to,
          lastFrom: lastMonth.from,
          lastTo: lastMonth.to,
        }),
    readPaymentsOverdue(supabase, tenant.id, today),
    view === "by-client"
      ? readPaymentsByClient(supabase, tenant.id, {
          currency,
          since: addDays(today, -90),
        })
      : Promise.resolve(null),
    // A client id that is not this business's contact reads no name, so the
    // page shows its normal empty list and never another business's money.
    readPaymentContactName(supabase, tenant.id, contactId),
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
    paymentListHref({
      query,
      from,
      to,
      method,
      invoiceId,
      contactId,
      range,
      month,
      page: nextPage,
    });
  if (page > 1 && page > pages) redirect(hrefFor(Math.max(1, pages)));

  const rows = payments.data.rows;
  const hasFilter = Boolean(query || from || to || method || invoiceId || month || contactId);
  // The client filter keeps the words and the dates, and drops only itself.
  const filteredContactName = contactName.ok ? contactName.data : null;
  const allPaymentsHref = paymentListHref({ query, from, to, method, invoiceId, range, month });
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
        {filteredContactName ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
            <span>{PAYMENT_CONTACT_FILTER.line(filteredContactName)}</span>
            <Link
              href={allPaymentsHref}
              className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {PAYMENT_CONTACT_FILTER.showAll}
            </Link>
          </p>
        ) : null}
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
                  contact: contactId || undefined,
                  view: view === "all" ? undefined : view,
                  order,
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
            <div className="space-y-2">
              <ViewSwitcher
                label="Payment filter"
                items={PAYMENT_VIEWS.map((value) => ({
                  value,
                  label: PAYMENT_VIEW_LABEL[value],
                  href: paymentViewHref({ q: query, view: value, order, contactId }),
                  isActive: view === value,
                }))}
              />
              <ViewSwitcher
                label="Payment order"
                items={PAYMENT_ORDERS.map((value) => ({
                  value,
                  label: PAYMENT_ORDER_LABEL[value],
                  href: paymentViewHref({ q: query, view, order: value, contactId }),
                  isActive: order === value,
                }))}
              />
              <p className="text-sm font-medium tabular-nums text-ink">
                {showMoney
                  ? paymentViewCountWords({
                      count: total,
                      moneyWords: invoiceTotalWords(payments.data.totalCents, currency),
                      view,
                    })
                  : PAYMENT_STRIP_COPY.hiddenMoney}
              </p>
              {view === "by-client" && byClient && byClient.ok
                ? paymentOtherCurrencyWords(byClient.data.otherCurrencies)
                  ? (
                      <p className="text-xs text-muted">
                        {paymentOtherCurrencyWords(byClient.data.otherCurrencies)}
                      </p>
                    )
                  : null
                : null}
            </div>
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
            {view === "by-client" ? (
              !byClient || !byClient.ok || byClient.data.rows.length === 0 ? (
                <div className="space-y-2 p-4">
                  <p className="text-sm text-muted">{PAYMENT_VIEW_EMPTY["by-client"]}</p>
                  <Button href="/payments" variant="secondary" size="sm" className="min-h-11">
                    Clear the filter
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-hairline">
                  {byClient.data.rows.map((client) => (
                    <li key={client.key}>
                      <Link
                        href={`/payments?q=${encodeURIComponent(client.name)}`}
                        className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-ink no-underline hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span className="min-w-0 truncate font-medium">{client.name}</span>
                        <span className="tabular-nums text-muted">
                          {clientPaymentsWords(client.count, invoiceTotalWords(client.cents, currency))}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            ) : rows.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title={view === "all" ? emptyTitle : PAYMENT_VIEW_EMPTY[view]}
                headingLevel={2}
                description={view === "all" ? emptyDescription : PAYMENT_VIEW_EMPTY[view]}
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
              <RowNavigator>
                <DataTable
                embedded
                rowHref={(payment) => `/payments/${payment.id}`}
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
                  ...(showMoney
                    ? [
                        {
                          key: "refund",
                          header: PAYMENT_REFUND.statusHeader,
                          className: "text-muted",
                          render: (payment: (typeof rows)[number]) =>
                            payment.refundedOn ? (
                              <Link
                                href={`/payments/${payment.id}`}
                                className="inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:underline"
                              >
                                {PAYMENT_REFUND.refundedOn(formatDate(payment.refundedOn, "UTC"))}
                              </Link>
                            ) : (
                              <Link
                                href={`/payments/${payment.id}`}
                                className="inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:underline"
                              >
                                {PAYMENT_REFUND.received}
                              </Link>
                            ),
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
              </RowNavigator>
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
